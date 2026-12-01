import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { getSupabaseAnonKey, getSupabaseUrl } from "@/lib/supabase/env";
import { normalizePhoneOrKeep } from "@/lib/phone";
import { createClient as createSessionClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
    try {
        const body = await request.json();
        const { customer_name, table_id, notes, delivery_type, delivery_info, payment_method } = body;
        let customer_phone = normalizePhoneOrKeep(body.customer_phone);

        // Cliente con sesión: el pedido queda asociado a su cuenta y, si falta algún dato, sale de su perfil.
        // La identidad sale de la cookie de sesión, nunca del cuerpo del pedido.
        let accountId: string | null = null;
        let accountName: string | null = null;
        let accountAddress: string | null = null;
        try {
            const session = await createSessionClient();
            const { data: { user } } = await session.auth.getUser();
            if (user && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
                const svc = createClient(getSupabaseUrl(), process.env.SUPABASE_SERVICE_ROLE_KEY.trim());
                const { data: prof } = await svc.from("profiles").select("full_name, phone, default_address, is_customer").eq("id", user.id).maybeSingle();
                if (prof?.is_customer) {
                    accountId = user.id;
                    accountName = prof.full_name?.trim() || null;
                    accountAddress = prof.default_address?.trim() || null;
                    if (!customer_phone && prof.phone) customer_phone = prof.phone;
                }
            }
        } catch {
            // Sin sesión legible: se trata como invitado.
        }

        if (!Array.isArray(body.items) || !body.items.length || body.items.length > 100) {
            return NextResponse.json({ error: "El pedido no contiene productos" }, { status: 400 });
        }
        // Solo productos: un ítem interno (por ejemplo "cc-payment") se leería como un abono.
        const items = body.items.map((i: any) => ({
            id: String(i?.id ?? ""),
            name: String(i?.name ?? "").trim().slice(0, 200),
            quantity: Number(i?.quantity),
            price: Number(i?.price),
        }));
        const invalido = items.some((i: any) =>
            !i.name || !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 100 ||
            !Number.isFinite(i.price) || i.price < 0 ||
            ["cc-payment", "meta-customer"].includes(i.id) || /(pago|abono) cuenta corriente/i.test(i.name));
        if (invalido) return NextResponse.json({ error: "Hay un producto inválido en el pedido" }, { status: 400 });
        const total = Math.round(items.reduce((s: number, i: any) => s + i.price * i.quantity, 0) * 100) / 100;

        // Id generado en el teléfono: si el envío se repite por mala señal, no se duplica el pedido.
        const clientId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(body.client_id ?? ""))
            ? String(body.client_id).toLowerCase() : null;

        // Con RLS por cliente, el insert con .select() necesita permiso de lectura: se usa la clave de servidor si existe.
        const supabase = createClient(getSupabaseUrl(), process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || getSupabaseAnonKey());
        const numericTableId = table_id ? Number(table_id) : null;
        const finalDeliveryType = numericTableId ? "salon" : (delivery_type || "retiro");
        const finalOrderType = numericTableId ? "LOCAL" : (finalDeliveryType === "delivery" ? "DELIVERY" : "TAKEAWAY");
        const displayName = customer_name?.trim() || accountName || (numericTableId ? `Mesa ${numericTableId}` : "Cliente Web");

        // 0. Validación y Descuento de Inventario en Tiempo Real
        const itemIds = items.map((i: any) => i.id).filter(Boolean);
        const { data: dbProducts } = await supabase
            .from("products")
            .select("id, name, stock, track_stock, min_stock, total_vendidos, vendidos")
            .in("id", itemIds);

        const prodMap = new Map((dbProducts || []).map((p: any) => [p.id, p]));
        const lowStockAlerts: string[] = [];

        // Validar si hay stock suficiente para los productos con control de stock activado
        for (const it of items) {
            const prod = prodMap.get(it.id);
            if (prod && prod.track_stock) {
                const currentStock = Number(prod.stock) || 0;
                const requested = Number(it.quantity) || 1;
                if (currentStock < requested) {
                    return NextResponse.json({
                        error: `Stock insuficiente para "${prod.name}". Disponible: ${currentStock}, solicitado: ${requested}`,
                    }, { status: 400 });
                }
            }
        }

        // 1. Crear Orden en tabla 'orders' (aparece en Historial de Órdenes y en el Salón)
        const isMercadoPago = payment_method === "MERCADO_PAGO";
        const orderPayload = {
            ...(clientId ? { id: clientId } : {}),
            origen: "web",
            es_comanda: Boolean(numericTableId), // se cobra al cerrar la mesa
            customer_name: displayName,
            customer_phone: customer_phone,
            order_type: finalOrderType,
            delivery_type: finalDeliveryType,
            delivery_info: delivery_info?.trim() || (finalDeliveryType === "delivery" ? accountAddress : null),
            customer_id: accountId,
            table_id: numericTableId,
            items,
            total,
            status: isMercadoPago ? "pending_payment" : "recibido",
            paid: false,
            stock_applied: true,
            stock_deducted: true,
            payment_method: isMercadoPago ? "MERCADO_PAGO" : "PENDING",
            payment_notes: notes || null,
            created_at: new Date().toISOString()
        };

        const { data: orderData, error: orderError } = await supabase
            .from("orders")
            .insert([orderPayload])
            .select()
            .single();

        if (orderError?.code === "23505" && clientId) {
            return NextResponse.json({ success: true, orderId: clientId, repetido: true });
        }
        if (orderError || !orderData) {
            console.error("[orders API] error insertando order:", orderError?.message);
            return NextResponse.json({ error: "No pudimos guardar tu pedido. Probá de nuevo." }, { status: 500 });
        }

        // Si todos tienen stock suficiente, descontar inventario y sumar a vendidos
        for (const it of items) {
            const prod = prodMap.get(it.id);
            if (prod && prod.track_stock) {
                const currentStock = Number(prod.stock) || 0;
                const qty = Number(it.quantity) || 1;
                const newStock = currentStock - qty;
                const newVendidos = (Number(prod.vendidos) || 0) + qty;
                const newTotalVendidos = (Number(prod.total_vendidos) || 0) + qty;

                await supabase
                    .from("products")
                    .update({
                        stock: newStock,
                        vendidos: newVendidos,
                        total_vendidos: newTotalVendidos,
                    })
                    .eq("id", prod.id);

                if (newStock <= (Number(prod.min_stock) || 0)) {
                    lowStockAlerts.push(`${prod.name} (quedan ${newStock})`);
                }
            }
        }


        // 2. Crear Comanda en tabla 'kitchen_tickets' (aparece en Cocina del Dashboard)
        const kitchenNotes = [
            displayName,
            numericTableId ? `Mesa ${numericTableId}` : (finalDeliveryType === 'delivery' ? `DELIVERY: ${delivery_info || accountAddress || ''}` : 'RETIRO EN LOCAL'),
            customer_phone ? `Tel: ${customer_phone}` : null,
            notes ? `Nota: ${notes}` : null
        ].filter(Boolean).join(" | ");

        const kitchenPayload = {
            order_id: orderData.id,
            table_id: numericTableId || 0,
            items: items.map((i: any) => ({ name: i.name, quantity: i.quantity, price: i.price })),
            status: "PENDING",
            notes: kitchenNotes,
            created_at: new Date().toISOString()
        };

        const { error: kitchenError } = await supabase
            .from("kitchen_tickets")
            .insert([kitchenPayload]);

        if (kitchenError) {
            console.error("[orders API] error insertando kitchen_ticket:", kitchenError);
        }

        // 3. Si hay mesa, actualizar 'salon_tables' para que aparezca ocupada en el salón
        if (numericTableId) {
            try {
                const { data: tableData } = await supabase
                    .from("salon_tables")
                    .select("items, total")
                    .eq("id", numericTableId)
                    .single();

                const existingItems = Array.isArray(tableData?.items) ? tableData.items : [];
                const existingTotal = Number(tableData?.total) || 0;

                const hasCustomName = customer_name?.trim() && !customer_name.trim().toLowerCase().startsWith('mesa ');
                const hasExistingMeta = existingItems.some((it: any) => it.id === 'meta-customer');

                let mergedItems = [...existingItems];
                if (hasCustomName && !hasExistingMeta) {
                    mergedItems.unshift({
                        id: 'meta-customer',
                        name: `Cliente: ${customer_name.trim()}`,
                        price: 0,
                        quantity: 1,
                        category: 'METADATA'
                    });
                }
                mergedItems = [...mergedItems, ...items];
                const mergedTotal = existingTotal + (Number(total) || 0);

                await supabase.from("salon_tables").upsert({
                    id: numericTableId,
                    status: "OCCUPIED",
                    order_type: "LOCAL",
                    total: mergedTotal,
                    items: mergedItems,
                    updated_at: new Date().toISOString(),
                }, { onConflict: "id" });
            } catch (tableErr) {
                console.error("[orders API] error actualizando salon_tables:", tableErr);
            }
        }

        return NextResponse.json({ 
            success: true, 
            orderId: orderData.id,
            message: "Pedido creado y enviado a cocina exitosamente" 
        }, { status: 200 });

    } catch (error: any) {
        console.error("Server Error:", error);
        return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
    }
}
