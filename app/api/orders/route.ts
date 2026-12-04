import { esMesaDelSalon } from "@/lib/mesas";
import { enviarACocina } from "@/lib/orders/comanda";
import { pagoOnlineDisponible } from "@/lib/payments/disponible";
import { categoriaEnModalidad, nombrePublico, precioDe, type Modalidad } from "@/lib/menu/modalidad";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { getSupabaseAnonKey, getSupabaseUrl } from "@/lib/supabase/env";
import { normalizePhoneOrKeep } from "@/lib/phone";
import { aplicarCafeGratis, fidelidadDeCliente } from "@/lib/fidelidad";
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
            const { data: sesion } = await session.auth.getClaims();
            const user = sesion?.claims?.sub ? { id: sesion.claims.sub } : null;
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
        const pedidos = body.items.map((i: any) => ({
            id: String(i?.id ?? ""),
            quantity: Number(i?.quantity),
        }));
        const invalido = pedidos.some((i: any) =>
            !/^[0-9a-f-]{36}$/i.test(i.id) || !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 100);
        if (invalido) return NextResponse.json({ error: "Hay un producto que ya no está en la carta. Actualizá la página y armá de nuevo el pedido." }, { status: 400 });

        // Id generado en el teléfono: si el envío se repite por mala señal, no se duplica el pedido.
        const clientId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(body.client_id ?? ""))
            ? String(body.client_id).toLowerCase() : null;

        // Con RLS por cliente, el insert con .select() necesita permiso de lectura: se usa la clave de servidor si existe.
        const supabase = createClient(getSupabaseUrl(), process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || getSupabaseAnonKey());
        const numericTableId = table_id ? Number(table_id) : null;
        // Sin forma de cobrar online, el pedido no se crea: quedaría sin terminar y nadie lo vería.
        if (payment_method === "MERCADO_PAGO" && (numericTableId || !pagoOnlineDisponible())) {
            return NextResponse.json({ error: "El pago online todavía no está disponible. Elegí efectivo." }, { status: 409 });
        }
        // Para llevar es solo delivery: no se aceptan pedidos nuevos de retiro.
        if (!numericTableId && delivery_type !== "delivery" && delivery_type !== "salon") {
            return NextResponse.json({ error: "Para llevar hacemos solo delivery: cargá tu dirección." }, { status: 400 });
        }
        // Cuenta corriente: solo un cliente con sesión y solo delivery (en el salón se cobra al cerrar la mesa).
        const aCuenta = payment_method === "CUENTA_CORRIENTE";
        if (aCuenta && (!accountId || numericTableId)) {
            return NextResponse.json({ error: accountId ? "En el salón se cobra al cerrar la mesa." : "Para pedir a cuenta corriente, entrá con tu teléfono." }, { status: 400 });
        }
        const finalDeliveryType = numericTableId ? "salon" : "delivery";
        const finalOrderType = numericTableId ? "LOCAL" : (finalDeliveryType === "delivery" ? "DELIVERY" : "TAKEAWAY");
        if (numericTableId !== null && !esMesaDelSalon(numericTableId)) {
            return NextResponse.json({ error: "Esa mesa no existe en el salón. Revisá el número." }, { status: 400 });
        }
        if (!numericTableId && delivery_type === "salon") {
            return NextResponse.json({ error: "Falta el número de mesa." }, { status: 400 });
        }
        if (finalDeliveryType === "delivery" && !delivery_info?.trim() && !accountAddress) {
            return NextResponse.json({ error: "Falta la dirección de entrega." }, { status: 400 });
        }
        const displayName = customer_name?.trim() || accountName || (numericTableId ? `Mesa ${numericTableId}` : "Cliente Web");

        if (clientId) {
            const { data: previo } = await supabase.from("orders").select("id").eq("id", clientId).maybeSingle();
            if (previo) return NextResponse.json({ success: true, orderId: clientId, repetido: true });
        }

        // 0. El nombre y el precio salen SIEMPRE de la base, y solo se aceptan productos de la modalidad elegida.
        const modalidad: Modalidad = numericTableId ? "local" : "llevar";
        const [{ data: dbProducts, error: prodError }, { data: ajustes, error: ajustesError }] = await Promise.all([
            supabase
                .from("products")
                .select("id, name, price, active, kind, stock, track_stock, min_stock, total_vendidos, vendidos, categories(name)")
                .in("id", pedidos.map((i: any) => i.id)),
            supabase.from("app_settings").select("plato_del_dia_id, plato_dia_price").eq("id", 1).maybeSingle(),
        ]);
        if (prodError || ajustesError) {
            console.error("[orders API] catálogo:", prodError?.message ?? ajustesError?.message);
            return NextResponse.json({ error: "No pudimos revisar los precios. Probá de nuevo." }, { status: 503 });
        }

        const prodMap = new Map((dbProducts || []).map((p: any) => [p.id, p]));
        const fuera = pedidos.filter((i: any) => {
            const prod = prodMap.get(i.id) as any;
            return !prod?.active || prod.kind === "raw" || !(Number(prod.price) > 0) || !categoriaEnModalidad(prod.categories?.name, modalidad);
        });
        if (fuera.length > 0) {
            const nombres = fuera.map((i: any) => nombrePublico((prodMap.get(i.id) as any)?.name)).filter(Boolean).join(", ");
            return NextResponse.json(
                { error: `${nombres || "Un producto"} no está disponible ${modalidad === "llevar" ? "para llevar" : "en el local"}. Sacalo del pedido para continuar.` },
                { status: 409 },
            );
        }
        const items = pedidos.map((i: any) => {
            const prod = prodMap.get(i.id) as any;
            return { id: i.id, name: prod.name as string, quantity: i.quantity as number, price: precioDe(prod, ajustes) };
        });
        // Café gratis (cliente con sesión, delivery): cada 10 cafés, el siguiente se descuenta solo.
        // Los pedidos por QR de mesa no: se aplica en el POS al cerrar la mesa.
        type ItemPedido = { id: string; name: string; quantity: number; price: number; gratis?: boolean };
        let itemsPedido: ItemPedido[] = items;
        if (accountId && !numericTableId) {
            try {
                itemsPedido = aplicarCafeGratis<ItemPedido>(items, await fidelidadDeCliente(supabase, accountId)).items;
            } catch (e: any) {
                console.error("[orders API] café gratis:", e?.message);
            }
        }
        const total = Math.round(itemsPedido.reduce((s: number, i: any) => s + i.price * i.quantity, 0) * 100) / 100;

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
            items: itemsPedido,
            total,
            status: isMercadoPago ? "pending_payment" : "recibido",
            paid: false,
            stock_applied: true,
            stock_deducted: true,
            // Efectivo o tarjeta: se cobra al entregar (paid=false). Solo Mercado Pago espera el pago online.
            payment_method: isMercadoPago ? "MERCADO_PAGO" : aCuenta ? "CUENTA_CORRIENTE" : payment_method === "CARD" ? "CARD" : "CASH",
            // A cuenta: el saldo lo mueve el trigger orders_saldo (es_cc).
            ...(aCuenta ? { cuenta_corriente: true } : {}),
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


        // 2. Cocina. Con pago online, recién cuando se aprueba (webhook).
        if (!isMercadoPago) await enviarACocina(supabase, orderData, notes);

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
            numero: orderData.numero_dia ?? null,
            message: "Pedido creado y enviado a cocina exitosamente" 
        }, { status: 200 });

    } catch (error: any) {
        console.error("Server Error:", error);
        return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
    }
}
