"use client";

import { EstadoPedidoWeb } from "@/components/dashboard/EstadoPedidoWeb";
import { Button } from "@/components/base/buttons/button";
import { InputBase } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/native-select";
import { enVivo } from "@/lib/supabase/en-vivo";
import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import { 
    IconSearch, IconTrash, IconCreditCard, IconCheck, IconLoader2, IconX, 
    IconChevronLeft, IconPrinter, IconToolsKitchen2, IconStar,
    IconSoup, IconMeat, IconPizza, IconCup, IconIceCream, IconGlassFull,
    IconBeer, IconCake, IconBread, IconPlus, IconMinus, IconArrowLeft, IconCookie, IconCheese, IconFish, 
    IconCarrot, IconBottle, IconCoffee, IconGlass, IconSalad, IconBurger,
} from "@tabler/icons-react";
import { useEscape } from "@/lib/hooks/useEscape";
import { motion, AnimatePresence } from "framer-motion";
import { useOrderStore } from "@/lib/store/order-store";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { aplicarCafeGratis, fidelidadDeCliente } from "@/lib/fidelidad";
import { useProducts, useCategories, useCreateOrder, useSendKitchenTicket, useAppSettings } from "@/lib/hooks/use-pos-data";
import { PaymentModal } from "@/components/pos/PaymentModal";
import { ReceiptModal } from "@/components/pos/ReceiptModal";
import { orderSheetHeaderBorderClass } from "@/lib/dashboard/table-colors";
import { orderMatchesWebVirtualTable, WEB_ORDER_TABLE_DELIVERY, WEB_ORDER_TABLE_RETIRO } from "@/lib/orders/web-virtual-tables";
import type { CartItem } from "@/lib/store/order-store";
import { formatARS } from "@/lib/format";

/** Ítems guardados en salon_tables o JSON de kitchen_tickets → mismo formato que el carrito POS. */
function normalizeTableItem(raw: any): CartItem {
    const name = String(raw?.name ?? "").trim() || "Ítem";
    const price = Number(raw?.price) || 0;
    const quantity = Math.max(1, Number(raw?.quantity) || 1);
    const id =
        raw?.id != null && String(raw.id).length > 0
            ? String(raw.id)
            : `qr-${name}-${price}`;
    return { id, name, price, quantity, ...(raw?.gratis ? { gratis: true } : {}) };
}

type OrderSheetProps = {
    tableId: number;
    onClose: () => void;
    onOrderComplete?: () => void;
    webOrderId?: string;
    /** Pass the full order object to skip the fetch and load the cart instantly */
    webOrderData?: any;
    initialTableData?: any;
    initialShowPayment?: boolean;
};

export function OrderSheet({ tableId, onClose, onOrderComplete, webOrderId, webOrderData, initialTableData, initialShowPayment }: OrderSheetProps) {
    const {
        cart, addToCart, setCart, removeFromCart, clearCart, updateQuantity,
        paymentMethod, setPaymentMethod, notes, setNotes,
        discount, setDiscount
    } = useOrderStore();

    const supabase = createClient();

    const { data: categories = [], isLoading: catLoading } = useCategories();
    const { data: products = [], isLoading: prodLoading } = useProducts();
    const { data: appSettings } = useAppSettings();
    const [dailyPromos, setDailyPromos] = useState<any[]>([]);
    const [isShowingDailyOffers, setIsShowingDailyOffers] = useState(false);
    const queryClient = useQueryClient();
    const createOrder = useCreateOrder();
    const sendKitchenTicket = useSendKitchenTicket();

    const [activeCategory, setActiveCategory] = useState<string | null>(null);
    const finishingRef = useRef(false);
    const [selectedWaiter, setSelectedWaiter] = useState<string>("");
    const [invoiceType, setInvoiceType] = useState('Factura C');
    const [, setClientName] = useState('Consumidor Final');

    const [isFetchingCAE, setIsFetchingCAE] = useState(false);
    const [caeData, setCaeData] = useState<{ cae: string; expiration: string; voucherNumber: number } | null>(null);
    const [isFinishing, setIsFinishing] = useState(false);
    const [showPaymentModal, setShowPaymentModal] = useState(false);
    const [showReceiptModal, setShowReceiptModal] = useState(false);
    const [isKitchenReceipt, setIsKitchenReceipt] = useState(false);
    const [isPrecuenta, setIsPrecuenta] = useState(false);
    const [extraTotal] = useState(0);
    const [discountAmountInput, setDiscountAmountInput] = useState("");

    // Pantallas angostas (celular y tablet): flujo simple de mesa. En computadora se mantiene el POS completo.
    const [isNarrow, setIsNarrow] = useState(false);
    const [showAddProducts, setShowAddProducts] = useState(false);
    const [showNoteEditor, setShowNoteEditor] = useState(false);
    useEffect(() => {
        const mq = window.matchMedia("(max-width: 1023px)");
        const sync = () => setIsNarrow(mq.matches);
        sync();
        mq.addEventListener("change", sync);
        return () => mq.removeEventListener("change", sync);
    }, []);

    const handleAddVarios = (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        const price = parseFloat(variosPrice.replace(',', '.'));
        const qty = parseInt(variosQuantity);
        if (isNaN(price) || price < 0) {
            setFeedback({ message: 'Precio inválido', type: 'error' });
            return;
        }
        if (isNaN(qty) || qty <= 0) {
            setFeedback({ message: 'Cantidad inválida', type: 'error' });
            return;
        }
        addToCart({ 
            id: `varios-${Date.now()}`, 
            name: variosName.trim() ? `Varios - ${variosName.trim()}` : 'Varios', 
            price: price, 
            quantity: qty 
        });
        setShowVariosModal(false);
        setFeedback({ message: 'Ítem agregado', type: 'success' });
    };

    const handleConfirmConfig = () => {
        if (pendingProduct) {
            // Grupo de bebida standalone (ej: "Línea Coca") → agrega solo la bebida elegida
            if (isDrinkGroupContext) {
                if (!selectedDrink || selectedDrink.name === "Sin bebida") {
                    setFeedback({ message: 'Seleccioná una bebida', type: 'error' });
                    setTimeout(() => setFeedback(null), 2000);
                    return;
                }
                addToCart({
                    id: `drink-${Math.random().toString(36).substr(2, 5)}`,
                    name: selectedDrink.name,
                    price: Number(pendingProduct.price || 0),
                    quantity: 1,
                    notes: configNotes,
                });
                setFeedback({ message: `Agregado: ${selectedDrink.name}`, type: 'success' });
                setShowConfigurator(false);
                setIsDrinkGroupContext(false);
                setIsPlatoDiaContext(false);
                return;
            }

            const pNameLower = pendingProduct.name.toLowerCase();
            const isEmpanada = pNameLower.includes("empanada");
            const isFiletProduct = pNameLower.includes("filet") || pNameLower.includes("merluza");
            const comboPrice = isPlatoDiaContext && appSettings?.plato_dia_price
                ? Number(appSettings.plato_dia_price)
                : Number(pendingProduct.price || 0);

            const isSandwichProduct = pNameLower.includes("pebete") || pNameLower.includes("sacramento") ||
                                        pNameLower.includes("sandwich");
            const cartName = isEmpanada
                ? `${pendingProduct.name} (${selectedFlavor || 'Varios'})`
                : isFiletProduct && fishStyle
                    ? `Filet ${fishStyle} con guarnición`
                    : isSandwichProduct && sandwichFilling
                        ? `${pendingProduct.name} ${sandwichFilling}`
                        : pendingProduct.name;

            addToCart({
                id: pendingProduct.id,
                name: cartName,
                price: comboPrice,
                quantity: 1,
                notes: (selectedGarnish && selectedGarnish.name !== "Sin guarnición") ? "" : configNotes // Si hay guarnición, la nota va ahí
            });
            if (selectedGarnish && selectedGarnish.name !== "Sin guarnición") {
                addToCart({ 
                    id: `combo-garnish-${Math.random().toString(36).substr(2, 5)}`, 
                    name: `Guarnición: ${selectedGarnish.name}`, 
                    price: 0, 
                    quantity: 1,
                    notes: configNotes // La nota (tomate, lechuga, etc) va en la guarnición
                });
            }
            if (selectedDrink && selectedDrink.name !== "Sin bebida") {
                let finalDrinkPrice = 0;
                if (!isEspecialContext) {
                    const matchingProduct = products.find((p: any) => p.name.toLowerCase() === selectedDrink.name.toLowerCase());
                    finalDrinkPrice = matchingProduct ? Number(matchingProduct.price) : 3900;
                }
                addToCart({ 
                    id: `combo-drink-${Math.random().toString(36).substr(2, 5)}`, 
                    name: `Bebida: ${selectedDrink.name}`, 
                    price: finalDrinkPrice, 
                    quantity: 1 
                });
            }
            setFeedback({ message: 'Agregado correctamente', type: 'success' });
            setShowConfigurator(false);
            setIsPlatoDiaContext(false);
        }
    };

    const handleSelectProduct = (item: any) => {
        // Variante expandida de bebida → directo al carrito con precio del grupo
        if (item._parentId) {
            addToCart({ id: item._parentId + '-' + item.name, name: item.name, price: item._parentPrice, quantity: 1 });
            setFeedback({ message: `Agregado: ${item.name}`, type: 'success' });
            return;
        }

        const catName = categoryMap[item.category_id] || "";
        const catNameLower = catName.toLowerCase();
        const itemNameLower = item.name.toLowerCase();

        const isEmpanada = itemNameLower.includes("empanada") || catNameLower.includes("empanada");
        const isFilet = itemNameLower.includes("filet") || itemNameLower.includes("merluza");
        const isSandwich = catNameLower.includes("sandwich") || catNameLower.includes("sanguche") ||
                           itemNameLower.includes("pebete") || itemNameLower.includes("sacramento");
        const isTarta = catNameLower.includes("tarta") || itemNameLower.includes("tarta");

        const isCoffee = itemNameLower.includes("café") || itemNameLower.includes("cafe") ||
                       itemNameLower.includes("jarrito") || itemNameLower.includes("submarino") ||
                       itemNameLower.includes("té") || (itemNameLower === "te") ||
                       catNameLower.includes("cafetería") || catNameLower.includes("cafeteria");

        const hasGarnish = itemNameLower.includes("guarnicion") || itemNameLower.includes("guarnición") ||
                           itemNameLower.includes("c/guarn") || itemNameLower.includes("con guarn");

        const isEspecialContextFlag = catNameLower.includes("menú") || catNameLower.includes("especial") ||
                                       catNameLower.includes("oferta") || catNameLower.includes("promo") ||
                                       itemNameLower.includes("especial") || itemNameLower.includes("oferta");

        // Tartas → directo al carrito, sin configurador
        if (isTarta) {
            addToCart({ id: item.id, name: item.name, price: item.price, quantity: 1 });
            return;
        }

        // Grupos de bebida (ej: "Línea Coca", "Línea Aquarius") → abre selector de bebida
        const isDrinkGroup = itemNameLower.includes("línea") || itemNameLower.includes("linea");
        if (isDrinkGroup) {
            setPendingProduct(item);
            setIsDrinkGroupContext(true);
            setIsPlatoDiaContext(false);
            setConfigStep('drink-detail');
            setSelectedDrink(null);
            setConfigNotes("");
            setShouldSkipGarnish(true);
            setShowConfigurator(true);
            return;
        }

        const isFood = !isCoffee && !isTarta && !isSandwich && (
            catNameLower.includes("plato") || catNameLower.includes("menú") ||
            catNameLower.includes("especial") || catNameLower.includes("oferta") ||
            catNameLower.includes("promo") || catNameLower.includes("empanada") ||
            itemNameLower.includes("bife") || itemNameLower.includes("filet") ||
            itemNameLower.includes("milanesa") || itemNameLower.includes("churrasco") ||
            itemNameLower.includes("pollo") || itemNameLower.includes("merluza") ||
            itemNameLower.includes("lentejas") || itemNameLower.includes("guiso") ||
            itemNameLower.includes("pasta") || itemNameLower.includes("ñoqui")
        );

        const needsConfig = isFood || isEmpanada || isFilet || isSandwich;

        if (needsConfig) {
            setPendingProduct(item);
            setIsEspecialContext(isEspecialContextFlag);
            setIsPlatoDiaContext(false);
            setShouldSkipGarnish(!hasGarnish);
            setSelectedDrinkGroup(null);
            setSelectedDrink(null);
            setSelectedGarnish(null);
            setSelectedFlavor(null);
            setFishStyle(null);
            setSandwichFilling(null);
            setConfigNotes("");

            if (isEmpanada) {
                setConfigStep('empanada-flavor');
                setEmpanadaCounts({ 'Carne': 0, 'Pollo': 0, 'Jamón y Queso': 0, 'Choclo': 0 });
            } else if (isFilet) {
                setConfigStep('fish-style');
            } else if (isSandwich) {
                setConfigStep('sandwich-filling');
            } else {
                setConfigStep('drink-detail');
            }
            setShowConfigurator(true);
        } else {
            addToCart({ id: item.id, name: item.name, price: item.price, quantity: 1 });
            setFeedback({ message: `Agregado: ${item.name}`, type: 'success' });
        }
    };
    const [productSearch, setProductSearch] = useState("");
    const [waiters, setWaiters] = useState<Array<{ id: string; full_name: string }>>([]);
    const [orderType, setOrderType] = useState<'LOCAL' | 'DELIVERY' | 'TAKEAWAY'>('LOCAL');
    const [webOrders, setWebOrders] = useState<any[]>([]);
    const [currentWebOrderId, setCurrentWebOrderId] = useState<string | null>(null);
    const [feedback, setFeedback] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
    const [mpPosOrderId, setMpPosOrderId] = useState<string | null>(null);
    const [customerName, setCustomerName] = useState("");
    const [customerPhone, setCustomerPhone] = useState("");
    const [customerAddress, setCustomerAddress] = useState("");

    const [deliveryPersons, setDeliveryPersons] = useState<any[]>([]);
    const [selectedDeliveryPerson, setSelectedDeliveryPerson] = useState<string>("");
    const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
    const [selectedCustomerBalance, setSelectedCustomerBalance] = useState<number | null>(null);
    const [customerSearchQuery, setCustomerSearchQuery] = useState("");
    const [customerResults, setCustomerResults] = useState<any[]>([]);
    const [isSearchingCustomer, setIsSearchingCustomer] = useState(false);
    const [webOrderIsPaid, setWebOrderIsPaid] = useState(false);
    const [webOrderPaymentMethod, setWebOrderPaymentMethod] = useState<string | null>(null);
    const [completedOrderData, setCompletedOrderData] = useState<{ cart: any[], total: number } | null>(null);
    const [currentPromoIndex, setCurrentPromoIndex] = useState(0);
    const [showConfigurator, setShowConfigurator] = useState(false);
    const [pendingProduct, setPendingProduct] = useState<any>(null);
    const [configStep, setConfigStep] = useState<'drink-group' | 'drink-detail' | 'garnish' | 'notes' | 'empanada-flavor' | 'fish-style' | 'sandwich-filling'>('drink-group');
    const [selectedDrinkGroup, setSelectedDrinkGroup] = useState<string | null>(null);
    const [selectedDrink, setSelectedDrink] = useState<any>(null);
    const [selectedGarnish, setSelectedGarnish] = useState<any>(null);
    const [selectedFlavor, setSelectedFlavor] = useState<string | null>(null);
    const [configNotes, setConfigNotes] = useState("");
    const [empanadaCounts, setEmpanadaCounts] = useState<{[flavor: string]: number}>({ 'Carne': 0, 'Pollo': 0, 'Jamón y Queso': 0, 'Choclo': 0 });
    const [fishStyle, setFishStyle] = useState<string | null>(null);
    const [sandwichFilling, setSandwichFilling] = useState<string | null>(null);
    const [isEspecialContext, setIsEspecialContext] = useState(false); // drink is free
    const [isPlatoDiaContext, setIsPlatoDiaContext] = useState(false);  // price overridden by plato_dia_price
    const [isDrinkGroupContext, setIsDrinkGroupContext] = useState(false); // standalone drink group (línea X)
    const [shouldSkipGarnish, setShouldSkipGarnish] = useState(false);

    // Varios Modal State
    const [showVariosModal, setShowVariosModal] = useState(false);
    const [variosName, setVariosName] = useState("");
    const [variosPrice, setVariosPrice] = useState("");
    const [variosQuantity, setVariosQuantity] = useState("1");

    const handleCustomerSearch = async (q: string) => {
        setCustomerSearchQuery(q);
        if (q.length < 2) {
            setCustomerResults([]);
            return;
        }
        setIsSearchingCustomer(true);
        const { data } = await supabase
            .from('profiles')
            .select('id, full_name, phone, balance')
            .ilike('full_name', `%${q}%`)
            .limit(5);
        setCustomerResults(data || []);
        setIsSearchingCustomer(false);
    };

    useEffect(() => {
        if (!selectedCustomerId) {
            setSelectedCustomerBalance(null);
            return;
        }
        supabase.from('profiles').select('balance').eq('id', selectedCustomerId).maybeSingle()
            .then(({ data }) => {
                if (data && data.balance > 0) setSelectedCustomerBalance(data.balance);
            });
    }, [selectedCustomerId]);

    const isWebTable = tableId === WEB_ORDER_TABLE_RETIRO || tableId === WEB_ORDER_TABLE_DELIVERY;

    const releaseCurrentTable = useCallback(async (customerIdForLookup?: string | null) => {
        const nowIso = new Date().toISOString();
        const idsToRelease = new Set<number>([Number(tableId)]);

        if (tableId === WEB_ORDER_TABLE_DELIVERY || orderType === "DELIVERY") idsToRelease.add(WEB_ORDER_TABLE_DELIVERY);
        if (tableId === WEB_ORDER_TABLE_RETIRO || orderType === "TAKEAWAY") idsToRelease.add(WEB_ORDER_TABLE_RETIRO);

        const cleanCurrentName = customerName.trim().replace(/^Cliente:\s*/i, "").toLowerCase();

        const { data: occupiedRows, error: occupiedErr } = await supabase
            .from("salon_tables")
            .select("id, items")
            .eq("status", "OCCUPIED");

        if (occupiedErr) {
            console.warn("⚠️ [releaseCurrentTable] No se pudieron revisar mesas ocupadas:", occupiedErr.message);
        } else {
            (occupiedRows || []).forEach((row: any) => {
                const items = Array.isArray(row.items) ? row.items : [];
                const meta = items.find((item: any) => item?.id === "meta-customer");
                const metaCustomerId = meta?.customer_id ? String(meta.customer_id) : null;
                const metaName = String(meta?.name || "").replace(/^Cliente:\s*/i, "").trim().toLowerCase();
                const sameCustomer = customerIdForLookup && metaCustomerId === customerIdForLookup;
                const sameNamedOpenTicket = !customerIdForLookup && cleanCurrentName && metaName === cleanCurrentName;
                if (sameCustomer || sameNamedOpenTicket) idsToRelease.add(Number(row.id));
            });
        }

        const targetIds = [...idsToRelease].filter(Number.isFinite);
        if (targetIds.length === 0) return [];

        const { data: releasedTables, error: releaseErr } = await supabase
            .from("salon_tables")
            .update({
                status: "FREE",
                total: 0,
                items: [],
                updated_at: nowIso
            })
            .in("id", targetIds)
            .select("id");

        if (releaseErr) throw releaseErr;

        await supabase
            .from("kitchen_tickets")
            .delete()
            .in("table_id", targetIds);

        return releasedTables || [];
    }, [customerName, orderType, supabase, tableId]);

    useEffect(() => {
        if (initialShowPayment && cart.length > 0) {
            setShowPaymentModal(true);
        }
    }, [initialShowPayment, cart.length]);

    useEffect(() => {
        fetch("/api/delivery-persons").then(r => r.json()).then(data => {
            if (Array.isArray(data)) setDeliveryPersons(data);
        }).catch(console.error);

        // Cargar Ofertas del Día (daily_promotions)
        supabase.from('daily_promotions').select('*').eq('active', true).then(({ data }) => {
            if (data) setDailyPromos(data);
        });
    }, []);

    const onMpOrderReady = useCallback((id: string | null) => {
        setMpPosOrderId(id);
    }, []);

    // Auto-limpiar feedback después de 3 segundos
    useEffect(() => {
        if (feedback) {
            const timer = setTimeout(() => setFeedback(null), isNarrow ? 1200 : 3000);
            return () => clearTimeout(timer);
        }
    }, [feedback]);

    // Auto-Slider para Promociones
    useEffect(() => {
        const promoProducts = products.filter((p: any) => 
            p.name.toLowerCase().includes('promo') || 
            p.name.toLowerCase().includes('oferta')
        );
        if (promoProducts.length <= 1) return;

        const interval = setInterval(() => {
            setCurrentPromoIndex(prev => (prev + 1) % promoProducts.length);
        }, 4000);

        return () => clearInterval(interval);
    }, [products]);

    /** Sincronizar ID de pedido web si viene por prop */
    useEffect(() => {
        if (webOrderId) {
            setCurrentWebOrderId(webOrderId);
        }
    }, [webOrderId]);

    /** Al cambiar de mesa, vaciar el store ya (evita mezclar pedidos entre mesas). */
    const lastTableIdRef = useRef<number | null>(null);
    useLayoutEffect(() => {
        // Solo limpiamos si cambiamos de mesa físicamente
        if (lastTableIdRef.current !== tableId) {
            useOrderStore.getState().clearCart();
            lastTableIdRef.current = tableId;
        }
        
        // INSTANT LOAD: If we have data from parent, use it NOW (esto SIEMPRE debe correr para sincronizar)
        if (initialTableData && initialTableData.status === 'OCCUPIED') {
            const items = Array.isArray(initialTableData.items) ? initialTableData.items : [];
            const newCartItems: CartItem[] = [];
            items.forEach((item: any) => {
                if (item.id === 'meta-customer') {
                    const rawName = item.name || "";
                    const cleanName = rawName.replace(/^Cliente:\s*/, "");
                    setCustomerName(cleanName);
                    setCustomerAddress(item.address || "");
                    setCustomerPhone(item.phone || "");
                    if (item.customer_id) {
                        setSelectedCustomerId(item.customer_id);
                    } else if (cleanName) {
                        void supabase.from('profiles').select('id').ilike('full_name', cleanName.trim()).limit(2).then(({ data: found }) => {
                            if (found?.length === 1) setSelectedCustomerId(found[0].id);
                        });
                    }
                } else {
                    newCartItems.push(normalizeTableItem(item));
                }
            });
            useOrderStore.getState().setCart(newCartItems);
        }
    }, [tableId, initialTableData]);

    const refreshData = async () => {
        if (isWebTable) {
            try {
                const { data, error } = await supabase
                    .from("orders")
                    .select("id, table_id, status, total, items, created_at, customer_name, customer_phone, customer_id, order_type, delivery_type, delivery_info, origen, paid, payment_method")
                    .eq("origen", "web").eq("paid", false).eq("es_cc", false).eq("es_comanda", false)
                    .not("status", "in", "(cancelado,pending_payment)")
                    .order("created_at")
                    .limit(100);
                if (error) throw error;
                setWebOrders((data as any[]).filter((o) => orderMatchesWebVirtualTable(o, tableId)));
            } catch (e) {
                console.error("Error loading web orders:", e);
                setWebOrders([]);
            }
        } else {
            const [{ data: tableData }, { data: tickets }] = await Promise.all([
                supabase.from("salon_tables").select("id, status, items, order_type").eq("id", tableId).single(),
                supabase.from("kitchen_tickets").select("items").eq("table_id", tableId).eq("status", "PENDING")
            ]);

            if (tableData) {
                if (tableData.order_type) setOrderType(tableData.order_type);
                
                const metaCust = tableData.items?.find((i: any) => i.id === 'meta-customer');
                if (metaCust?.name) {
                    setCustomerName(metaCust.name.replace('Cliente: ', ''));
                }
            } else {
                if (tableId >= 100 && tableId < 200) setOrderType('DELIVERY');
                else if (tableId >= 200) setOrderType('TAKEAWAY');
                else setOrderType('LOCAL');
            }

            const status = tableData?.status as string | undefined;
            
            // SECURITY: If the table is FREE, we MUST clear any legacy data in DB to prevent "ghost orders"
            if (status !== "OCCUPIED") {
                // Non-blocking cleanup
                supabase.from("kitchen_tickets").delete().eq("table_id", tableId).then(() => {});
                supabase.from("salon_tables").update({ items: [], total: 0 }).eq("id", tableId).then(() => {});
            }

            const persisted = (status === "OCCUPIED" && Array.isArray(tableData?.items)) ? tableData.items : [];

            // Limpiar datos previos del estado local SIEMPRE
            useOrderStore.getState().clearCart();
            setCustomerName("");
            setCustomerAddress("");
            setCustomerPhone("");

            const newCartItems: CartItem[] = [];

            if (status === "OCCUPIED" && persisted.length > 0) {
                persisted.forEach((item: any) => {
                    if (item.id === 'meta-customer') {
                        const rawName = item.name || "";
                        const cleanName = rawName.replace(/^Cliente:\s*/, "");
                        setCustomerName(cleanName);
                        setCustomerAddress(item.address || "");
                        setCustomerPhone(item.phone || "");
                        if (item.customer_id) {
                            setSelectedCustomerId(item.customer_id);
                        } else if (cleanName) {
                            void supabase.from('profiles').select('id').ilike('full_name', cleanName.trim()).limit(2).then(({ data: found }) => {
                                if (found?.length === 1) setSelectedCustomerId(found[0].id);
                            });
                        }
                    } else {
                        newCartItems.push(normalizeTableItem(item));
                    }
                });
            } else if (status === "OCCUPIED" && tickets?.length) {
                // Solo si la mesa está ocupada y no hay items en salon_tables: recuperar desde tickets 
                for (const ticket of tickets) {
                    for (const raw of ticket.items || []) {
                        const item = normalizeTableItem(raw);
                        if (item.name) newCartItems.push(item);
                    }
                }
            }
            
            if (newCartItems.length > 0) {
                setCart(newCartItems);
            }
        }
    };

    const handleSelectWebOrder = (order: any) => {
        clearCart();
        setCurrentWebOrderId(order.id);
        setWebOrderIsPaid(!!order.paid);
        setWebOrderPaymentMethod(order.payment_method || null);
        if (order.customer_name) setCustomerName(order.customer_name);
        if (order.customer_phone) setCustomerPhone(order.customer_phone);
        if (order.delivery_info && order.delivery_type === 'delivery') setCustomerAddress(order.delivery_info);
        if (order.items) {
            const itemsArray = Array.isArray(order.items) 
                ? order.items 
                : (typeof order.items === 'string' ? JSON.parse(order.items) : []);
                
            const newItems: CartItem[] = [];
            itemsArray.forEach((item: any) => {
                if (!item.is_meta && item.name) {
                    newItems.push({
                        id: item.id || item.product_id || 'manual-' + Math.random(),
                        name: item.name,
                        price: Number(item.price),
                        quantity: Number(item.quantity),
                        ...(item.gratis ? { gratis: true } : {}),
                    });
                }
            });
            setCart(newItems);
        }
    };

    const handleBackToWebList = () => {
        clearCart();
        setCurrentWebOrderId(null);
        refreshData();
    };

    useEffect(() => {
        const init = async () => {
            // Load waiters only if not already loaded
            if (waiters.length === 0) {
                supabase.from('profiles').select('id, full_name').eq('is_customer', false).then(({ data }) => {
                    if (data) setWaiters(data);
                });
            }

            if (webOrderData) {
                handleSelectWebOrder(webOrderData);
            } else if (initialTableData) {
                // Already loaded in useLayoutEffect
                return;
            } else if (webOrderId) {
                // Fetch only the specific order, not the whole list
                fetch(`/api/orders/${webOrderId}`).then(r => r.json()).then(res => {
                    if (res.data) handleSelectWebOrder(res.data);
                }).catch(console.error);
            } else {
                await refreshData();
            }
        };
        init();

        // Realtime: re-fetch when kitchen_tickets change for this table
        if (!isWebTable) {
            return enVivo(supabase, () => supabase
                .channel(`kitchen-tickets-table-${tableId}`)
                .on('postgres_changes', {
                    event: 'INSERT',
                    schema: 'public',
                    table: 'kitchen_tickets',
                    filter: `table_id=eq.${tableId}`,
                }, () => {
                    refreshData();
                })
                .subscribe());
        }
    }, [tableId, webOrderId, webOrderData]);

    const persistTableState = async () => {
        if (finishingRef.current) return;
        const liveCart = useOrderStore.getState().cart; // store fresco, no closure viejo
        if (liveCart.length === 0) return;
        const currentTotal = useOrderStore.getState().getTotal();
        const currentCart = [...liveCart];
        
        // Agregar metadata del cliente como un item virtual para persistencia
        if (customerName || customerAddress || customerPhone) {
            currentCart.push({
                id: 'meta-customer',
                name: customerName,
                address: customerAddress,
                phone: customerPhone,
                customer_id: selectedCustomerId,
                price: 0,
                quantity: 1
            } as any);
        }

        // Primero intentamos UPDATE (siempre tiene permiso).
        // Condición extra: solo actualizar si la mesa SIGUE como OCCUPIED.
        // Esto evita la race condition donde finishOrder ya puso FREE y esta
        // request en vuelo (anterior a finishingRef=true) sobreescribiría esa liberación.
        const { error: updateErr } = await supabase
            .from('salon_tables')
            .update({
                status: 'OCCUPIED',
                total: currentTotal,
                items: currentCart,
                updated_at: new Date().toISOString()
            })
            .eq('id', Number(tableId))
            .eq('status', 'OCCUPIED');
        
        if (updateErr) {
            console.error("❌ persistTableState UPDATE failed:", updateErr.message);
            // Fallback: intentar INSERT por si la mesa no existe
            const { error: insertErr } = await supabase
                .from('salon_tables')
                .insert({ 
                    id: Number(tableId), 
                    status: 'OCCUPIED', 
                    total: currentTotal, 
                    items: currentCart,
                    updated_at: new Date().toISOString()
                });
            if (insertErr) {
                console.error("❌ persistTableState INSERT fallback failed:", insertErr.message);
            }
        }
    };

    useEffect(() => {
        const timer = setTimeout(persistTableState, 1000);
        return () => clearTimeout(timer);
    }, [cart, tableId, customerName, customerPhone, customerAddress, notes]);

    const handleClose = useCallback(async () => {
        // Close UI immediately
        onClose();

        if (cart.length === 0) {
            // Background cleanup
            void (async () => {
                try {
                    const { data: pendingTickets } = await supabase
                        .from('kitchen_tickets')
                        .select('id')
                        .eq('table_id', tableId)
                        .eq('status', 'PENDING')
                        .limit(1);
                    if (!pendingTickets || pendingTickets.length === 0) {
                        await supabase.from('salon_tables').update({ status: 'FREE', total: 0, items: [] }).eq('id', tableId);
                    }
                } catch (e) {
                    console.error("Error cleaning up table on close:", e);
                }
            })();
        } else {
            // Background persist
            void persistTableState();
        }
    }, [onClose, cart.length, tableId, persistTableState, supabase]);

    const handleFreeTable = async () => {
        if (!confirm('¿Liberar esta mesa? Se perderán los items sin cobrar.')) return;
        
        // Detect ID from multiple sources to ensure success
        const idToCancel = webOrderId || currentWebOrderId;

        if (idToCancel) {
            const res = await fetch('/api/orders/estado', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orderId: idToCancel, estado: 'cancelado' }),
            }).catch(() => null);
            if (!res?.ok) {
                const out = await res?.json().catch(() => null);
                window.alert(`⚠️ ${out?.error || 'No se pudo cancelar el pedido.'}`);
                return;
            }
        }

        await releaseCurrentTable(selectedCustomerId);
        clearCart();
        
        if (onOrderComplete) onOrderComplete();
        onClose();
    };

    const subtotal = useOrderStore(state => state.getTotal());
    // Café gratis: con un cliente elegido, cada 10 cafés el siguiente se descuenta solo (el más barato).
    // Los pedidos web ya lo traen aplicado desde la app.
    const clienteCafe = isWebTable ? null : selectedCustomerId || null;
    const { data: fidelidadCliente } = useQuery({
        queryKey: ['fidelidad', clienteCafe],
        queryFn: () => fidelidadDeCliente(supabase, clienteCafe!),
        enabled: Boolean(clienteCafe),
        staleTime: 30_000,
    });
    const cafeGratis = useMemo(
        () => (clienteCafe && fidelidadCliente ? aplicarCafeGratis(cart, fidelidadCliente) : { items: cart, gratis: 0, ahorro: 0 }),
        [clienteCafe, fidelidadCliente, cart]
    );
    /** Lo que se guarda como venta: el carrito con los cafés gratis en su línea (precio 0). */
    const itemsVenta = cafeGratis.items;
    const total = subtotal + extraTotal - cafeGratis.ahorro;
    const discountAmount = Math.round(total * (discount / 100));
    const finalTotal = total - discountAmount;
    const isLoading = catLoading || prodLoading;

    useEffect(() => {
        setDiscountAmountInput(discountAmount > 0 ? String(discountAmount) : "");
    }, [discountAmount]);

    useEscape(() => {
        if (showPaymentModal) setShowPaymentModal(false);
        else if (showReceiptModal) setShowReceiptModal(false);
        else if (showConfigurator) { 
            setShowConfigurator(false); 
            setIsPlatoDiaContext(false); 
            setIsDrinkGroupContext(false); 
        }
        else if (showVariosModal) setShowVariosModal(false);
        else handleClose();
    });

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key.startsWith('F')) e.preventDefault();
            switch (e.key) {
                case 'F1': sendToKitchen(); break;
                case 'F2': setShowReceiptModal(true); break;
                case 'F3': document.getElementById('product-search')?.focus(); break;
                case 'F8': document.getElementById('customer-name-input')?.focus(); break;
                case 'F12':
                    if ((total > 0 || cafeGratis.gratis > 0) && !isFinishing) {
                        showPaymentModal ? finishOrder() : setShowPaymentModal(true);
                    }
                    break;
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [total, cafeGratis, isFinishing, showPaymentModal, showReceiptModal, showConfigurator, showVariosModal]);

    const handleEmitirFactura = async (overrideTotal?: number) => {
        const amount = overrideTotal ?? completedOrderData?.total;
        if (!amount) return;
        setIsFetchingCAE(true);
        try {
            const res = await fetch('/api/facturar', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ amount }),
            });
            const data = await res.json();
            if (!res.ok) {
                console.error('[ARCA] Error del servidor:', data);
                throw new Error(data.details || data.error || 'Error al facturar');
            }
            console.log('[ARCA] Respuesta OK → CAE:', data.cae, '| Comprobante:', data.voucher_number);
            const cae = { cae: String(data.cae), expiration: String(data.expiration), voucherNumber: Number(data.voucher_number) };
            setCaeData(cae);
            setInvoiceType('Factura C');
            // Intentar guardar CAE en la orden más reciente de esta mesa
            try {
                const { data: latest } = await supabase.from('orders').select('id').eq('table_id', tableId).order('created_at', { ascending: false }).limit(1).single();
                if (latest?.id) await supabase.from('orders').update({ cae: cae.cae, cae_expiration: cae.expiration, voucher_number: cae.voucherNumber }).eq('id', latest.id);
            } catch {}
            setIsKitchenReceipt(false);
            setShowReceiptModal(true);
        } catch (err: any) {
            console.error('[ARCA] Excepción:', err.message);
            setFeedback({ message: `ARCA: ${err.message}`, type: 'error' });
            setTimeout(() => setFeedback(null), 8000);
        } finally {
            setIsFetchingCAE(false);
        }
    };

    const handleTicketSinValidez = () => {
        setCaeData(null);
        setInvoiceType('Sin Validez');
        setIsKitchenReceipt(false);
        setShowReceiptModal(true);
    };

    const finishOrder = async (ctx?: { mpOrderId?: string | null; customerId?: string | null; printFactura?: boolean }) => {
        if (finalTotal === 0 && discount === 0 && cafeGratis.gratis === 0) return;
        const mpId = ctx?.mpOrderId ?? mpPosOrderId;
        const effectiveCustomerId = ctx?.customerId ?? selectedCustomerId;

        // ── CUENTA CORRIENTE: venta + cliente + saldo en un solo paso en el servidor ──
        if (paymentMethod === "CUENTA_CORRIENTE") {
            const ccCustomerId = effectiveCustomerId || (isWebTable ? (webOrderData?.customer_id || null) : null);
            if (!ccCustomerId) {
                window.alert("Para cobrar a cuenta corriente elegí el cliente de la lista.");
                return;
            }
            finishingRef.current = true; // frena persistTableState mientras se cierra la mesa
            setIsFinishing(true);
            let result: { ok?: boolean; error?: string; orderId?: string } = {};
            try {
                const res = await fetch('/api/orders/cuenta-corriente', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        tableId,
                        isWebTable,
                        customerId: ccCustomerId,
                        total: finalTotal,
                        discount,
                        items: itemsVenta,
                        waiterId: selectedWaiter || null,
                        deliveryPersonId: selectedDeliveryPerson || null,
                        webOrderId: webOrderId || currentWebOrderId || null,
                    }),
                });
                result = await res.json().catch(() => ({ error: `Error ${res.status}` }));
                if (!res.ok && !result.error) result.error = `Error ${res.status}`;
            } catch {
                result = { error: "Sin conexión. La mesa sigue abierta, probá de nuevo." };
            }

            if (result.ok || result.orderId) {
                // La venta quedó registrada: cerrar la mesa en pantalla.
                clearCart();
                setIsFinishing(false);
                setShowPaymentModal(false);
                if (onOrderComplete) onOrderComplete();
                onClose();
                if (result.error) setTimeout(() => window.alert(`⚠️ ${result.error}`), 300);
            } else {
                // No se guardó nada: la mesa queda como estaba.
                finishingRef.current = false;
                setIsFinishing(false);
                window.alert(`⚠️ ${result.error || "No se pudo cobrar."}`);
            }
            return;
        }

        finishingRef.current = true;
        setIsFinishing(true);
        try {
            {
                // Cliente de la venta. El café gratis se cuenta solo, desde los pedidos (lib/fidelidad.ts).
                const customerIdForDb = isWebTable ? (webOrderData?.customer_id || null) : effectiveCustomerId;
                if (customerIdForDb) void queryClient.invalidateQueries({ queryKey: ['fidelidad', customerIdForDb] });

                // ── Crear orden y liberar mesa ──
                if (!isWebTable) {
                    // Mesa real: intentar RPC atómico, y si no existe en la DB, usar fallback directo
                    const orderStatus = 'entregado';
                    let rpcDone = false;
                    try {
                        const { data: rpcResult, error: rpcErr } = await supabase.rpc('close_table_and_create_order', {
                            p_table_id: tableId,
                            p_total: finalTotal,
                            p_payment_method: paymentMethod,
                            p_status: orderStatus,
                            p_paid: true,
                            p_waiter_id: selectedWaiter || null,
                            p_customer_id: customerIdForDb || null,
                            p_customer_name: customerName || null,
                            p_discount: discount,
                            p_items: itemsVenta,
                            p_delivery_person_id: selectedDeliveryPerson ? parseInt(selectedDeliveryPerson) : null,
                        });
                        if (!rpcErr) {
                            rpcDone = true;
                            console.log("✅ [finishOrder] RPC success, order_id:", rpcResult?.order_id);
                        } else {
                            console.warn("⚠️ [finishOrder] close_table_and_create_order RPC falló o no existe:", rpcErr.message, "- usando fallback directo");
                        }
                    } catch (e: any) {
                        console.warn("⚠️ [finishOrder] Excepción en RPC, usando fallback:", e?.message);
                    }

                    if (!rpcDone) {
                        // Fallback: liberar mesa, registrar orden y actualizar tickets directamente
                        const { error: freeErr } = await supabase.from("salon_tables").update({ status: "FREE", total: 0, items: [] }).eq("id", tableId);
                        if (freeErr) console.error("❌ [finishOrder] salon_tables FREE failed:", freeErr.message);

                        await createOrder.mutateAsync({
                            table_id: tableId,
                            total: finalTotal,
                            payment_method: paymentMethod,
                            waiter_id: selectedWaiter || null,
                            discount: discount,
                            status: orderStatus,
                            paid: true,
                            customer_id: customerIdForDb || null,
                            customer_name: customerName || null,
                            delivery_person_id: selectedDeliveryPerson ? parseInt(selectedDeliveryPerson) : null,
                            items: itemsVenta,
                        });

                        // Cerrar tickets de cocina de la mesa
                        await supabase.from('kitchen_tickets')
                            .update({ status: 'DELIVERED' })
                            .eq('table_id', tableId)
                            .eq('status', 'PENDING');

                        await releaseCurrentTable(customerIdForDb);
                    }
                } else {
                    // Pedido web: se cobra el mismo pedido, sin crear otra venta.
                    const idToCharge = webOrderId || currentWebOrderId;
                    if (idToCharge) {
                        const { error: cobroErr } = await supabase.rpc('cobrar_pedido_web', {
                            p_id: idToCharge,
                            p_total: finalTotal,
                            p_payment_method: paymentMethod,
                            p_items: itemsVenta,
                            p_discount: discount,
                            p_customer_id: customerIdForDb,
                            p_waiter_id: selectedWaiter || null,
                            p_delivery_person_id: selectedDeliveryPerson ? parseInt(selectedDeliveryPerson) : null,
                        });
                        if (cobroErr) throw cobroErr;
                    } else {
                        await createOrder.mutateAsync({
                            table_id: tableId,
                            total: finalTotal,
                            payment_method: paymentMethod,
                            waiter_id: selectedWaiter || null,
                            discount: discount,
                            status: 'entregado',
                            paid: true,
                            customer_id: customerIdForDb,
                            customer_name: customerName || null,
                            delivery_person_id: selectedDeliveryPerson ? parseInt(selectedDeliveryPerson) : null,
                            items: itemsVenta,
                        });
                    }

                    const { error: freeErr } = await supabase.from("salon_tables").update({ status: "FREE", total: 0, items: [] }).eq("id", tableId);
                    if (freeErr) console.error("❌ [finishOrder] salon_tables FREE failed:", freeErr.message);

                    const releasedTables = await releaseCurrentTable(customerIdForDb);
                    if (releasedTables.length === 0) {
                        console.warn(`⚠️ [FinishOrder] No se encontró salon_tables id=${tableId} ni espejos de cliente para liberar.`);
                    }
                }

            }

            // ── INVENTARIO: una sola llamada para todo el pedido, sin frenar el cierre ──
            void supabase
                .rpc('descontar_stock_venta', { p_items: itemsVenta, p_web: Boolean(webOrderId || currentWebOrderId) })
                .then(async ({ error: stockErr }) => {
                    if (stockErr) console.error('[Stock] Error inventario:', stockErr.message);
                    // Pedido web cobrado acá: queda marcado para no volver a descontar (al editarlo se ajusta solo la diferencia).
                    const idWeb = webOrderId || currentWebOrderId;
                    if (!stockErr && idWeb) await supabase.from('orders').update({ stock_descontado: true }).eq('id', idWeb);
                    queryClient.invalidateQueries({ queryKey: ['insumos'] });
                    queryClient.invalidateQueries({ queryKey: ['stock'] });
                    queryClient.invalidateQueries({ queryKey: ['stock-bajo'] });
                });

            setIsKitchenReceipt(false);
            const savedCart = [...cart];
            const savedTotal = finalTotal;
            setFeedback({ message: "¡Venta registrada!", type: "success" });
            clearCart();

            setTimeout(() => {
                setFeedback(null);
                finishingRef.current = false;
                setIsFinishing(false);
                if (ctx?.printFactura) {
                    setCompletedOrderData({ cart: savedCart, total: savedTotal });
                    handleEmitirFactura(savedTotal);
                } else {
                    if (onOrderComplete) onOrderComplete();
                    onClose();
                }
            }, 150);
        } catch (error: any) {
            // La mesa ya fue liberada (salon_tables → FREE corre antes del insert).
            // Limpiar carrito de inmediato para que persistTableState no la re-ocupe.
            clearCart();
            finishingRef.current = false;
            setIsFinishing(false);
            setFeedback({ message: `Error al registrar la orden: ${error.message}`, type: "error" });
            setTimeout(() => {
                setFeedback(null);
                if (onOrderComplete) onOrderComplete();
                onClose();
            }, 3000);
        }
    };

    const sendToKitchen = async (skipClose = false, onlyKitchen = false) => {
        if (cart.length === 0) {
            setFeedback({ message: "La comanda está vacía", type: 'error' });
            setTimeout(() => setFeedback(null), 2000);
            return;
        }
        setIsFinishing(true);

        // ══════════════════════════════════════════════════════════
        // PASO 0: GUARDAR MESA COMO OCCUPIED — ANTES QUE TODO
        // Esto se ejecuta PRIMERO, independiente de cocina/inventario
        // ══════════════════════════════════════════════════════════
        try {
            const metaItems = [];
            if (customerName || selectedCustomerId) {
                metaItems.push({
                    id: 'meta-customer',
                    name: `Cliente: ${customerName || 'Alias'}`,
                    customer_id: selectedCustomerId,
                    price: 0,
                    quantity: 1,
                    category: 'METADATA'
                });
            }
            const fullCartItems = [...metaItems, ...cart];

            const { data: updData, error: updErr } = await supabase.from("salon_tables")
                .update({
                    items: fullCartItems,
                    status: 'OCCUPIED',
                    total: cart.reduce((sum, i) => sum + (i.price * i.quantity), 0),
                    updated_at: new Date().toISOString()
                })
                .eq('id', Number(tableId))
                .select();

            if (updErr) {
                const { error: insErr } = await supabase.from("salon_tables")
                    .insert({
                        id: Number(tableId),
                        items: fullCartItems,
                        status: 'OCCUPIED',
                        total: cart.reduce((sum, i) => sum + (i.price * i.quantity), 0),
                        updated_at: new Date().toISOString()
                    });
                if (insErr) {
                    setFeedback({ message: `Error DB: ${insErr.message}`, type: 'error' });
                }
            } else if (!updData || updData.length === 0) {
                const { error: insErr2 } = await supabase.from("salon_tables")
                    .insert({
                        id: Number(tableId),
                        items: fullCartItems,
                        status: 'OCCUPIED',
                        total: cart.reduce((sum, i) => sum + (i.price * i.quantity), 0),
                        updated_at: new Date().toISOString()
                    });
                if (insErr2) {
                    setFeedback({ message: `Error DB: ${insErr2.message}`, type: 'error' });
                }
            }
        } catch (mesaErr: any) {
            setFeedback({ message: `Error mesa: ${mesaErr.message}`, type: 'error' });
        }

        // ══════════════════════════════════════════════════════════
        // PASO 1: ENVIAR TICKET A COCINA
        // ══════════════════════════════════════════════════════════
        try {
            await sendKitchenTicket.mutateAsync({
                table_id: String(tableId),
                items: cart,
                notes: notes || "",
            });
        } catch (ticketErr: any) {
            // La mesa quedó guardada, pero la comanda no llegó: se avisa en lugar de decir "Enviado".
            console.error("[POS] comanda", ticketErr?.message);
            setFeedback({ message: `La mesa se guardó, pero la comanda no llegó a cocina: ${ticketErr?.message ?? "probá de nuevo"}`, type: 'error' });
            setTimeout(() => setFeedback(null), 4000);
            setIsFinishing(false);
            return;
        }

        // Stock se descuenta solo al cobrar (finishOrder), no al mandar a cocina

        setFeedback({ message: "Enviado a cocina ✅", type: 'success' });
        
        // No mostramos la pantalla de éxito si es solo una comanda de cocina
        if (skipClose && !onlyKitchen) {
            setCompletedOrderData({ cart: [...cart], total: total });
        }

        if (onOrderComplete) onOrderComplete();
        
        setTimeout(() => {
            setFeedback(null);
            if (!skipClose) {
                onClose(); 
            }
        }, 600);
        setIsFinishing(false);
    };

    const normalize = (s: string) =>
        (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    const categoryMap = useMemo(() => {
        const map: Record<string, string> = {};
        categories.forEach((c: any) => { map[c.id] = c.name; });
        return map;
    }, [categories]);

    const searchTerm = normalize(productSearch.trim());

    const DRINK_VARIANTS: Record<string, string[]> = {
        'coca':    ['Coca-Cola', 'Coca Zero', 'Sprite', 'Sprite Zero', 'Schweppes Pomelo', 'Aquarius Pera', 'Aquarius Manzana', 'Aquarius Pomelo', 'Aquarius Uva', 'Agua sin Gas', 'Agua con Gas'],
        'cerveza': ['Quilmes', 'Stella Artois', 'Patagonia', 'Corona'],
        'jugo':    ['Jugo de Naranja', 'Limonada', 'Exprimido'],
        'vino':    ['Vino Tinto', 'Vino Blanco', 'Copa de Vino'],
    };

    const expandDrinkGroups = (list: any[]): any[] => {
        const result: any[] = [];
        for (const p of list) {
            const n = normalize(p.name);
            const matchKey = Object.keys(DRINK_VARIANTS).find(k => n.includes(k));
            if (matchKey) {
                DRINK_VARIANTS[matchKey].forEach(variant => {
                    result.push({ ...p, id: `${p.id}-${variant}`, name: variant, _parentId: p.id, _parentPrice: p.price });
                });
            } else {
                result.push(p);
            }
        }
        return result;
    };

    const displayProducts = useMemo(() => {
        if (searchTerm) {
            return products.filter((p: any) =>
                normalize(p.name).includes(searchTerm) ||
                normalize(p.description ?? '').includes(searchTerm)
            );
        }
        if (activeCategory) {
            const catName = normalize(categoryMap[activeCategory] || '');
            const filtered = products.filter((p: any) => p.category_id === activeCategory);
            if (catName.includes('bebida')) return expandDrinkGroups(filtered);
            return filtered;
        }
        return products;
    }, [products, productSearch, activeCategory, categoryMap]);

    const categoryCounts = useMemo(() => {
        const counts: Record<string, number> = {};
        products.forEach((p: any) => {
            if (p.category_id) {
                counts[p.category_id] = (counts[p.category_id] || 0) + 1;
            }
        });
        return counts;
    }, [products]);

    const featuredProduct = useMemo(() => {
        return appSettings?.plato_del_dia_id 
            ? products.find((p: any) => p.id === appSettings.plato_del_dia_id)
            : products.find((p: any) => p.kind === 'plato_del_dia');
    }, [appSettings, products]);

    if (isLoading) {
        return (
            <div className="h-full flex items-center justify-center bg-background-secondary-default">
                <IconLoader2 className="animate-spin text-text-secondary" size={32} />
            </div>
        );
    }

    const applyDiscountPesos = (raw: number) => {
        const pesos = Math.min(total, Math.max(0, Math.round(raw) || 0));
        setDiscountAmountInput(pesos ? String(pesos) : "");
        setDiscount(total > 0 ? Math.round((pesos / total) * 10000) / 100 : 0);
    };

    const modalsJsx = (
        <>
            {/* ── MODALES ── */}
            {showReceiptModal && (
                <ReceiptModal
                    tableId={tableId}
                    invoiceType={invoiceType}
                    extraTotal={extraTotal}
                    cart={completedOrderData ? completedOrderData.cart : cart}
                    total={completedOrderData ? completedOrderData.total : total}
                    customerName={customerName}
                    customerId={selectedCustomerId || webOrderData?.customer_id}
                    isKitchen={isKitchenReceipt}
                    isPreview={isPrecuenta}
                    cae={caeData?.cae}
                    voucherNumber={caeData?.voucherNumber}
                    caeExpiration={caeData?.expiration}
                    onClose={() => {
                        setShowReceiptModal(false);
                        setCaeData(null);
                        setIsPrecuenta(false);
                        if (isKitchenReceipt) {
                            setIsKitchenReceipt(false);
                            onClose();
                        } else if (completedOrderData) {
                            setCompletedOrderData(null);
                            if (onOrderComplete) onOrderComplete();
                            onClose();
                        }
                    }}
                />
            )}

            {showPaymentModal && (
                <PaymentModal
                    tableId={tableId}
                    total={total}
                    finalTotal={finalTotal}
                    discount={discount}
                    setDiscount={setDiscount}
                    paymentMethod={paymentMethod}
                    setPaymentMethod={setPaymentMethod}
                    cart={cart}
                    cafeGratis={{ ahorro: cafeGratis.ahorro, gratis: cafeGratis.gratis, estado: clienteCafe ? fidelidadCliente ?? null : null }}
                    isFinishing={isFinishing}
                    onClose={() => {
                        setShowPaymentModal(false);
                        setMpPosOrderId(null);
                    }}
                    onConfirm={finishOrder}
                    discountPesos={Math.round(total * (discount / 100))}
                    onDiscountPesos={applyDiscountPesos}
                    onMpOrderReady={onMpOrderReady}
                    waiterId={selectedWaiter || null}
                    selectedCustomerId={selectedCustomerId}
                    setSelectedCustomerId={setSelectedCustomerId}
                    customerName={customerName}
                    setCustomerName={setCustomerName}
                />
            )}

            {/* ── FEEDBACK ── */}
            <AnimatePresence>
                {feedback && (
                    <div className="fixed inset-0 z-[100] flex items-center justify-center pointer-events-none">
                        <motion.div
                            initial={{ opacity: 0, scale: 0.9, y: 10 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.9, y: -10 }}
                            className={`pointer-events-auto px-8 py-6 rounded-2xl shadow-dropdown flex flex-col items-center gap-3 text-center ${
                                feedback.type === 'success' ? 'bg-accent-700 text-white' : 'bg-background-primary-default text-red-500 border border-red-100'
                            }`}
                        >
                            <div className={`w-12 h-12 rounded-full flex items-center justify-center ${feedback.type === 'success' ? 'bg-white/10' : 'bg-red-50'}`}>
                                {feedback.type === 'success' ? <IconCheck size={24} className="text-white" /> : <IconX size={24} className="text-red-500" />}
                            </div>
                            <p className="font-semibold text-lg">{feedback.message}</p>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
            {/* Product Configurator Modal (Drink, Garnish, Notes) */}
            <AnimatePresence>
                {showConfigurator && (
                    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
                        <motion.div 
                            initial={{ opacity: 0 }} 
                            animate={{ opacity: 1 }} 
                            exit={{ opacity: 0 }} 
                            className="absolute inset-0 bg-black/70 backdrop-blur-xl"
                            onClick={() => { setShowConfigurator(false); setIsPlatoDiaContext(false); setIsDrinkGroupContext(false); }}
                        />
                        <motion.div 
                            initial={{ opacity: 0, scale: 0.9, y: 30 }} 
                            animate={{ opacity: 1, scale: 1, y: 0 }} 
                            exit={{ opacity: 0, scale: 0.9, y: 30 }} 
                            className="relative bg-background-primary-default w-full max-w-2xl max-h-[92dvh] overflow-y-auto rounded-2xl md:rounded-2xl shadow-dropdown p-5 md:p-10"
                        >
                            <div className="flex items-center justify-between mb-8">
                                <div>
                                    <h2 className="text-2xl md:text-3xl font-semibold text-text-primary tracking-tight">Personalizar Pedido</h2>
                                    <p className="text-sm font-semibold text-text-secondary mt-1">
                                        {pendingProduct?.name}
                                    </p>
                                </div>
                                <Button
                                    onClick={() => { setShowConfigurator(false); setIsPlatoDiaContext(false); setIsDrinkGroupContext(false); }}
                                    variant="secondary" size="large" type="submit"
                                >
                                    <IconX size={28} />
                                </Button>
                            </div>

                            {/* Stepper Header */}
                            <div className="flex gap-1.5 mb-6">
                                {(() => {
                                    const n = pendingProduct?.name.toLowerCase() ?? '';
                                    if (n.includes('empanada')) return ['flavor', 'notes'];
                                    if (n.includes('filet') || n.includes('merluza')) return ['estilo', 'bebida', 'guarnicion', 'notas'];
                                    if (configStep === 'sandwich-filling' || n.includes('pebete') || n.includes('sacramento')) return ['relleno', 'notas'];
                                    return ['bebida', 'guarnicion', 'notas'];
                                })().map((step) => (
                                    <div
                                        key={step}
                                        className={`h-1 flex-1 rounded-full transition-all duration-500 ${
                                            (step === 'estilo' && configStep === 'fish-style') ||
                                            (step === 'relleno' && configStep === 'sandwich-filling') ||
                                            (step === 'bebida' && (configStep === 'drink-group' || configStep === 'drink-detail')) ||
                                            (step === 'guarnicion' && configStep === 'garnish') ||
                                            (step === 'flavor' && configStep === 'empanada-flavor') ||
                                            (step === 'notas' && configStep === 'notes') ||
                                            (step === 'notes' && configStep === 'notes')
                                                ? 'bg-accent-600' : 'bg-background-secondary-default'
                                        }`}
                                    />
                                ))}
                            </div>

                            <div className="min-h-[300px]">
                                {configStep === 'fish-style' && (
                                    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                                        <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">🐟 ¿Cómo lo querés?</h3>
                                        <div className="flex flex-col gap-3">
                                            {['Empanado', 'A la romana'].map(style => (
                                                <button
                                                    key={style}
                                                    onClick={() => {
                                                        setFishStyle(style);
                                                        setConfigStep('drink-detail');
                                                    }}
                                                    className="p-5 rounded-2xl bg-background-secondary-default border border-border-table hover:bg-accent-600 hover:text-white hover:border-accent-600 transition-all text-left font-semibold text-base"
                                                >
                                                    {style}
                                                </button>
                                            ))}
                                        </div>
                                    </motion.div>
                                )}

                                {configStep === 'sandwich-filling' && (
                                    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                                        <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">🥪 ¿Con qué relleno?</h3>
                                        <div className="flex flex-col gap-3">
                                            {['Salame y Queso', 'Jamón y Queso'].map(filling => (
                                                <button
                                                    key={filling}
                                                    onClick={() => {
                                                        setSandwichFilling(filling);
                                                        setConfigStep('notes');
                                                    }}
                                                    className="p-5 rounded-2xl bg-background-secondary-default border border-border-table hover:bg-accent-600 hover:text-white hover:border-accent-600 transition-all text-left font-semibold text-base"
                                                >
                                                    {filling}
                                                </button>
                                            ))}
                                        </div>
                                    </motion.div>
                                )}

                                {configStep === 'empanada-flavor' && (
                                    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                                        <h3 className="text-lg font-semibold mb-2 flex items-center gap-2">🥟 Elegí los gustos</h3>
                                        <p className="text-xs font-semibold text-text-secondary mb-4">
                                            Seleccioná la cantidad de cada sabor
                                        </p>
                                        <div className="flex flex-col gap-3">
                                            {['Carne', 'Pollo', 'Jamón y Queso', 'Choclo'].map(flavor => (
                                                <div key={flavor} className="flex items-center justify-between p-4 rounded-2xl bg-background-secondary-default">
                                                    <p className="font-semibold text-sm ">{flavor}</p>
                                                    <div className="flex items-center gap-3">
                                                        <button
                                                            onClick={() => setEmpanadaCounts(prev => ({ ...prev, [flavor]: Math.max(0, (prev[flavor] || 0) - 1) }))}
                                                            className="w-10 h-10 rounded-xl bg-background-tertiary-default hover:bg-gray-300 font-semibold text-lg active:scale-90 transition-all"
                                                        >−</button>
                                                        <span className="w-8 text-center font-semibold text-lg">{empanadaCounts[flavor] || 0}</span>
                                                        <button
                                                            onClick={() => setEmpanadaCounts(prev => ({ ...prev, [flavor]: (prev[flavor] || 0) + 1 }))}
                                                            className="w-10 h-10 rounded-xl bg-accent-600 text-white font-semibold text-lg active:scale-90 transition-all"
                                                        >+</button>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                        <div className="mt-4 flex items-center justify-between">
                                            <p className="text-sm font-semibold text-text-secondary">
                                                Total: <span className="text-text-primary font-semibold">{Object.values(empanadaCounts).reduce((a, b) => a + b, 0)}</span> empanadas
                                            </p>
                                            <Button
                                                onClick={() => {
                                                    const totalEmpanadas = Object.values(empanadaCounts).reduce((a, b) => a + b, 0);
                                                    if (totalEmpanadas === 0) {
                                                        setFeedback({ message: 'Elegí al menos un gusto', type: 'error' });
                                                        setTimeout(() => setFeedback(null), 2000);
                                                        return;
                                                    }
                                                    // Armar el detalle de gustos
                                                    const detalles = Object.entries(empanadaCounts)
                                                        .filter(([_, qty]) => qty > 0)
                                                        .map(([flavor, qty]) => `${qty} ${flavor}`)
                                                        .join(', ');
                                                    setSelectedFlavor(detalles);
                                                    setConfigStep('notes');
                                                }}
                                                variant="primary" size="large" type="submit"
                                            >
                                                Confirmar Gustos
                                            </Button>
                                        </div>
                                    </motion.div>
                                )}

                                {configStep === 'drink-detail' && (
                                    <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}>
                                        <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
                                            🥤 Selección de Bebida
                                        </h3>
                                        <div className="grid grid-cols-2 gap-2 max-h-[40dvh] md:max-h-[400px] overflow-y-auto pr-2 pb-4">
                                            {(isEspecialContext 
                                                ? ["Coca-Cola", "Coca Zero", "Sprite", "Sprite Zero", "Schweppes Pomelo", "Aquarius Pera", "Aquarius Manzana", "Aquarius Pomelo", "Aquarius Uva", "Agua sin Gas", "Agua con Gas"]
                                                : ["Coca-Cola", "Coca Zero", "Sprite", "Sprite Zero", "Schweppes Pomelo", "Aquarius Pera", "Aquarius Manzana", "Aquarius Pomelo", "Aquarius Uva", "Agua sin Gas", "Agua con Gas", "Quilmes", "Stella Artois", "Patagonia", "Corona", "Vino Tinto", "Vino Blanco", "Copa de Vino", "Jugo de Naranja", "Limonada", "Exprimido"]
                                            ).map(drink => (
                                                <button
                                                    key={drink}
                                                    onClick={() => { 
                                                        setSelectedDrink({ name: drink }); 
                                                        setConfigStep(shouldSkipGarnish ? 'notes' : 'garnish'); 
                                                    }}
                                                    className="p-3 rounded-xl bg-background-secondary-default border border-border-table hover:bg-accent-600 hover:text-white hover:border-accent-600 transition-all text-left"
                                                >
                                                    <p className="font-semibold text-xs">{drink}</p>
                                                </button>
                                            ))}
                                            <button
                                                onClick={() => { 
                                                    setSelectedDrink({ name: "Sin bebida" }); 
                                                    setConfigStep(shouldSkipGarnish ? 'notes' : 'garnish'); 
                                                }}
                                                className="p-3 rounded-xl bg-background-secondary-default text-text-secondary font-semibold text-xs hover:bg-background-tertiary-default text-left col-span-2 text-center mt-2"
                                            >
                                                Sin bebida
                                            </button>
                                        </div>
                                    </motion.div>
                                )}

                                {configStep === 'garnish' && (
                                    <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}>
                                        <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">🥗 Guarnición</h3>
                                        <div className="grid grid-cols-2 gap-2">
                                            {['Puré de Papas', 'Papas Fritas', 'Puré Mixto', 'Ensalada'].map(g => (
                                                <button
                                                    key={g}
                                                    onClick={() => { 
                                                        setSelectedGarnish({ name: g }); 
                                                        setConfigStep('notes'); 
                                                        if (g === 'Ensalada') setFeedback({ message: 'Recordá poner el sabor de la ensalada en notas', type: 'success' });
                                                    }}
                                                    className="p-4 rounded-2xl bg-background-secondary-default border border-border-table hover:bg-accent-600 hover:text-white hover:border-accent-600 transition-all text-left"
                                                >
                                                    <p className="font-semibold text-xs ">{g}</p>
                                                </button>
                                            ))}
                                            <Button
                                                onClick={() => { setSelectedGarnish({ name: "Sin guarnición" }); setConfigStep('notes'); }}
                                                variant="secondary" size="large" type="submit"
                                            >
                                                Sin guarnición
                                            </Button>
                                        </div>
                                        <button onClick={() => setConfigStep('drink-detail')} className="mt-4 text-xs font-semibold text-text-secondary hover:text-text-primary">← Volver a bebida</button>
                                    </motion.div>
                                )}

                                {configStep === 'notes' && (
                                    <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}>
                                        <h3 className="text-lg font-semibold mb-4">📝 Observaciones {selectedGarnish?.name === 'Ensalada' && <span className="text-red-500">(Sabor de ensalada)</span>}</h3>
                                        <textarea
                                            value={configNotes}
                                            onChange={(e) => setConfigNotes(e.target.value)}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter' && !e.shiftKey) {
                                                    e.preventDefault();
                                                    handleConfirmConfig();
                                                }
                                            }}
                                            placeholder={selectedGarnish?.name === 'Ensalada' ? "Especificá el sabor de la ensalada..." : "Ej: Sin sal, carne bien cocida..."}
                                            className="w-full p-5 rounded-2xl bg-background-secondary-default border-transparent focus:bg-background-primary-default focus:ring-4 ring-black/5 outline-none font-semibold text-base min-h-[120px] resize-none"
                                        />
                                        
                                        <div className="mt-6 flex gap-2">
                                            <Button
                                                onClick={() => {
                                                    const n = pendingProduct?.name.toLowerCase() ?? '';
                                                    const isSandwichBack = n.includes('pebete') || n.includes('sacramento') || n.includes('sandwich');
                                                    if (isSandwichBack) setConfigStep('sandwich-filling');
                                                    else if (shouldSkipGarnish) setConfigStep('drink-detail');
                                                    else setConfigStep('garnish');
                                                }}
                                                variant="secondary" size="large" type="submit" className="flex-1"
                                            >
                                                Volver
                                            </Button>
                                            <Button 
                                                onClick={handleConfirmConfig}
                                                variant="primary" size="large" type="submit" className="flex-[2]"
                                            >
                                                Finalizar y Agregar
                                            </Button>
                                        </div>
                                    </motion.div>
                                )}
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* Varios Modal */}
            <AnimatePresence>
                {showVariosModal && (
                    <div className="fixed inset-0 z-[130] flex items-center justify-center p-4">
                        <motion.div 
                            initial={{ opacity: 0 }} 
                            animate={{ opacity: 1 }} 
                            exit={{ opacity: 0 }} 
                            className="absolute inset-0 bg-black/70 backdrop-blur-xl"
                            onClick={() => setShowVariosModal(false)}
                        />
                        <motion.div 
                            initial={{ opacity: 0, scale: 0.9, y: 30 }} 
                            animate={{ opacity: 1, scale: 1, y: 0 }} 
                            exit={{ opacity: 0, scale: 0.9, y: 30 }} 
                            className="relative bg-background-primary-default w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-2xl md:rounded-2xl shadow-dropdown p-5 md:p-10"
                        >
                            <div className="flex items-center justify-between mb-8">
                                <div>
                                    <h2 className="text-2xl font-semibold text-text-primary tracking-tight">Agregar Varios</h2>
                                    <p className="text-xs font-semibold text-text-secondary mt-1">Ítem manual</p>
                                </div>
                                <button
                                    onClick={() => setShowVariosModal(false)}
                                    className="w-12 h-12 rounded-2xl bg-background-secondary-default flex items-center justify-center text-text-secondary hover:text-text-primary transition-colors"
                                >
                                    <IconX size={24} />
                                </button>
                            </div>

                            <form onSubmit={handleAddVarios} className="space-y-6">
                                <div>
                                    <label className="block text-xs font-semibold text-text-secondary mb-2 ml-1">Nombre / Descripción</label>
                                    <InputBase
                                        type="text"
                                        autoFocus
                                        value={variosName}
                                        onChange={(e) => setVariosName(e.target.value)}
                                        placeholder="Ej: Plato Especial, Postre Extra..."
                                        size="large" fieldClassName="w-full"
                                    />
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-xs font-semibold text-text-secondary mb-2 ml-1">Precio Unitario ($)</label>
                                        <InputBase
                                            type="number"
                                            value={variosPrice}
                                            onChange={(e) => setVariosPrice(e.target.value)}
                                            placeholder="0"
                                            size="large" fieldClassName="w-full"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-text-secondary mb-2 ml-1">Cantidad</label>
                                        <InputBase
                                            type="number"
                                            value={variosQuantity}
                                            onChange={(e) => setVariosQuantity(e.target.value)}
                                            placeholder="1"
                                            size="large" fieldClassName="w-full"
                                        />
                                    </div>
                                </div>

                                <Button
                                    type="submit"
                                    variant="primary" size="large" className="w-full mt-4"
                                >
                                    Agregar al Pedido
                                </Button>
                            </form>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </>
    );

    const orderTypeLabel = orderType === 'LOCAL' ? 'Salón' : orderType === 'DELIVERY' ? 'Delivery' : 'Retiro';
    const cycleOrderType = () => {
        const cycle: Array<'LOCAL' | 'DELIVERY' | 'TAKEAWAY'> = ['LOCAL', 'DELIVERY', 'TAKEAWAY'];
        const next = cycle[(cycle.indexOf(orderType) + 1) % cycle.length];
        setOrderType(next);
        supabase.from('salon_tables').update({ order_type: next }).eq('id', tableId).then(() => {});
    };

    if (isNarrow) {
        const sortedCategories = [...categories].sort((a: any, b: any) => (a.sort_order || 0) - (b.sort_order || 0));
        const itemsCount = cart.reduce((n, i) => n + i.quantity, 0);

        return (
            <>
            <div data-bajo-aviso className="fixed inset-x-0 top-0 bottom-16 md:bottom-0 z-[40] flex flex-col bg-background-secondary-default text-text-primary">
                {/* ── PANTALLA DE LA MESA ── */}
                <header className="relative flex h-14 shrink-0 items-center gap-2 border-b border-border-table/50 bg-background-primary-default px-2.5">
                    <button
                        onClick={isWebTable && currentWebOrderId ? handleBackToWebList : handleClose}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-background-secondary-default active:scale-95"
                        aria-label="Volver"
                    >
                        <IconArrowLeft size={20} />
                    </button>
                    <input
                        type="text"
                        value={customerSearchQuery !== "" ? customerSearchQuery : customerName.replace('Cliente: ', '')}
                        onChange={(e) => {
                            setCustomerSearchQuery(e.target.value);
                            setCustomerName(e.target.value);
                            setSelectedCustomerId(null); // al escribir se pierde el vínculo hasta elegir de la lista
                            if (!e.target.value) { setCustomerResults([]); }
                            else handleCustomerSearch(e.target.value);
                        }}
                        placeholder={tableId < 100 ? `Mesa ${tableId}` : "Pedido"}
                        className="min-w-0 flex-1 bg-transparent text-lg font-semibold leading-tight outline-none placeholder:text-text-primary"
                    />
                    <button
                        type="button"
                        onClick={cycleOrderType}
                        className="shrink-0 rounded-lg bg-accent-100/30 px-2 py-1 text-xs font-semibold text-text-secondary active:scale-95"
                    >
                        {orderTypeLabel}
                    </button>
                    <NativeSelect
                        value={selectedWaiter}
                        onChange={(e) => setSelectedWaiter(e.target.value)}
                        className="ml-auto w-32 shrink-0"
                        aria-label="Mozo"
                    >
                        <option value="">Mozo</option>
                        {waiters.map(w => <option key={w.id} value={w.id}>{w.full_name}</option>)}
                    </NativeSelect>
                    {customerResults.length > 0 && customerSearchQuery && (
                        <div className="absolute left-2 right-2 top-full z-50 mt-1 divide-y divide-border-table overflow-hidden rounded-xl border border-border-table bg-background-primary-default shadow-dropdown">
                            {customerResults.map(c => (
                                <button
                                    key={c.id}
                                    onClick={() => {
                                        setSelectedCustomerId(c.id);
                                        setCustomerName(c.full_name);
                                        setSelectedCustomerBalance(c.balance);
                                        setCustomerSearchQuery("");
                                        setCustomerResults([]);
                                    }}
                                    className="flex w-full flex-col items-start px-4 py-3 text-left"
                                >
                                    <span className="font-semibold leading-tight">{c.full_name}</span>
                                    <span className="text-xs font-semibold text-text-secondary">
                                        {c.phone || "Sin tel"}
                                    </span>
                                </button>
                            ))}
                        </div>
                    )}
                </header>
                {isWebTable && currentWebOrderId && <EstadoPedidoWeb orderId={currentWebOrderId} />}

                <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
                    {cart.length === 0 ? (
                        <div className="flex h-full flex-col items-center justify-center gap-2 py-10 text-text-secondary">
                            <IconToolsKitchen2 size={36} className="opacity-40" />
                            <p className="text-sm font-semibold">Todavía no hay productos</p>
                            <p className="text-xs">Tocá "Agregar productos"</p>
                        </div>
                    ) : (
                        <ul className="flex flex-col gap-2">
                            {cart.map((item, index) => (
                                <li key={index} className="rounded-2xl border border-border-table/50 bg-background-primary-default p-3">
                                    <div className="flex items-start justify-between gap-3">
                                        <p className="min-w-0 flex-1 break-words text-[15px] font-semibold leading-snug">{item.name}</p>
                                        <button
                                            onClick={() => removeFromCart(index)}
                                            className="-mr-1 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-text-secondary active:bg-red-50 active:text-red-600"
                                            aria-label="Quitar"
                                        >
                                            <IconTrash size={18} />
                                        </button>
                                    </div>
                                    {item.notes && <p className="mt-0.5 text-xs font-semibold text-text-secondary">{item.notes}</p>}
                                    <div className="mt-2 flex items-center justify-between">
                                        <div className="flex items-center gap-1 rounded-xl bg-background-secondary-default p-1">
                                            <button onClick={() => updateQuantity(index, -1)} className="flex h-9 w-9 items-center justify-center rounded-lg bg-background-primary-default shadow-sm active:scale-95" aria-label="Menos">
                                                <IconMinus size={16} />
                                            </button>
                                            <span className="w-8 text-center text-base font-semibold">{item.quantity}</span>
                                            <button onClick={() => updateQuantity(index, 1)} className="flex h-9 w-9 items-center justify-center rounded-lg bg-background-primary-default shadow-sm active:scale-95" aria-label="Más">
                                                <IconPlus size={16} />
                                            </button>
                                        </div>
                                        <span className="text-lg font-semibold">{formatARS(Number(item.price || 0) * Number(item.quantity || 1))}</span>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}

                    <div className="mt-3">
                        {showNoteEditor || notes ? (
                            <InputBase
                                type="text"
                                value={notes}
                                autoFocus={showNoteEditor && !notes}
                                onChange={(e) => setNotes(e.target.value)}
                                onBlur={() => setShowNoteEditor(false)}
                                placeholder="Nota para cocina"
                                size="large" fieldClassName="w-full"
                            />
                        ) : (
                            <button onClick={() => setShowNoteEditor(true)} className="text-sm font-semibold text-accent-600 underline underline-offset-2">
                                Agregar nota
                            </button>
                        )}
                    </div>
                </div>

                {/* ── Barra fija: total + acciones ── */}
                <div className="shrink-0 border-t border-border-table/50 bg-background-primary-default px-3 pb-3 pt-2 shadow-[0_-6px_20px_rgba(26,48,40,0.08)]">
                    <div className="flex items-end justify-between">
                        <span className="text-xs font-semibold text-text-secondary">
                            Total · {itemsCount} {itemsCount === 1 ? "ítem" : "ítems"}
                        </span>
                        <span className="text-3xl font-semibold leading-none">{formatARS(finalTotal)}</span>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                        <Button
                            onClick={() => setShowAddProducts(true)}
                            variant="secondary" size="large" type="submit"
                        >
                            Agregar productos
                        </Button>
                        <button
                            onClick={() => setShowPaymentModal(true)}
                            disabled={cart.length === 0 || isFinishing}
                            className="h-14 rounded-2xl bg-accent-700 text-[15px] font-semibold text-white shadow-lg active:scale-[0.98] disabled:opacity-40"
                        >
                            Cerrar mesa
                        </button>
                    </div>
                    <div className="mt-2 flex items-center justify-center gap-5 text-xs font-semibold text-text-secondary">
                        <button onClick={() => sendToKitchen()} disabled={cart.length === 0 || isFinishing} className="underline underline-offset-2 disabled:opacity-40">Enviar a cocina</button>
                        <button onClick={() => { setIsKitchenReceipt(false); setIsPrecuenta(true); setShowReceiptModal(true); }} className="underline underline-offset-2">Pre-cuenta</button>
                        <button onClick={handleFreeTable} className="underline underline-offset-2 text-red-700">Liberar</button>
                    </div>
                </div>

                {/* ── AGREGAR PRODUCTOS (pantalla completa) ── */}
                {showAddProducts && (
                    <div className="absolute inset-0 z-[45] flex flex-col bg-background-secondary-default">
                        <div className="flex shrink-0 items-center gap-2 border-b border-border-table/50 bg-background-primary-default p-2.5">
                            <div className="relative min-w-0 flex-1">
                                <IconSearch size={18} className="pointer-events-none absolute z-10 left-3 top-1/2 -translate-y-1/2 text-text-secondary" />
                                <InputBase
                                    type="search"
                                    value={productSearch}
                                    onChange={(e) => setProductSearch(e.target.value)}
                                    placeholder="Buscar producto"
                                    size="large" fieldClassName="w-full pl-10"
                                />
                            </div>
                            <button
                                onClick={() => { setShowAddProducts(false); setProductSearch(""); }}
                                className="h-11 shrink-0 rounded-xl bg-accent-700 px-5 text-[15px] font-semibold text-white active:scale-95"
                            >
                                Listo
                            </button>
                        </div>
                        <div className="flex shrink-0 gap-2 overflow-x-auto border-b border-border-table/40 bg-background-primary-default px-2.5 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                            <button
                                onClick={() => setActiveCategory(null)}
                                className={`shrink-0 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold ${!activeCategory ? 'border-[#5f5c46] bg-accent-700 text-white' : 'border-border-table/70 bg-background-primary-default text-text-primary'}`}
                            >
                                Todos
                            </button>
                            {sortedCategories.map((c: any) => (
                                <button
                                    key={c.id}
                                    onClick={() => setActiveCategory(c.id)}
                                    className={`shrink-0 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold ${activeCategory === c.id ? 'border-[#5f5c46] bg-accent-700 text-white' : 'border-border-table/70 bg-background-primary-default text-text-primary'}`}
                                >
                                    {c.name}
                                </button>
                            ))}
                        </div>
                        <div className="min-h-0 flex-1 overflow-y-auto p-2.5">
                            {displayProducts.length === 0 ? (
                                <p className="py-12 text-center text-sm font-semibold text-text-secondary">No hay productos para mostrar.</p>
                            ) : (
                                <div className="grid grid-cols-2 gap-2">
                                    {displayProducts.map((item: any) => (
                                        <button
                                            key={item.id}
                                            onClick={() => handleSelectProduct(item)}
                                            className="flex min-h-[84px] flex-col justify-between gap-1 rounded-2xl border border-border-table/50 bg-background-primary-default p-3 text-left active:scale-[0.98]"
                                        >
                                            <span className="break-words text-[14px] font-semibold leading-snug">{item.name}</span>
                                            <span className="text-base font-semibold text-text-secondary">{formatARS(item._parentPrice ?? item.price)}</span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                )}

            </div>
            {/* Fuera del contenedor para quedar por encima del menú de navegación */}
            {modalsJsx}
            </>
        );
    }

    return (
        <div className="h-full flex flex-col bg-background-secondary-default overflow-hidden">

            {/* ── HEADER: Minimalist & Premium ── */}
            
            {isWebTable && currentWebOrderId && <EstadoPedidoWeb orderId={currentWebOrderId} />}<div className="px-4 py-3 bg-background-primary-default border-b border-border-table shrink-0 shadow-sm z-20">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-6">
                        {isWebTable && currentWebOrderId && (
                            <button onClick={handleBackToWebList} className="w-12 h-12 rounded-2xl bg-background-secondary-default flex items-center justify-center hover:bg-background-secondary-default transition-all active:scale-95">
                                <IconChevronLeft size={22} className="text-text-primary" />
                            </button>
                        )}
                        
                        <div className="relative group">
                            <div className="w-16 h-16 bg-accent-700 rounded-2xl flex items-center justify-center text-white shadow-xl shadow-slate-200 transition-all group-hover:scale-105">
                                <span className="font-semibold text-3xl tracking-tight">
                                    {(() => {
                                        const clean = customerName.replace('Cliente: ', '');
                                        if (tableId === WEB_ORDER_TABLE_RETIRO) return 'R';
                                        if (tableId === WEB_ORDER_TABLE_DELIVERY) return 'E';
                                        if (clean) return clean.charAt(0).toUpperCase();
                                        return tableId < 100 ? tableId : 'N';
                                    })()}
                                </span>
                            </div>
                            <div className="absolute -top-1 -right-1 w-5 h-5 bg-emerald-500 border-4 border-white rounded-full" />
                        </div>

                        <div className="flex-1 min-w-0">
                            <div className="flex flex-col relative">
                                <input
                                    id="customer-name-input"
                                    type="text"
                                    value={customerSearchQuery !== "" ? customerSearchQuery : customerName.replace('Cliente: ', '')}
                                    onChange={(e) => {
                                        setCustomerSearchQuery(e.target.value);
                                        setCustomerName(e.target.value);
                                        setSelectedCustomerId(null); // al escribir se pierde el vínculo hasta elegir de la lista
                                        if (!e.target.value) {
                                            setCustomerResults([]);
                                        } else {
                                            handleCustomerSearch(e.target.value);
                                        }
                                    }}
                                    placeholder={tableId < 100 ? `Mesa ${tableId}` : "Nombre del pedido..."}
                                    className="text-4xl font-semibold text-text-primary tracking-tight leading-none bg-transparent border-none outline-none p-0 w-full placeholder:text-text-tertiary"
                                />
                                {customerResults.length > 0 && customerSearchQuery && (
                                    <div className="absolute top-full left-0 w-80 mt-2 bg-background-primary-default rounded-xl shadow-dropdown border border-border-table z-50 overflow-hidden divide-y divide-border-table">
                                        {customerResults.map(c => (
                                            <button
                                                key={c.id}
                                                onClick={() => {
                                                    setSelectedCustomerId(c.id);
                                                    setCustomerName(c.full_name);
                                                    setSelectedCustomerBalance(c.balance);
                                                    setCustomerSearchQuery("");
                                                    setCustomerResults([]);
                                                }}
                                                className="w-full px-4 py-3 text-left hover:bg-background-secondary-default flex flex-col items-start transition-colors"
                                            >
                                                <div className="font-semibold text-text-primary leading-tight">{c.full_name}</div>
                                                <div className="flex justify-between w-full items-center mt-1">
                                                    <span className="text-xs text-text-secondary font-semibold ">{c.phone || "Sin tel"}</span>
                                                </div>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                            <div className="flex items-center gap-2 mt-1">
                                <button
                                    type="button"
                                    onClick={() => {
                                        const cycle: Array<'LOCAL' | 'DELIVERY' | 'TAKEAWAY'> = ['LOCAL', 'DELIVERY', 'TAKEAWAY'];
                                        const next = cycle[(cycle.indexOf(orderType) + 1) % cycle.length];
                                        setOrderType(next);
                                        supabase.from('salon_tables').update({ order_type: next }).eq('id', tableId).then(() => {});
                                    }}
                                    className={`px-2 py-0.5 rounded-md text-xs font-semibold transition-all active:scale-95 cursor-pointer ${orderType === 'LOCAL' ? 'bg-background-secondary-default text-text-secondary hover:bg-background-tertiary-default' : orderType === 'DELIVERY' ? 'bg-sky-100 text-sky-600 hover:bg-sky-200' : 'bg-amber-100 text-amber-600 hover:bg-amber-200'}`}
                                    title="Clic para cambiar"
                                >
                                    {orderType === 'LOCAL' ? 'Salón' : orderType === 'DELIVERY' ? 'Delivery' : 'Retiro'}
                                </button>
                                <span className="text-xs text-text-secondary font-semibold">• {cart.reduce((s, i) => s + i.quantity, 0)} ÍTEMS</span>
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-3">
                        <NativeSelect
                            value={selectedWaiter}
                            onChange={(e) => setSelectedWaiter(e.target.value)}
                            
                        >
                            <option value="">Mozo...</option>
                            {waiters.map(w => <option key={w.id} value={w.id}>{w.full_name}</option>)}
                        </NativeSelect>

                        <button
                            onClick={() => {
                                setIsKitchenReceipt(false);
                                setIsPrecuenta(true);
                                setShowReceiptModal(true);
                            }}
                            className="w-11 h-11 flex items-center justify-center rounded-xl bg-background-secondary-default hover:bg-background-secondary-default text-text-secondary hover:text-text-primary transition-all active:scale-95"
                            title="Imprimir Pre-cuenta"
                        >
                            <IconPrinter size={20} />
                        </button>
                    </div>

                        <div className="h-10 w-[1px] bg-background-secondary-default mx-2" />

                        <button
                            onClick={handleFreeTable}
                            className="h-11 px-5 rounded-xl text-red-500 bg-red-50 hover:bg-red-100 text-xs font-semibold transition-all active:scale-95"
                        >
                            Liberar
                        </button>
                        
                        <button
                            onClick={handleClose}
                            className="w-11 h-11 flex items-center justify-center rounded-full bg-background-secondary-default hover:bg-background-tertiary-default text-text-primary transition-all active:scale-90"
                        >
                            <IconX size={20} />
                        </button>
                    </div>
                </div>

            {/* ── BODY ── */}
            <div className="flex-1 flex overflow-hidden">

                {/* ── IZQUIERDA: búsqueda + categorías + productos ── */}
                <div className="flex-1 flex flex-col overflow-hidden">

                    {/* Barra de búsqueda */}
                    <div className="px-4 py-3 bg-background-primary-default border-b border-border-table shrink-0 flex gap-2">
                        <div className="relative flex-1">
                            <IconSearch className="pointer-events-none absolute z-10 left-3 top-1/2 -translate-y-1/2 text-text-secondary" size={15} />
                            <InputBase
                                id="product-search"
                                type="text"
                                autoFocus
                                value={productSearch}
                                onChange={(e) => { setProductSearch(e.target.value); setActiveCategory(null); }}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' && displayProducts.length > 0) {
                                        handleSelectProduct(displayProducts[0]);
                                        setProductSearch("");
                                    }
                                }}
                                placeholder="Buscar producto..."
                                size="large" fieldClassName="w-full pl-9"
                                autoComplete="off"
                            />
                        </div>
                        <Button
                            onClick={() => {
                                setVariosName("");
                                setVariosPrice("");
                                setVariosQuantity("1");
                                setShowVariosModal(true);
                            }}
                            variant="primary" size="large" type="submit" className="shrink-0"
                        >
                            + Varios
                        </Button>
                    </div>

                    {/* Sub-header: volver a categorías cuando hay una activa */}
                    {(activeCategory || searchTerm) && (
                        <div className="px-4 py-2 bg-background-primary-default border-b border-border-table shrink-0 flex items-center gap-2">
                            <button
                                onClick={() => { setActiveCategory(null); setProductSearch(''); }}
                                className="flex items-center gap-1.5 text-xs font-semibold text-text-secondary hover:text-text-primary transition-colors"
                            >
                                <IconChevronLeft size={14} />
                                {searchTerm
                                    ? `Resultados para "${productSearch}"`
                    : (categories.find((c: any) => c.id === activeCategory)?.name ?? 'Categoría')}
                            </button>
                        </div>
                    )}

                    {/* Área principal: categorías o productos */}
                    <div className="flex-1 overflow-y-auto p-3 no-scrollbar">
                        {isShowingDailyOffers ? (
                            <div className="space-y-6">
                                <div className="flex items-center justify-between mb-4">
                                    <h3 className="text-xl font-semibold text-text-primary">Ofertas del Día</h3>
                                    <button 
                                        onClick={() => setIsShowingDailyOffers(false)}
                                        className="text-xs font-semibold text-text-secondary hover:text-text-primary"
                                    >
                                        Volver ←
                                    </button>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {dailyPromos.map(promo => (
                                        <button
                                            key={promo.id}
                                            onClick={() => {
                                                const nameLower = (promo.name || "").toLowerCase();
                                                const isCoffee = nameLower.includes("café") || nameLower.includes("cafe") || 
                                                               nameLower.includes("jarrito") || nameLower.includes("té") || 
                                                               nameLower.includes("te") || nameLower.includes("submarino");
                                                
                                                if (isCoffee) {
                                                    addToCart({
                                                        id: `promo-${promo.id}`,
                                                        name: promo.name,
                                                        price: promo.price || 0,
                                                        quantity: 1
                                                    });
                                                    setFeedback({ message: `Agregado: ${promo.name}`, type: 'success' });
                                                } else {
                                                    addToCart({
                                                        id: `promo-${promo.id}`,
                                                        name: promo.name,
                                                        price: promo.price || 0,
                                                        quantity: 1
                                                    });
                                                    setFeedback({ message: `Agregado: ${promo.name}`, type: 'success' });
                                                }
                                            }}
                                            className="p-6 rounded-2xl bg-background-primary-default border border-border-table shadow-sm text-left hover:scale-[1.02] active:scale-98 transition-all group"
                                        >
                                            <h4 className="text-lg font-semibold text-text-primary mb-1 group-hover:text-blue-600">{promo.name}</h4>
                                            <p className="text-2xl font-semibold text-text-primary">${(promo.price || 0).toLocaleString('es-AR')}</p>
                                        </button>
                                    ))}
                                    {dailyPromos.length === 0 && (
                                        <div className="col-span-2 py-12 text-center">
                                            <p className="text-text-secondary font-semibold">No hay ofertas cargadas hoy.</p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ) : !searchTerm && !activeCategory ? (
                            <div className="flex flex-col gap-4">
                                {/* ── Accesos rápidos — barra Bloom ── */}
                                <div className="flex gap-2.5 mb-4">

                                    {/* Plato del Día — pill verde inglés destacado */}
                                    <button
                                        onClick={() => {
                                            if (featuredProduct) {
                                                setPendingProduct(featuredProduct);
                                                const nameLower = featuredProduct.name.toLowerCase();
                                                const platoDiaHasGarnish = nameLower.includes("guarnicion") || nameLower.includes("guarnición") ||
                                                                            nameLower.includes("c/guarn") || nameLower.includes("con guarn");
                                                setConfigStep('drink-detail');
                                                setSelectedDrinkGroup(null);
                                                setSelectedDrink(null);
                                                setSelectedGarnish(null);
                                                setSelectedFlavor(null);
                                                setConfigNotes("");
                                                setShouldSkipGarnish(!platoDiaHasGarnish);
                                                setIsEspecialContext(true);
                                                setIsPlatoDiaContext(true);
                                                setShowConfigurator(true);
                                            } else {
                                                const cat = categories.find(c => c.name.toLowerCase().includes('plato'));
                                                if (cat) setActiveCategory(cat.id);
                                            }
                                        }}
                                        className="flex-[1.3] flex items-center px-4 py-3 rounded-xl bg-english-700 text-bloom-cream text-left hover:bg-english-600 active:scale-[0.98] transition-all min-h-[60px]"
                                    >
                                        <div className="flex flex-col min-w-0 flex-1">
                                            <span className="text-xs font-semibold text-bloom-gold/70 mb-0.5">Plato del Día</span>
                                            <span className="text-[13px] font-semibold leading-tight text-bloom-cream truncate">
                                                {featuredProduct ? featuredProduct.name : "Sin configurar →"}
                                            </span>
                                            {featuredProduct && (
                                                <span className="text-xs text-bloom-gold font-semibold mt-0.5">
                                                    {appSettings?.plato_dia_price && Number(appSettings.plato_dia_price) > 0
                                                        ? `$${Number(appSettings.plato_dia_price).toLocaleString('es-AR')} · c/bebida`
                                                        : `$${Number(featuredProduct.price).toLocaleString('es-AR')}`}
                                                </span>
                                            )}
                                        </div>
                                    </button>

                                    {/* Ofertas del Día — pill crema con borde dorado */}
                                    <button
                                        onClick={() => {
                                            setIsShowingDailyOffers(true);
                                            setActiveCategory(null);
                                            setProductSearch("");
                                        }}
                                        className="flex-1 flex items-center px-4 py-3 rounded-xl bg-bloom-cream border border-bloom-gold/30 text-left hover:bg-bloom-100 hover:border-bloom-gold/60 active:scale-[0.98] transition-all min-h-[60px]"
                                    >
                                        <div className="flex flex-col min-w-0">
                                            <span className="text-xs font-semibold text-bloom-gold-dark mb-0.5">Acceso rápido</span>
                                            <span className="text-[13px] font-semibold text-english-700 leading-tight">Ofertas del Día</span>
                                        </div>
                                    </button>

                                    {/* Platos Diarios — pill crema con borde dorado */}
                                    <button
                                        onClick={() => {
                                            const cat = categories.find(c => c.name.toLowerCase().includes('plato') && !c.name.toLowerCase().includes('día'));
                                            if (cat) setActiveCategory(cat.id);
                                        }}
                                        className="flex-1 flex items-center px-4 py-3 rounded-xl bg-bloom-cream border border-bloom-gold/30 text-left hover:bg-bloom-100 hover:border-bloom-gold/60 active:scale-[0.98] transition-all min-h-[60px]"
                                    >
                                        <div className="flex flex-col min-w-0">
                                            <span className="text-xs font-semibold text-bloom-gold-dark mb-0.5">Menú</span>
                                            <span className="text-[13px] font-semibold text-english-700 leading-tight">Platos Diarios</span>
                                        </div>
                                    </button>

                                </div>

                                {/* Grilla de Categorías — paleta Bloom */}
                                <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 gap-2.5">
                                {(() => {
                                    const priorityOrder = (name: string): number => {
                                        const n = name.toLowerCase().trim();
                                        if (n.includes('plato')) return 0;
                                        if (n.includes('promoci') || n.includes('oferta')) return 1;
                                        if (n.includes('desayuno') || n.includes('merienda')) return 2;
                                        return 99;
                                    };
                                    const getCategoryIcon = (name: string) => {
                                        const n = name.toLowerCase();
                                        const props = { size: 20, stroke: 1.5 };
                                        if (n.includes('ensala') || n.includes('vegeta'))                                                                              return <IconSalad {...props} />;
                                        if (n.includes('carne') || n.includes('mila') || n.includes('bife') || n.includes('lomo') || n.includes('parri') || n.includes('poll')) return <IconMeat {...props} />;
                                        if (n.includes('pizza') || n.includes('muzza') || n.includes('fuga'))                                                          return <IconPizza {...props} />;
                                        if (n.includes('hamb') || n.includes('burg'))                                                                                  return <IconBurger {...props} />;
                                        if (n.includes('desayuno') || n.includes('merienda') || n.includes('caf') || n.includes('latte') || n.includes('capu'))        return <IconCoffee {...props} />;
                                        if (n.includes('infus') || n.includes('te '))                                                                                  return <IconCup {...props} />;
                                        if (n.includes('helad') || n.includes('postr'))                                                                                return <IconIceCream {...props} />;
                                        if (n.includes('torta') || n.includes('dulc') || n.includes('cake'))                                                           return <IconCake {...props} />;
                                        if (n.includes('soda') || n.includes('agua') || n.includes('gaseosa') || n.includes('bebida'))                                 return <IconBottle {...props} />;
                                        if (n.includes('cerve') || n.includes('pinta') || n.includes('alco'))                                                          return <IconBeer {...props} />;
                                        if (n.includes('vino') || n.includes('copa'))                                                                                  return <IconGlass {...props} />;
                                        if (n.includes('pan') || n.includes('factu') || n.includes('medialun') || n.includes('sandwich'))                              return <IconBread {...props} />;
                                        if (n.includes('pasta') || n.includes('fideo') || n.includes('sopa'))                                                          return <IconSoup {...props} />;
                                        if (n.includes('empa'))                                                                                                        return <IconCookie {...props} />;
                                        if (n.includes('queso') || n.includes('tabla'))                                                                                return <IconCheese {...props} />;
                                        if (n.includes('pescado') || n.includes('maris'))                                                                              return <IconFish {...props} />;
                                        if (n.includes('verdura') || n.includes('vegano'))                                                                             return <IconCarrot {...props} />;
                                        if (n.includes('promo') || n.includes('oferta'))                                                                               return <IconStar {...props} />;
                                        return <IconToolsKitchen2 {...props} />;
                                    };
                                    return categories.filter(c =>
                                        !c.name.toLowerCase().includes('plato') &&
                                        !c.name.toLowerCase().includes('menú')
                                    ).sort((a: any, b: any) => {
                                        const prioA = priorityOrder(a.name);
                                        const prioB = priorityOrder(b.name);
                                        if (prioA !== prioB) return prioA - prioB;
                                        return (a.sort_order || 0) - (b.sort_order || 0);
                                    }).map((cat: any) => (
                                        <button
                                            key={cat.id}
                                            onClick={() => setActiveCategory(cat.id)}
                                            className="group relative h-20 bg-bloom-cream border border-bloom-gold/20 rounded-xl p-2.5 flex flex-col items-center justify-center gap-1.5 hover:bg-english-600 hover:border-english-600 active:scale-95 transition-all"
                                        >
                                            <div className="text-english-600 group-hover:text-bloom-cream transition-colors">
                                                {getCategoryIcon(cat.name)}
                                            </div>
                                            <span className="text-xs font-semibold tracking-tight text-english-700 group-hover:text-bloom-cream text-center leading-tight line-clamp-2 transition-colors">
                                                {cat.name}
                                            </span>
                                        </button>
                                    ));
                                })()}
                                </div>
                            </div>
                        ) : (
                            /* Productos: grilla Bloom */
                            <div className="grid gap-3 w-full pb-20 [grid-template-columns:repeat(auto-fit,minmax(160px,1fr))]">
                                {displayProducts.map((item: any) => {
                                    const getSmartIcon = (name: string, cat: string) => {
                                        const n = (name + " " + cat).toLowerCase();
                                        const props = { size: 22, stroke: 1.5 };
                                        if (n.includes('rucula') || n.includes('ensala') || n.includes('vegeta')) return <IconSalad {...props} />;
                                        if (n.includes('mila') || n.includes('carne') || n.includes('bife') || n.includes('lomo') || n.includes('parri') || n.includes('beef')) return <IconMeat {...props} />;
                                        if (n.includes('poll') || n.includes('supre') || n.includes('alitas')) return <IconMeat {...props} />;
                                        if (n.includes('piz') || n.includes('muzza') || n.includes('fuga')) return <IconPizza {...props} />;
                                        if (n.includes('ham') || n.includes('burg')) return <IconBurger {...props} />;
                                        if (n.includes('caf') || n.includes('latte') || n.includes('capu')) return <IconCoffee {...props} />;
                                        if (n.includes('te ') || n.includes('infus')) return <IconCup {...props} />;
                                        if (n.includes('helad') || n.includes('postr')) return <IconIceCream {...props} />;
                                        if (n.includes('torta') || n.includes('dulc') || n.includes('cake')) return <IconCake {...props} />;
                                        if (n.includes('soda') || n.includes('agua') || n.includes('coca')) return <IconBottle {...props} />;
                                        if (n.includes('jug') || n.includes('batid')) return <IconGlassFull {...props} />;
                                        if (n.includes('cerve') || n.includes('pinta')) return <IconBeer {...props} />;
                                        if (n.includes('vino')) return <IconGlass {...props} />;
                                        if (n.includes('papa') || n.includes('frit')) return <IconToolsKitchen2 {...props} />;
                                        if (n.includes('factu') || n.includes('media') || n.includes('pan')) return <IconBread {...props} />;
                                        if (n.includes('pasta') || n.includes('fideo')) return <IconSoup {...props} />;
                                        if (n.includes('empa')) return <IconCookie {...props} />;
                                        return <IconToolsKitchen2 {...props} />;
                                    };

                                    const catName = categoryMap[item.category_id] || "";
                                    const IconComponent = getSmartIcon(item.name, catName);

                                    return (
                                        <button
                                            key={item.id}
                                            onClick={() => handleSelectProduct(item)}
                                            className="group relative bg-bloom-cream border border-bloom-gold/20 rounded-2xl p-4 hover:shadow-md hover:border-english-600 hover:-translate-y-0.5 transition-all flex flex-col items-center justify-center gap-3 overflow-hidden min-h-[130px]"
                                        >
                                            <div className="w-11 h-11 bg-background-primary-default rounded-xl flex items-center justify-center text-english-600 group-hover:bg-english-700 group-hover:text-bloom-cream transition-all shadow-sm">
                                                {IconComponent}
                                            </div>

                                            <div className="text-center">
                                                <p className="text-xs font-semibold text-bloom-gold-dark tracking-[0.12em] mb-1">{catName}</p>
                                                <p className="text-[12px] font-semibold text-english-900 leading-tight tracking-tight mb-2 line-clamp-2 group-hover:text-english-700">
                                                    {item.name}
                                                </p>
                                                <span className="inline-block px-3 py-1 bg-background-primary-default border border-bloom-gold/30 text-english-700 group-hover:bg-english-700 group-hover:text-bloom-cream group-hover:border-english-700 rounded-lg text-xs font-semibold tracking-tight transition-all">
                                                    ${Number(item.price || 0).toLocaleString('es-AR')}
                                                </span>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>

                {/* ── DERECHA: Datos Cliente + Carrito ── */}
                <div className="w-72 xl:w-96 min-h-0 flex flex-col bg-background-primary-default border-l border-bloom-gold/20 shrink-0">

                    {/* Banner de Entrega / Contacto si corresponde */}
                    {(customerAddress || customerPhone) && (
                        <div className="mx-4 mt-3 p-3 bg-red-50 border border-red-200/70 rounded-2xl text-xs flex flex-col gap-1 shadow-sm shrink-0">
                            {customerAddress && (
                                <div className="font-semibold text-red-950 flex items-start gap-1.5 leading-snug">
                                    <span className="shrink-0 text-sm">📍</span>
                                    <span>{customerAddress}</span>
                                </div>
                            )}
                            {customerPhone && (
                                <div className="text-xs font-semibold text-red-800 flex items-center gap-1.5">
                                    <span className="shrink-0">📞</span>
                                    <span>{customerPhone}</span>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Lista de Productos en el Carrito */}
                    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-2 scroll-smooth">
                        {cart.length === 0 ? (
                            <div className="h-full flex flex-col items-center justify-center opacity-20 py-10">
                                <IconToolsKitchen2 size={40} className="mb-2" />
                                <p className="text-xs font-semibold ">Carrito Vacío</p>
                            </div>
                        ) : (
                            <div className="flex flex-col gap-2">
                                {cart.map((item, index) => (
                                    <div key={index} className="group relative bg-background-primary-default border border-border-table p-3 rounded-2xl grid grid-cols-[auto_minmax(0,1fr)] gap-3 items-center hover:border-accent-600 transition-all">
                                        <div className="w-10 h-10 rounded-xl bg-background-secondary-default flex items-center justify-center text-text-secondary group-hover:bg-accent-600 group-hover:text-white transition-all shrink-0">
                                            <IconToolsKitchen2 size={18} />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <p className="text-xs font-semibold text-text-primary break-words tracking-tight">{item.name}</p>
                                            <p className="text-xs font-semibold text-text-secondary mt-0.5">
                                                ${Number(item.price).toLocaleString('es-AR')} x {item.quantity}
                                            </p>
                                            {item.notes && <p className="text-xs text-text-primary font-semibold mt-1 leading-tight">{item.notes}</p>}
                                        </div>
                                        <div className="col-span-2 flex items-center justify-end gap-1.5">
                                            <div className="flex items-center bg-background-secondary-default rounded-xl p-1 px-1.5 gap-2">
                                                <button
                                                    onClick={() => updateQuantity(index, -1)}
                                                    className="w-6 h-6 flex items-center justify-center bg-background-primary-default rounded shadow-sm text-text-secondary hover:text-red-500 active:scale-95 disabled:opacity-50"
                                                >
                                                    <span className="font-semibold text-sm leading-none">-</span>
                                                </button>
                                                <span className="text-xs font-semibold text-text-secondary w-4 text-center">{item.quantity}</span>
                                                <button
                                                    onClick={() => updateQuantity(index, 1)}
                                                    className="w-6 h-6 flex items-center justify-center bg-background-primary-default rounded shadow-sm text-text-secondary hover:text-emerald-500 active:scale-95"
                                                >
                                                    <span className="font-semibold text-sm leading-none">+</span>
                                                </button>
                                            </div>
                                            <span className="text-xs font-semibold text-text-primary tracking-tight w-16 text-right">
                                                ${(Number(item.price || 0) * Number(item.quantity || 1)).toLocaleString('es-AR')}
                                            </span>
                                            <button
                                                onClick={() => removeFromCart(index)}
                                                className="w-8 h-8 flex items-center justify-center rounded-xl text-text-tertiary hover:bg-red-50 hover:text-red-500 active:scale-90 transition-all"
                                                title="Quitar"
                                            >
                                                <IconTrash size={16} />
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Footer del carrito — paleta Bloom */}
                    <details open className="max-h-[45%] overflow-y-auto bg-bloom-cream border-t border-bloom-gold/30 shrink-0">
<summary className="sticky top-0 z-10 cursor-pointer bg-bloom-cream px-4 py-3 font-semibold text-english-900">Total ${finalTotal.toLocaleString('es-AR')} · Notas y cobro</summary>
<div className="flex flex-col gap-2 p-4 pt-1">
                        <div className="relative">
                            <InputBase
                                type="text"
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                placeholder="Notas de cocina..."
                                size="large" fieldClassName="w-full"
                            />
                        </div>

                        {cafeGratis.ahorro > 0 && (
                            <div className="flex items-center justify-between px-2" data-cafe-gratis>
                                <span className="text-xs font-semibold text-emerald-700">☕ Café gratis{cafeGratis.gratis > 1 ? ` ×${cafeGratis.gratis}` : ''}</span>
                                <span className="text-lg font-semibold text-emerald-700">−${cafeGratis.ahorro.toLocaleString('es-AR')}</span>
                            </div>
                        )}
                        <div className="flex items-center justify-between px-2">
                            <span className="text-xs font-semibold text-bloom-600 ">Subtotal</span>
                            <span className="text-2xl font-semibold text-english-900 tracking-tight">${total.toLocaleString('es-AR')}</span>
                        </div>

                        {/* Descuento en pesos */}
                        <div className="flex items-center gap-4 px-2">
                            <span className="text-xs font-semibold text-bloom-600 shrink-0">Descuento $</span>
                            <InputBase
                                type="text"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                value={discountAmountInput}
                                onChange={(e) => {
                                    const rawValue = e.target.value.replace(/\D/g, "");
                                    if (rawValue === "") {
                                        setDiscountAmountInput("");
                                        setDiscount(0);
                                        return;
                                    }
                                    const pesos = Math.min(total, Math.max(0, Number(rawValue)));
                                    setDiscountAmountInput(String(pesos));
                                    const pct = total > 0 ? (pesos / total) * 100 : 0;
                                    setDiscount(Math.round(pct * 100) / 100);
                                }}
                                placeholder="0"
                                size="large" fieldClassName="w-full" className="text-right"
                            />
                        </div>

                        <div className="flex items-center justify-between px-2 pt-1 border-t border-bloom-gold/20">
                            <span className={`text-xs font-semibold ${discount > 0 ? 'text-emerald-500' : 'text-bloom-600'}`}>
                                {discount > 0 ? 'Total con descuento' : 'Total Final'}
                            </span>
                            <span className={`text-4xl font-semibold tracking-tight ${discount > 0 ? 'text-emerald-600' : 'text-english-900'}`}>
                                ${finalTotal.toLocaleString('es-AR')}
                            </span>
                        </div>

                        {/* Delivery Person Selector */}
                        {(orderType === 'DELIVERY' || orderType === 'TAKEAWAY') && (
                            <div className="mt-2">
                                <label className="block text-xs font-semibold text-bloom-600 mb-1.5 ml-1">Repartidor (opcional)</label>
                                <NativeSelect
                                    value={selectedDeliveryPerson}
                                    onChange={(e) => setSelectedDeliveryPerson(e.target.value)}
                                    className="w-full"
                                >
                                    <option value="">-- Sin asignar --</option>
                                    {deliveryPersons.map((p: any) => (
                                        <option key={p.id} value={p.id}>{p.name}</option>
                                    ))}
                                </NativeSelect>
                            </div>
                        )}

                        <button
                            onClick={() => webOrderIsPaid ? finishOrder() : setShowPaymentModal(true)}
                            disabled={(finalTotal === 0 && cafeGratis.gratis === 0) || isFinishing}
                            className={`w-full h-16 rounded-2xl font-semibold text-lg transition-all disabled:cursor-not-allowed ${
                                (finalTotal === 0 && cafeGratis.gratis === 0) || isFinishing
                                    ? 'bg-bloom-cream border border-bloom-gold/20 text-text-secondary shadow-none'
                                    : webOrderIsPaid
                                        ? 'bg-emerald-600 text-white hover:bg-emerald-700 active:scale-95 shadow-xl shadow-emerald-200'
                                        : 'bg-english-700 text-bloom-cream hover:bg-english-600 active:scale-95 shadow-xl shadow-english-900/20'
                            }`}
                        >
                            {webOrderIsPaid
                                ? `Finalizar Pago`
                                : `Ir a Cobrar`
                            }
                        </button>

                        <div className="grid grid-cols-2 gap-3">
                            <button
                                onClick={() => sendToKitchen()}
                                disabled={cart.length === 0 || isFinishing}
                                className="h-14 bg-bloom-cream border border-bloom-gold/30 text-english-700 rounded-2xl font-semibold text-xs hover:bg-bloom-100 disabled:opacity-50 disabled:cursor-not-allowed transition-all active:scale-95"
                            >
                                Enviar pedido
                            </button>
                            <button
                                onClick={async () => {
                                    setIsKitchenReceipt(true); // Es comanda mozo
                                    await sendToKitchen(true, true); // Enviamos a cocina sin cerrar todavía (esperamos al modal)
                                    setShowReceiptModal(true); // Abrimos el ticket para imprimir
                                }}
                                disabled={cart.length === 0 || isFinishing}
                                className="h-14 bg-bloom-cream border border-bloom-gold/30 text-english-700 rounded-2xl font-semibold text-xs hover:bg-bloom-100 disabled:opacity-50 disabled:cursor-not-allowed transition-all active:scale-95 flex items-center justify-center gap-2"
                            >
                                <IconPrinter size={16} /> Comanda Mozo
                            </button>
                        </div>
                </div></details>
            </div>


            {modalsJsx}
        </div>
    </div>
);
}
