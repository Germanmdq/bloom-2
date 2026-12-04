"use client";

import { Button } from "@/components/base/buttons/button";
import { NativeSelect } from "@/components/base/select/native-select";
import { InputBase } from "@/components/base/input/input";
import { ajustarCarrito, categoriaEnModalidad, categoriasDe, MODALIDAD_LABEL, nombrePublico, precioDe, productosDe, type Entrega, type Modalidad } from "@/lib/menu/modalidad";
import { PedidoActivoBanner } from "@/components/PedidoActivoBanner";
import { esMesaDelSalon, SECTORES } from "@/lib/mesas";
import { PEDIDO_ENVIADO, recordarPedido } from "@/lib/orders/mi-pedido";
import { arsFormatter } from "@/lib/format";
import AutoplayVideo from "@/components/Menu/AutoplayVideo";
import { normalizePhoneOrKeep } from "@/lib/phone";
import React, { useState, useEffect, useMemo, Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { 
  Search, 
  X, 
  Plus, 
  Minus, 
  ShoppingBag, 
  Home, 
  Coffee, 
  User, 
  ArrowLeft, 
  Send,
  Trash2,
  CheckCircle2,
  Phone,
  ChevronRight,
  BellRing,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { saveOfflineOrder } from "@/lib/offline/order-queue";
import { aplicarCafeGratis, type EstadoFidelidad } from "@/lib/fidelidad";
import { preparedProductImage } from "@/lib/menu/catalog";
import { SalonIcon, TakeAwayIcon } from "@/components/Menu/AnimatedIcons";
import "./menu-pwa.css";

// Formato de moneda argentina
const formatCurrency = (val: number) =>
  arsFormatter.format(val);

const PAYMENTS_SIMULATION = process.env.NEXT_PUBLIC_PAYMENTS_SIMULATION === "true";

// Cambiar esta versión cuando cambia la estructura del catálogo. Así no se
// hidratan categorías/productos de una versión anterior desde localStorage.
const MENU_CACHE_VERSION = "v3-modalidades";
const menuCacheKey = (name: string) => `bloom_${MENU_CACHE_VERSION}_${name}`;
const MODALIDAD_KEY = "bloom_modalidad";
const REPEAT_ORDER_KEY = "bloom_repeat_order";

interface CartItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
  image_url?: string;
}

function MenuContent() {
  const supabase = createClient();
  const searchParams = useSearchParams();

  // Parámetros de mesa si el cliente escaneó el QR del salón
  const tableParam = searchParams.get("table");
  // Un QR viejo o inventado no fija la mesa: se elige entre las mesas reales.
  const tableId = tableParam && esMesaDelSalon(tableParam) ? Number(tableParam) : null;
  const zona = searchParams.get("zona");
  const num = searchParams.get("num");
  const sector = searchParams.get("sector");
  const tableLabel = tableId
    ? zona === "barra"
      ? `Barra ${num ?? tableId}`
      : sector
      ? `Mesa ${num ?? tableId} · ${sector}`
      : `Mesa ${num ?? tableId}`
    : null;

  // Montaje en cliente (evita hydration mismatch)
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  // Pestaña activa: 'inicio' | 'menu'
  const [activeTab, setActiveTab] = useState<"inicio" | "menu">("inicio");

  // Estados de datos
  const [categories, setCategories] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [whatsappNumber, setWhatsappNumber] = useState("5492231234567");
  const [latestNotification, setLatestNotification] = useState<any | null>(null);

  // Filtros y búsqueda
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  // La modalidad elegida al inicio manda en la carta, el carrito y el pedido. El QR de la mesa la fija en "local".
  const [modalidad, setModalidad] = useState<Modalidad | null>(tableId ? "local" : null);
  const [cambio, setCambio] = useState<{ a: Modalidad; queda: CartItem[]; sale: CartItem[]; abrir: boolean } | null>(null);
  const [ajustes, setAjustes] = useState<{ plato_del_dia_id?: string | null; plato_dia_price?: unknown } | null>(null);
  const [cargaFallida, setCargaFallida] = useState(false);
  const [intento, setIntento] = useState(0);

  // Producto seleccionado para el modal de detalle
  const [selectedProduct, setSelectedProduct] = useState<any | null>(null);
  const [modalQuantity, setModalQuantity] = useState(1);

  // Carrito
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [orderNotes, setOrderNotes] = useState("");
  const [repeatOrderLoaded, setRepeatOrderLoaded] = useState(false);

  // Para llevar es solo delivery (con dirección). En el local: siempre mesa.
  const orderModality: Entrega = modalidad === "local" ? "mesa" : "delivery";
  // Medios: pago online, efectivo y cuenta corriente (esta, solo con sesión y para delivery).
  const [pagoElegido, setPaymentMethod] = useState<"cash" | "mercadopago" | "cc">("cash");
  // Pago online: solo para llevar y solo si está configurado en el servidor.
  const [pagoDisponible, setPagoDisponible] = useState(false);
  const pagoOnline = pagoDisponible && modalidad === "llevar";
  const ccDisponible = modalidad === "llevar";
  const paymentMethod = (pagoElegido === "mercadopago" && !pagoOnline) || (pagoElegido === "cc" && !ccDisponible) ? "cash" : pagoElegido;
  useEffect(() => {
    fetch("/api/pagos/online").then((r) => r.json()).then((d) => setPagoDisponible(Boolean(d.disponible))).catch(() => {});
  }, []);
  const [selectedTableNum, setSelectedTableNum] = useState<string>(
    tableId ? String(tableId) : ""
  );
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  // Cliente con sesión: sus datos salen de la cuenta y el formulario solo se muestra a invitados.
  const [account, setAccount] = useState<{ name: string; phone: string; phoneFormatted: string; address: string } | null>(null);
  // Café gratis del cliente con sesión (el servidor lo vuelve a calcular al crear el pedido).
  const [fidelidad, setFidelidad] = useState<EstadoFidelidad | null>(null);
  const [editingAddress, setEditingAddress] = useState(false);

  // Tras enviar un pedido el carrito limpia los campos: con sesión se vuelven a cargar desde la cuenta.
  useEffect(() => {
    if (!account) return;
    if (!customerName) setCustomerName(account.name);
    if (!customerPhone) setCustomerPhone(account.phone);
    if (!deliveryAddress && !editingAddress) setDeliveryAddress(account.address);
  }, [account, customerName, customerPhone, deliveryAddress, editingAddress]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const savedAddr = typeof window !== "undefined" ? localStorage.getItem("bloom_delivery_address") : null;
        if (savedAddr) setDeliveryAddress((v) => v || savedAddr);
        const res = await fetch("/api/cuenta", { cache: "no-store" });
        if (!res.ok) return;
        const json = await res.json();
        const p = json?.profile;
        if (cancelled || !p) return;
        setAccount({ name: p.fullName ?? "", phone: p.phone ?? "", phoneFormatted: p.phoneFormatted ?? p.phone ?? "", address: p.address ?? "" });
        if (json?.loyalty && typeof json.loyalty.disponibles === "number") setFidelidad(json.loyalty);
        setCustomerName((v) => v || p.fullName || "");
        setCustomerPhone((v) => v || p.phone || "");
        setDeliveryAddress((v) => v || p.address || "");
      } catch {
        // Sin sesión o sin red: se sigue como invitado.
      }
    })();
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    if (tableId) {
      setModalidad("local");
      setSelectedTableNum(String(tableId));
      return;
    }
    try {
      const m = sessionStorage.getItem(MODALIDAD_KEY);
      if (m === "local" || m === "llevar") setModalidad((actual) => actual ?? m);
    } catch {}
  }, [tableId]);

  // Plato del Día (configurable desde el dashboard)
  const [platoDia, setPlatoDia] = useState<any | null>(null);

  // Carga de datos con soporte Offline-First (localStorage + Supabase)
  useEffect(() => {
    // 1. Hidratación instantánea desde caché local (0ms, funciona sin conexión)
    try {
      const cachedCats = localStorage.getItem(menuCacheKey("categories"));
      const cachedProds = localStorage.getItem(menuCacheKey("products"));
      const cachedPlato = localStorage.getItem(menuCacheKey("plato_dia"));
      if (cachedCats) setCategories(JSON.parse(cachedCats));
      if (cachedProds) setProducts(withPhotos(JSON.parse(cachedProds)));
      if (cachedPlato) setPlatoDia(JSON.parse(cachedPlato));
      setAjustes(JSON.parse(localStorage.getItem(menuCacheKey("ajustes")) ?? "null"));
    } catch (e) {
      console.warn("[Menu] Error leyendo caché local:", e);
    }

    // 2. Carga en red para mantener datos al día
    async function loadData() {
      try {
        const [{ data: cats, error: e1 }, { data: prodsRaw, error: e2 }, { data: settings, error: e3 }] = await Promise.all([
          supabase.from("categories").select("id, name, sort_order").order("sort_order", { ascending: true }),
          supabase.from("products").select("id, name, description, price, image_url, category_id, active").eq("active", true),
          supabase.from("app_settings").select("whatsapp, plato_del_dia_id, plato_dia_price").eq("id", 1).maybeSingle(),
        ]);

        if (e1 || e2 || e3) throw e1 ?? e2 ?? e3;
        setCargaFallida(false);
        setAjustes(settings);
        try { localStorage.setItem(menuCacheKey("ajustes"), JSON.stringify(settings)); } catch {}
        let prods = prodsRaw;
        if (cats && cats.length > 0) {
          setCategories(cats);
          try { localStorage.setItem(menuCacheKey("categories"), JSON.stringify(cats)); } catch {}
        }
        if (prods && prods.length > 0) {
          prods = withPhotos(prods);
          setProducts(prods);
          try { localStorage.setItem(menuCacheKey("products"), JSON.stringify(prods)); } catch {}

          // Buscar el Plato del Día configurado en el dashboard
          if (settings?.plato_del_dia_id) {
            const found = prods.find((p: any) => p.id === settings.plato_del_dia_id);
            if (found) {
              const fullPlato = {
                ...found,
                price: settings.plato_dia_price || found.price,
              };
              setPlatoDia(fullPlato);
              try { localStorage.setItem(menuCacheKey("plato_dia"), JSON.stringify(fullPlato)); } catch {}
            }
          }
        }
        if (settings?.whatsapp) {
          setWhatsappNumber(settings.whatsapp);
        }
      } catch (err) {
        console.warn("[Menu] Modo sin conexión / usando catálogo guardado:", err);
        setCargaFallida(true);
      }
    }
    loadData();
  }, [supabase, intento]);

  // Último pedido del cliente con sesión: en el inicio reemplaza al video ("Repetir último pedido").
  const [ultimo, setUltimo] = useState<{ salon: boolean; items: Array<{ id: string | null; name: string; quantity: number }> } | null>(null);
  useEffect(() => {
    fetch("/api/ultimo-pedido", { cache: "no-store" }).then((r) => r.json()).then((d) => setUltimo(d?.pedido ?? null)).catch(() => {});
  }, []);
  const repetir = useMemo(() => {
    if (!ultimo || products.length === 0 || categories.length === 0) return null;
    const m: Modalidad = tableId ? "local" : ultimo.salon ? "local" : "llevar";
    const ofrecidos = productosDe(m, categories, products);
    const items = ultimo.items.map((item) => {
      const product = ofrecidos.find((p: any) => (item.id && p.id === item.id) || p.name === item.name);
      return product && Number(product.price) > 0
        ? { id: product.id, name: product.name, price: precioDe(product, ajustes), quantity: item.quantity, image_url: product.image_url }
        : null;
    }).filter(Boolean) as CartItem[];
    if (items.length === 0) return null;
    return { m, items, faltan: ultimo.items.length - items.length, total: items.reduce((a, i) => a + i.price * i.quantity, 0) };
  }, [ultimo, products, categories, ajustes, tableId]);
  const repetirPedido = () => {
    if (!repetir) return;
    setCart(repetir.items);
    aplicarModalidad(repetir.m, true);
    setIsCartOpen(true);
    toast.success("Cargamos tu último pedido", {
      description: repetir.faltan > 0 ? "Algunos productos ya no están disponibles. Revisalo antes de confirmar." : "Revisalo antes de confirmar.",
    });
  };

  // Viene desde "Mi cuenta": rearmar el carrito con el precio vigente del catálogo.
  useEffect(() => {
    if (repeatOrderLoaded || searchParams.get("repeat") !== "1" || products.length === 0 || categories.length === 0) return;
    setRepeatOrderLoaded(true);
    try {
      const raw = sessionStorage.getItem(REPEAT_ORDER_KEY);
      const previous = raw ? JSON.parse(raw) as Array<{ id?: string; name: string; quantity: number }> : [];
      const anteriores = previous.map((item) => products.find((p: any) => p.id === item.id || p.name === item.name)).filter(Boolean);
      const m: Modalidad = modalidad ?? (productosDe("local", categories, anteriores).length > productosDe("llevar", categories, anteriores).length ? "local" : "llevar");
      const ofrecidos = productosDe(m, categories, products);
      const restored = previous.map((item) => {
        const product = ofrecidos.find((p: any) => p.id === item.id || p.name === item.name);
        return product ? { id: product.id, name: product.name, price: precioDe(product, ajustes), quantity: item.quantity, image_url: product.image_url } : null;
      }).filter(Boolean) as CartItem[];
      sessionStorage.removeItem(REPEAT_ORDER_KEY);
      if (restored.length) {
        setCart(restored);
        aplicarModalidad(m, true);
        setIsCartOpen(true);
        toast.success("Rearmamos tu último pedido", { description: "Podés revisarlo antes de confirmar." });
      } else {
        toast.error("No encontramos productos disponibles para repetir.");
      }
    } catch {
      sessionStorage.removeItem(REPEAT_ORDER_KEY);
      toast.error("No se pudo recuperar el pedido anterior.");
    }
  }, [products, repeatOrderLoaded, searchParams, categories, ajustes, modalidad]);

  // Novedades creadas desde Administración. El aviso nativo sólo se usa si la
  // persona eligió recibirlo desde el botón de la campana.
  useEffect(() => {
    let cancelled = false;
    const loadLatestNotification = async () => {
      const { data } = await supabase
        .from("menu_notifications")
        .select("id, title, body, type, created_at")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!data || cancelled) return;
      setLatestNotification(data);

      if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
        const seenKey = "bloom_last_menu_notification";
        if (localStorage.getItem(seenKey) !== data.id) {
          new Notification(data.title, { body: data.body, icon: "/icon-192.png" });
          localStorage.setItem(seenKey, data.id);
        }
      }
    };

    loadLatestNotification();
    const timer = window.setInterval(loadLatestNotification, 60000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [supabase]);

  const enableNotifications = async () => {
    if (!("Notification" in window)) {
      toast.error("Este navegador no permite avisos.");
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission === "granted") {
      toast.success("Listo, vas a recibir las novedades de Bloom.");
      if (latestNotification) {
        new Notification(latestNotification.title, { body: latestNotification.body, icon: "/icon-192.png" });
        localStorage.setItem("bloom_last_menu_notification", latestNotification.id);
      }
    } else {
      toast.message("Podés activar los avisos cuando quieras desde el navegador.");
    }
  };

  const visibleCategories = useMemo(
    () => (modalidad ? categoriasDe(modalidad, categories, products) : []),
    [modalidad, categories, products],
  );

  const aplicarModalidad = (m: Modalidad, abrir: boolean) => {
    setModalidad(m);
    try { sessionStorage.setItem(MODALIDAD_KEY, m); } catch {}
    setSelectedCategory("all");
    setSearchQuery("");
    if (abrir) {
      setActiveTab("menu");
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  /** Elegir modalidad. Si hay productos en el carrito, primero se avisa qué cambia. */
  const changeCatalogMode = (m: Modalidad, abrir = false) => {
    if (tableId && m === "llevar") {
      toast.message("Escaneaste el QR de una mesa", { description: "Para pedir para llevar, entrá a la web desde el inicio." });
      return;
    }
    if (m !== modalidad && cart.length > 0) {
      setCambio({ a: m, abrir, ...ajustarCarrito(cart, productosDe(m, categories, products), ajustes) });
      return;
    }
    aplicarModalidad(m, abrir);
  };

  const confirmarCambio = () => {
    if (!cambio) return;
    setCart(cambio.queda);
    aplicarModalidad(cambio.a, cambio.abrir);
    setCambio(null);
  };

  // Productos de la modalidad elegida, con su precio, categoría y búsqueda.
  const filteredProducts = useMemo(() => {
    if (!modalidad) return [];
    const q = searchQuery.toLowerCase().trim();
    return productosDe(modalidad, categories, products)
      .filter((p) => Number(p.price) > 0)
      .filter((p) => selectedCategory === "all" || p.category_id === selectedCategory)
      .filter((p) => !q || p.name?.toLowerCase().includes(q) || p.description?.toLowerCase().includes(q))
      .map((p) => ({ ...p, price: precioDe(p, ajustes) }));
  }, [modalidad, categories, products, ajustes, selectedCategory, searchQuery]);

  // El plato del día se muestra siempre; al tocarlo se pasa a la modalidad que lo ofrece.
  const categoriaPlato = categories.find((c: any) => c.id === platoDia?.category_id)?.name;
  const modalidadPlato: Modalidad | null = !platoDia
    ? null
    : modalidad && categoriaEnModalidad(categoriaPlato, modalidad)
      ? modalidad
      : (["local", "llevar"] as const).find((m) => categoriaEnModalidad(categoriaPlato, m) && !(tableId && m === "llevar")) ?? null;

  // Carrito helpers
  const cartTotal = useMemo(
    () => cart.reduce((acc, item) => acc + item.price * item.quantity, 0),
    [cart]
  );
  // Café gratis: solo con sesión y para delivery (en la mesa se descuenta al cobrarla).
  const ahorroCafe = useMemo(
    () => (account && fidelidad && !tableId ? aplicarCafeGratis(cart, fidelidad).ahorro : 0),
    [account, fidelidad, tableId, cart]
  );
  const totalAPagar = cartTotal - ahorroCafe;
  const cartCount = useMemo(
    () => cart.reduce((acc, item) => acc + item.quantity, 0),
    [cart]
  );

  const handleOpenProduct = (p: any) => {
    setSelectedProduct(p);
    setModalQuantity(1);
  };

  const handleAddToCart = () => {
    if (!selectedProduct) return;
    setCart((prev) => {
      const existing = prev.find((item) => item.id === selectedProduct.id);
      if (existing) {
        return prev.map((item) =>
          item.id === selectedProduct.id
            ? { ...item, quantity: item.quantity + modalQuantity }
            : item
        );
      }
      return [
        ...prev,
        {
          id: selectedProduct.id,
          name: selectedProduct.name,
          price: Number(selectedProduct.price) || 0,
          quantity: modalQuantity,
          image_url: selectedProduct.image_url,
        },
      ];
    });

    toast.success(`Agregado al pedido (${modalQuantity})`, {
      description: selectedProduct.name,
    });
    setSelectedProduct(null);
  };

  const updateQuantity = (id: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.id === id) {
            const next = item.quantity + delta;
            return next > 0 ? { ...item, quantity: next } : null;
          }
          return item;
        })
        .filter(Boolean) as CartItem[]
    );
  };

  const handleConfirmOrder = async () => {
    if (cart.length === 0 || isSending) return;
    if (!modalidad) {
      toast.error("Elegí si es para llevar o en el local.");
      return;
    }

    if (orderModality === "delivery") {
      if (!deliveryAddress.trim()) {
        toast.error("Por favor ingresá la dirección de entrega.");
        return;
      }
      if (!customerPhone.trim()) {
        toast.error("Por favor ingresá tu teléfono o WhatsApp de contacto.");
        return;
      }
      if (!customerName.trim()) {
        toast.error("Por favor ingresá tu nombre.");
        return;
      }
    } else if (orderModality === "mesa") {
      if (!selectedTableNum.trim()) {
        toast.error("Por favor ingresá tu número de mesa.");
        return;
      }
      if (!esMesaDelSalon(selectedTableNum)) {
        toast.error("Elegí tu mesa.");
        return;
      }
      if (!customerName.trim()) {
        toast.error("Por favor ingresá tu nombre.");
        return;
      }
    }
    if (paymentMethod === "cc" && !account) {
      toast.error("Para pedir a cuenta corriente, entrá con tu teléfono.", { action: { label: "Entrar", onClick: () => { window.location.href = "/acceso?redirect=/"; } } });
      return;
    }

    setIsSending(true);

    const numericTable = orderModality === "mesa" ? Number(selectedTableNum) : null;
    const computedCustomerName = customerName.trim() || (numericTable ? `Mesa ${numericTable}` : "Cliente Web");

    const orderPayload = {
      client_id: crypto.randomUUID(),
      table_id: numericTable,
      delivery_type: orderModality === "mesa" ? "salon" : "delivery",
      delivery_info: orderModality === "delivery" ? deliveryAddress.trim() : null,
      customer_name: computedCustomerName,
      customer_phone: normalizePhoneOrKeep(customerPhone),
      notes: orderNotes.trim() || null,
      items: cart.map((i) => ({
        id: i.id,
        name: i.name,
        quantity: i.quantity,
        price: i.price,
      })),
      total: cartTotal,
      payment_method: paymentMethod === "mercadopago" ? "MERCADO_PAGO" : paymentMethod === "cc" ? "CUENTA_CORRIENTE" : "CASH",
    };

    if (orderModality === "delivery" && deliveryAddress.trim()) {
      const cleanAddr = deliveryAddress.trim();
      try { localStorage.setItem("bloom_delivery_address", cleanAddr); } catch {}
      if (account && !account.address) {
        setAccount((prev) => (prev ? { ...prev, address: cleanAddr } : prev));
        fetch("/api/cuenta", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ address: cleanAddr }),
        }).catch(() => {});
      }
    }
    if (!account && customerName.trim() && customerPhone.trim()) {
      fetch("/api/auth/phone-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: customerPhone.trim(),
          fullName: customerName.trim(),
          address: deliveryAddress.trim() || undefined,
        }),
      }).catch(() => {});
    }

    // 1. Si no hay conexión a internet, guardar de inmediato en la cola offline
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      if (paymentMethod === "mercadopago") {
        toast.error("Necesitás conexión a internet para pagar con Mercado Pago.");
        setIsSending(false);
        return;
      }
      saveOfflineOrder(orderPayload);
      setOrderSuccess(true);
      setCart([]);
      setCustomerName("");
      setCustomerPhone("");
      setOrderNotes("");
      toast.warning("¡Pedido guardado sin conexión! 📶", {
        description: "Se enviará automáticamente en cuanto recuperes señal.",
        duration: 5000,
      });
      setTimeout(() => {
        setOrderSuccess(false);
        setIsCartOpen(false);
      }, 3500);
      setIsSending(false);
      return;
    }

    // 2. Si hay conexión, intentar enviar al servidor
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(orderPayload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        // El servidor respondió que no: se avisa. Guardarlo "sin conexión" haría creer que se envió.
        toast.error(data.error || "No pudimos enviar tu pedido. Probá de nuevo.");
        return;
      }

      if (paymentMethod === "mercadopago") {
        if (!data.orderId) throw new Error("No se pudo preparar el pago");

        const paymentRes = await fetch("/api/payments/create-preference", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            order_id: data.orderId,
            customer: { name: computedCustomerName, phone: normalizePhoneOrKeep(customerPhone) ?? "" },
          }),
        });
        const paymentData = await paymentRes.json();
        if (!paymentRes.ok || !paymentData.init_point) {
          throw new Error(paymentData.error || "No se pudo iniciar Mercado Pago");
        }

        recordarPedido(data.orderId);
        window.location.assign(paymentData.init_point);
        return;
      }

      recordarPedido(data.orderId);
      setCart([]);
      setOrderNotes("");
      if (!numericTable) {
        window.location.assign(`/mi-pedido?id=${data.orderId}`);
        return;
      }
      window.dispatchEvent(new Event(PEDIDO_ENVIADO));
      setOrderSuccess(true);
      setCustomerName("");
      setCustomerPhone("");
      toast.success(
        orderModality === "mesa"
          ? `¡Pedido enviado para Mesa ${numericTable}! 🎉`
          : "¡Pedido para Delivery registrado! 🛵"
      );
      setTimeout(() => {
        setOrderSuccess(false);
        setIsCartOpen(false);
      }, 3000);
    } catch (err: any) {
      if (paymentMethod === "mercadopago") {
        toast.error(err?.message || "No se pudo iniciar Mercado Pago. Intentá de nuevo.");
        return;
      }
      // Si la llamada falló por pérdida repentina de red, resguardar en cola offline
      saveOfflineOrder(orderPayload);
      setOrderSuccess(true);
      setCart([]);
      setCustomerName("");
      setCustomerPhone("");
      setOrderNotes("");
      toast.warning("Fallo de red: Pedido guardado localmente 📶", {
        description: "Se enviará automáticamente al local en cuanto se restablezca la conexión.",
        duration: 5000,
      });
      setTimeout(() => {
        setOrderSuccess(false);
        setIsCartOpen(false);
      }, 3500);
    } finally {
      setIsSending(false);
    }
  };

  if (!mounted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background-secondary-default" suppressHydrationWarning>
        <div className="w-10 h-10 border-4 border-border-table border-t-accent-600 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="app-shell bloom-ui" suppressHydrationWarning>
      {/* HEADER SUPERIOR */}
      <header className="sticky top-0 z-40 bg-background-primary-default/90 border-b border-border-table/20 px-4 py-3 sm:px-8">
        <div className="max-w-[1180px] mx-auto flex min-w-0 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {activeTab === "menu" && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab("inicio");
                  setSelectedCategory("all");
                  setSearchQuery("");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="w-9 h-9 rounded-xl bg-background-primary-default border border-border-table/30 text-text-primary flex items-center justify-center shadow-sm hover:bg-background-secondary-default transition-colors"
                aria-label="Volver al inicio"
              >
                <ArrowLeft size={19} />
              </button>
            )}
            <Link
              href="/"
              onClick={(e) => {
                e.preventDefault();
                setActiveTab("inicio");
                setSelectedCategory("all");
                setSearchQuery("");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className="flex items-center gap-2.5 cursor-pointer text-left no-underline"
            >
              <div className="w-9 h-9 rounded-xl bg-accent-700 flex items-center justify-center text-white shadow-sm">
                <Coffee size={19} />
              </div>
              <div className="min-w-0">
                <span className="font-semibold text-base tracking-tight text-text-primary block leading-none">
                  BLOOM
                </span>
                <span className="text-xs font-semibold text-text-secondary block leading-tight">
                  Café &amp; POS
                </span>
              </div>
            </Link>
            <nav className="desktop-nav" aria-label="Secciones">
              <button
                type="button"
                onClick={() => {
                  setActiveTab("inicio");
                  setSelectedCategory("all");
                  setSearchQuery("");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className={activeTab === "inicio" ? "active" : ""}
              >
                Inicio
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("menu");
                  setSelectedCategory("all");
                  setSearchQuery("");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className={activeTab === "menu" ? "active" : ""}
              >
                Menú
              </button>
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {tableLabel && (
              <span className="max-w-24 truncate bg-accent-700 text-white text-xs font-semibold px-3 py-1.5 rounded-full shadow-sm sm:max-w-none">
                {tableLabel}
              </span>
            )}
            <Link
              href="/cuenta"
              className="flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl border border-border-button-default bg-background-primary-default text-sm font-medium text-text-primary shadow-xs transition-colors hover:bg-background-primary-hover sm:px-3"
              aria-label="Mi cuenta"
            >
              <User size={19} />
              <span className="hidden sm:inline">Mi cuenta</span>
            </Link>
            <Button
              type="button"
              onClick={enableNotifications}
              variant="secondary" size="large" className="relative size-11 min-h-11 overflow-visible p-0"
              aria-label="Activar avisos de promociones y plato del día"
              title="Recibir novedades"
            >
              <BellRing size={19} />
              {latestNotification && (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#c8852e] border-2 border-white" />
              )}
            </Button>
            <Button
              onClick={() => setIsCartOpen(true)}
              variant="secondary" size="large" type="submit" className="relative size-11 min-h-11 overflow-visible p-0"
              aria-label="Abrir carrito de compras"
            >
              <ShoppingBag size={20} />
              {cartCount > 0 && (
                <span className="absolute -top-1 -right-1 bg-accent-700 text-white text-xs font-semibold w-5 h-5 rounded-full flex items-center justify-center border-2 border-white">
                  {cartCount}
                </span>
              )}
            </Button>
          </div>
        </div>
      </header>
      <PedidoActivoBanner />

      <main className="page-content max-w-[1180px] mx-auto pt-2">
        {/* ============================================
            TAB: INICIO — Tarjetas de categorías + Info del local
        ============================================ */}
        {activeTab === "inicio" && (
          <div className="home-layout">
            <div className="home-col">
            {/* ========== TAKE AWAY / SALÓN ========== */}
            <div className="home-mode-grid px-4 md:px-0 mb-6 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => changeCatalogMode("llevar", true)}
                className="flex flex-col items-center justify-center gap-1.5 py-5 rounded-2xl bg-accent-600 text-white shadow-md active:scale-[0.97] transition-transform"
              >
                <TakeAwayIcon size={44} />
                <span className="text-base font-semibold ">TAKE AWAY</span>
                <span className="text-xs text-white font-semibold">Delivery</span>
              </button>
              <button
                type="button"
                onClick={() => changeCatalogMode("local", true)}
                className="flex flex-col items-center justify-center gap-1.5 py-5 rounded-2xl bg-accent-100 text-text-primary shadow-md active:scale-[0.97] transition-transform"
              >
                <SalonIcon size={44} />
                <span className="text-base font-semibold ">SALÓN</span>
                <span className="text-xs text-text-primary/70 font-semibold">Comer en el local</span>
              </button>
            </div>

            {/* Con sesión y un pedido anterior: "Repetir último pedido". Si no, el video de siempre. */}
            {repetir ? (
            <div className="home-media-section px-4 md:px-0 mb-7">
              <section className="rounded-2xl border border-border-table/40 bg-background-primary-default p-4 shadow-md" aria-labelledby="repetir-titulo">
                <h2 id="repetir-titulo" className="text-lg font-semibold text-text-primary">Repetir último pedido</h2>
                <ul className="mt-3 space-y-1.5">
                  {repetir.items.map((i) => (
                    <li key={i.id} className="flex justify-between gap-3 text-base">
                      <span className="min-w-0 break-words text-text-primary">{i.quantity}× {nombrePublico(i.name)}</span>
                      <span className="shrink-0 text-text-secondary">{formatCurrency(i.price * i.quantity)}</span>
                    </li>
                  ))}
                </ul>
                {repetir.faltan > 0 && <p className="mt-2 text-sm text-text-secondary">{repetir.faltan === 1 ? "Un producto ya no está disponible." : `${repetir.faltan} productos ya no están disponibles.`}</p>}
                <div className="mt-3 flex items-center justify-between border-t border-border-table/40 pt-3">
                  <span className="text-base font-semibold text-text-primary">Total</span>
                  <span className="text-xl font-semibold text-text-primary">{formatCurrency(repetir.total)}</span>
                </div>
                <button
                  type="button"
                  onClick={repetirPedido}
                  className="mt-3 flex min-h-[52px] w-full items-center justify-center rounded-2xl bg-accent-600 text-base font-semibold text-white shadow-md active:scale-[0.98] transition-transform"
                >
                  Repetir pedido
                </button>
              </section>
            </div>
            ) : (
            <div className="home-media-section px-4 md:px-0 mb-7">
              <div className="home-feature-video relative rounded-2xl overflow-hidden bg-accent-700 border border-border-table/25 shadow-md">
                <AutoplayVideo
                  className="w-full h-full object-cover"
                  src="/videos/yogurt-pouring.mp4"
                  poster="/videos/yogurt-poster.jpg"
                  label="Preparación de yogurt Bloom"
                />
              </div>
            </div>
            )}
            </div>

            <div className="home-col">
            {/* ========== PLATO DEL DÍA ========== */}
            {latestNotification && (
              <div className="px-4 md:px-0 mb-4">
                <button
                  type="button"
                  onClick={enableNotifications}
                  className="w-full text-left flex items-center gap-3 rounded-2xl border border-border-table/40 bg-background-secondary-default px-4 py-3 shadow-sm"
                >
                  <BellRing size={20} className="text-[#c8852e] shrink-0" />
                  <span>
                    <span className="block text-xs font-semibold text-text-primary">{latestNotification.title}</span>
                    <span className="block text-xs text-text-secondary mt-0.5">{latestNotification.body}</span>
                  </span>
                </button>
              </div>
            )}
            {platoDia && modalidadPlato && (
              <>
                <div className="px-4 md:px-0 mb-3">
                  <h2 className="text-xl font-semibold text-text-primary tracking-tight">
                    🍽️ Plato del Día
                  </h2>
                  <p className="text-xs text-text-secondary mt-0.5">
                    Nuestra recomendación especial de hoy
                  </p>
                </div>
                <div className="home-dish-section px-4 md:px-0 mb-6">
                  <div
                    onClick={() => {
                      if (modalidad !== modalidadPlato) changeCatalogMode(modalidadPlato);
                      if (modalidad === modalidadPlato || cart.length === 0) handleOpenProduct(platoDia);
                    }}
                    className="home-dish-card glass-card is-pressable w-full overflow-hidden cursor-pointer"
                  >
                    {/* Franja superior destacada para el badge sin superposición */}
                    <div className="bg-accent-600 px-4 py-2.5 flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2 text-white text-xs font-semibold ">
                        <span>⭐</span>
                        <span>Plato del Día</span>
                      </div>
                      <span className="min-w-0 truncate text-right text-xs text-accent-200 font-semibold">
                        Recomendación del chef
                      </span>
                    </div>

                    {/* Imagen del plato */}
                    <div className="home-dish-image w-full h-[190px] sm:h-[230px] overflow-hidden relative bg-background-secondary-default">
                      <img
                        src={
                          platoDia.image_url ||
                          "https://images.unsplash.com/photo-1509042239860-f550ce710b93?q=80&w=800&auto=format&fit=crop"
                        }
                        alt=""
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = "https://images.unsplash.com/photo-1509042239860-f550ce710b93?q=80&w=800&auto=format&fit=crop";
                        }}
                      />
                    </div>

                    {/* Info del plato */}
                    <div className="p-4 pb-5">
                      <h3 className="font-semibold text-lg text-text-primary leading-snug">{platoDia.name}</h3>
                      {platoDia.description && (
                        <p className="text-[13px] text-text-secondary mt-1.5 leading-relaxed line-clamp-2">{platoDia.description}</p>
                      )}
                      <div className="flex items-center justify-between mt-4 pt-3 border-t border-border-table/20">
                        <span className="font-semibold text-xl text-text-primary">
                          {formatCurrency(platoDia.price)}
                        </span>
                        <span className="bg-accent-600 text-white text-xs font-semibold px-4 py-2 rounded-full shadow-sm">
                          Ver detalle →
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}
            </div>
          </div>
        )}

        {/* ============================================
            TAB: MENÚ — Categorías + Búsqueda + Productos
        ============================================ */}
        {activeTab === "menu" && (
          !modalidad ? (
            <section className="pt-4" aria-label="Elegí cómo pedir">
            {/* ========== TAKE AWAY / SALÓN ========== */}
            <div className="home-mode-grid px-4 md:px-0 mb-6 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => changeCatalogMode("llevar", true)}
                className="flex flex-col items-center justify-center gap-1.5 py-5 rounded-2xl bg-accent-600 text-white shadow-md active:scale-[0.97] transition-transform"
              >
                <TakeAwayIcon size={44} />
                <span className="text-base font-semibold ">TAKE AWAY</span>
                <span className="text-xs text-white font-semibold">Delivery</span>
              </button>
              <button
                type="button"
                onClick={() => changeCatalogMode("local", true)}
                className="flex flex-col items-center justify-center gap-1.5 py-5 rounded-2xl bg-accent-100 text-text-primary shadow-md active:scale-[0.97] transition-transform"
              >
                <SalonIcon size={44} />
                <span className="text-base font-semibold ">SALÓN</span>
                <span className="text-xs text-text-primary/70 font-semibold">Comer en el local</span>
              </button>
            </div>
            </section>
          ) : (
          <div className="menu-layout">
            <div className="menu-sticky-controls">
              <div className="flex items-center justify-between gap-3">
                <span className="text-base font-semibold text-text-primary">{tableLabel ?? MODALIDAD_LABEL[modalidad]}</span>
                {!tableId && (
                  <button type="button" onClick={() => changeCatalogMode(modalidad === "local" ? "llevar" : "local")} className="btn btn-glass !min-h-11 !rounded-full !px-4 !py-2 text-sm">
                    Cambiar a {MODALIDAD_LABEL[modalidad === "local" ? "llevar" : "local"].toLowerCase()}
                  </button>
                )}
              </div>
              {/* BUSCADOR */}
              <section className="search-box" aria-label="Buscador de productos">
                <Search size={18} className="text-text-secondary shrink-0" />
                <input
                  type="text"
                  placeholder="Buscar café, tostados, medialunas..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery("")}
                    className="text-text-secondary hover:text-text-primary p-1"
                    aria-label="Limpiar búsqueda"
                  >
                    <X size={16} />
                  </button>
                )}
              </section>

              {/* FILTROS HORIZONTALES DE CATEGORÍAS */}
              <nav className="filter-scroll" aria-label="Categorías de productos">
                <button
                  onClick={() => setSelectedCategory("all")}
                  className={`filter-chip ${selectedCategory === "all" ? "active" : ""}`}
                >
                  Todos
                </button>
                {visibleCategories.map((cat: any) => (
                  <button
                    key={cat.id}
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`filter-chip ${selectedCategory === cat.id ? "active" : ""}`}
                  >
                    {nombrePublico(cat.name)}
                  </button>
                ))}
              </nav>
            </div>

            <div className="menu-main">
            {/* GRILLA DE PRODUCTOS */}
            <section
              className={`products-grid ${/factura|medialuna|pasteler[ií]a|panificados/i.test(`${categories.find((category) => category.id === selectedCategory)?.name || ""} ${searchQuery}`) ? "products-grid-compact" : ""}`}
              aria-label="Catálogo de productos"
            >
              {filteredProducts.map((p) => {
                const catObj = categories.find((c) => c.id === p.category_id);
                const catName = nombrePublico(catObj?.name) || "Bloom";
                const imageUrl =
                  p.image_url ||
                  "https://images.unsplash.com/photo-1509042239860-f550ce710b93?q=80&w=600&auto=format&fit=crop";

                return (
                  <article
                    key={p.id}
                    onClick={() => handleOpenProduct(p)}
                    className="product-card glass-card is-pressable"
                  >
                    <div className="product-image">
                      <Image
                        src={imageUrl}
                        alt={p.name}
                        width={400}
                        height={400}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    </div>
                    <div className="product-info">
                      <small>{catName}</small>
                      <h3>{nombrePublico(p.name)}</h3>
                      {p.description && <p>{p.description}</p>}
                      <span className="product-price">{formatCurrency(p.price)}</span>
                    </div>
                  </article>
                );
              })}
            </section>

            {filteredProducts.length === 0 && (
              products.length === 0 ? (
                <div className="px-4 py-16 text-center text-lg font-semibold text-text-secondary">
                  {cargaFallida ? (
                    <>
                      <p>No pudimos cargar la carta. Revisá tu conexión.</p>
                      <Button onClick={() => { setCargaFallida(false); setIntento((n) => n + 1); }} variant="primary" size="large" type="submit" className="mt-4">Probar de nuevo</Button>
                    </>
                  ) : (
                    <p>Cargando la carta…</p>
                  )}
                </div>
              ) : (
                <div className="px-4 py-16 text-center">
                  <p className="text-lg font-medium text-text-secondary">No encontramos productos que coincidan con tu búsqueda.</p>
                  <Button onClick={() => { setSearchQuery(""); setSelectedCategory("all"); }} variant="secondary" size="large" type="submit" className="mt-4">
                    Ver todos los productos
                  </Button>
                </div>
              )
            )}
            </div>
          </div>
          )
        )}
      </main>

      {/* MODAL: PRODUCTO ABIERTO */}
      <AnimatePresence>
        {selectedProduct && (
          <div className="fixed inset-0 z-[150] flex items-end sm:items-center justify-center p-0 sm:p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedProduct(null)}
              className="fixed inset-0 bg-black/60 "
            />

            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", stiffness: 350, damping: 35 }}
              className="product-sheet relative w-full max-w-lg bg-[#ffffff] rounded-t-2xl sm:rounded-2xl overflow-hidden shadow-dropdown max-h-[90vh] flex flex-col z-[160]"
            >
              <button
                onClick={() => setSelectedProduct(null)}
                className="absolute top-4 left-4 z-20 w-10 h-10 rounded-full bg-black/40 text-white flex items-center justify-center hover:bg-black/60 transition-colors"
                aria-label="Volver al menú"
              >
                <ArrowLeft size={20} />
              </button>

              <div className="overflow-y-auto product-detail">
                <div className="product-detail-image">
                  <Image
                    src={
                      selectedProduct.image_url ||
                      "https://images.unsplash.com/photo-1509042239860-f550ce710b93?q=80&w=800&auto=format&fit=crop"
                    }
                    alt={selectedProduct.name}
                    width={600}
                    height={600}
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="product-detail-content">
                  <small>
                    {nombrePublico(categories.find((c) => c.id === selectedProduct.category_id)?.name) || "Bloom"}
                  </small>
                  <h1>{nombrePublico(selectedProduct.name)}</h1>
                  {selectedProduct.description && (
                    <p>{selectedProduct.description}</p>
                  )}
                  <span className="product-detail-price">
                    {formatCurrency(selectedProduct.price * modalQuantity)}
                  </span>

                </div>
              </div>
              <div className="product-detail-actions">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-text-secondary">Cantidad</span>
                  <div className="flex items-center gap-3 bg-background-secondary-default px-3 py-1.5 rounded-full border border-border-table/30">
                    <button onClick={() => setModalQuantity((q) => Math.max(1, q - 1))} disabled={modalQuantity <= 1} className="p-1 rounded-full text-text-primary disabled:opacity-30" aria-label="Disminuir cantidad"><Minus size={16} /></button>
                    <span className="font-semibold text-sm min-w-[20px] text-center text-text-primary">{modalQuantity}</span>
                    <button onClick={() => setModalQuantity((q) => q + 1)} className="p-1 rounded-full text-text-primary" aria-label="Aumentar cantidad"><Plus size={16} /></button>
                  </div>
                </div>
                <Button onClick={handleAddToCart} variant="primary" size="large" type="submit">
                  <ShoppingBag size={20} />
                  <span>Agregar al pedido · {formatCurrency(selectedProduct.price * modalQuantity)}</span>
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* DRAWER / MODAL DEL CARRITO */}
      <AnimatePresence>
        {isCartOpen && (
          <div className="fixed inset-0 z-[150] flex justify-end sm:justify-center sm:items-center p-0 sm:p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsCartOpen(false)}
              className="fixed inset-0 bg-black/60 "
            />

            <motion.aside
              initial={{ y: 40, opacity: 0, scale: 0.98 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: 40, opacity: 0, scale: 0.98 }}
              transition={{ type: "spring", stiffness: 350, damping: 32 }}
              className="relative w-full max-w-md bg-background-primary-default h-full sm:h-auto sm:max-h-[88vh] rounded-t-2xl sm:rounded-2xl sm:border sm:border-border-table/30 shadow-dropdown flex flex-col z-[160] overflow-hidden"
            >
              <div className="p-5 border-b border-border-table/25 flex items-center justify-between bg-background-primary-default">
                <div className="flex items-center gap-2">
                  <ShoppingBag size={22} className="text-text-primary" />
                  <h2 className="font-semibold text-lg text-text-primary">Tu Pedido</h2>
                  {tableLabel && (
                    <span className="text-xs bg-accent-700 text-white font-semibold px-2.5 py-0.5 rounded-full">
                      {tableLabel}
                    </span>
                  )}
                </div>
                <button
                  onClick={() => setIsCartOpen(false)}
                  className="p-2 rounded-full hover:bg-background-secondary-default text-text-secondary"
                  aria-label="Cerrar pedido"
                >
                  <X size={20} />
                </button>
              </div>

              {orderSuccess ? (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                  <CheckCircle2 size={64} className="text-[#10b981] mb-4 animate-bounce" />
                  <h3 className="font-semibold text-2xl text-text-primary mb-2">¡Pedido Confirmado!</h3>
                  <div className="mb-4 rounded-full bg-accent-700 text-white px-4 py-2 text-xs font-semibold shadow-sm">
                    {orderModality === "mesa"
                      ? `🍽️ Para consumir en el local · Mesa ${selectedTableNum}`
                      : "🛵 Envío a domicilio"}
                  </div>
                  <p className="text-sm text-text-secondary max-w-xs leading-relaxed">
                    {orderModality === 'mesa' 
                      ? `Tu pedido fue recibido con éxito para la Mesa ${selectedTableNum}. En breve te lo alcanzamos a tu mesa.`
                      : orderModality === 'delivery'
                      ? `Tu pedido fue recibido con éxito. ¡Ya lo estamos preparando para el envío!`
                      : `Tu pedido fue recibido con éxito. Te avisaremos cuando esté listo en el mostrador.`}
                  </p>
                </div>
              ) : cart.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                  <div className="w-16 h-16 rounded-full bg-background-secondary-default flex items-center justify-center text-text-secondary mb-4">
                    <ShoppingBag size={28} />
                  </div>
                  <h3 className="font-semibold text-base text-text-primary mb-1">El pedido está vacío</h3>
                  <p className="text-xs text-text-secondary max-w-xs mb-6">
                    Explora nuestra carta y selecciona lo que más te guste para disfrutar.
                  </p>
                  <button
                    onClick={() => setIsCartOpen(false)}
                    className="text-xs font-semibold bg-accent-700 text-white px-5 py-2.5 rounded-full shadow-md hover:bg-accent-700 transition-colors"
                  >
                    Ver Menú
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex-1 overflow-y-auto p-5 space-y-3">
                    {cart.map((item) => (
                      <div
                        key={item.id}
                        className="glass-card !rounded-[16px] p-3.5 flex min-w-0 items-center justify-between gap-2.5"
                      >
                        <div className="flex-1 min-w-0">
                          <h4 className="font-semibold text-base text-text-primary break-words leading-tight">{nombrePublico(item.name)}</h4>
                          <span className="text-xs font-semibold text-text-secondary">
                            {formatCurrency(item.price)} c/u
                          </span>
                        </div>

                        <div className="flex items-center gap-2 bg-background-secondary-default px-2 py-1 rounded-full">
                          <button
                            onClick={() => updateQuantity(item.id, -1)}
                            className="p-1 text-text-primary hover:text-text-primary"
                            aria-label="Restar 1"
                          >
                            {item.quantity === 1 ? <Trash2 size={13} /> : <Minus size={13} />}
                          </button>
                          <span className="font-semibold text-xs min-w-[16px] text-center text-text-primary">
                            {item.quantity}
                          </span>
                          <button
                            onClick={() => updateQuantity(item.id, 1)}
                            className="p-1 text-text-primary hover:text-text-primary"
                            aria-label="Sumar 1"
                          >
                            <Plus size={13} />
                          </button>
                        </div>

                        <span className="shrink-0 font-semibold text-xs text-text-primary sm:text-sm min-w-[58px] text-right">
                          {formatCurrency(item.price * item.quantity)}
                        </span>
                      </div>
                    ))}

                    {/* Selector de modalidad — las tres opciones quedan en una misma fila. */}
                    <div className="mt-4 pt-4 border-t border-border-table/30 space-y-3">
                      {!modalidad ? (
                        <div className="space-y-2">
                          <p className="text-base font-semibold text-text-primary">¿Cómo querés pedir?</p>
                          <div className="grid grid-cols-2 gap-2">
                            <Button type="button" onClick={() => changeCatalogMode("llevar")} variant="primary" size="large">Delivery</Button>
                            <Button type="button" onClick={() => changeCatalogMode("local")} variant="secondary" size="large">Salón</Button>
                          </div>
                        </div>
                      ) : modalidad === "llevar" ? (
                        <div className="space-y-2">
                          <p className="text-base font-semibold text-text-primary">🛵 Delivery: te lo llevamos a tu dirección</p>
                        </div>
                      ) : (
                        <p className="text-base font-semibold text-text-primary">
                          {tableLabel ? `Salón: ${tableLabel}` : "Salón: te lo llevamos a la mesa"}
                        </p>
                      )}

                      {/* Campos según la modalidad */}
                      {account && (
                        <div className="glass-card space-y-2 p-3.5" aria-label="Datos del pedido">
                          {orderModality === "mesa" && !tableId && (
                            <div>
                              <label className="mb-1 block text-xs font-semibold text-text-secondary">N° de mesa *</label>
                              <NativeSelect
                                aria-label="Número de mesa"
                                value={selectedTableNum}
                                onChange={(e) => setSelectedTableNum(e.target.value)}
                                className="w-full"
                              >
                                <option value="">Elegir</option>
                                {SECTORES.map((sector) => (
                                  <optgroup key={sector.nombre} label={sector.nombre}>
                                    {sector.mesas.map((n) => <option key={n} value={n}>Mesa {n}</option>)}
                                  </optgroup>
                                ))}
                              </NativeSelect>
                            </div>
                          )}
                          <p className="text-xs font-semibold text-text-secondary">Tu pedido</p>
                          <p className="text-sm font-semibold leading-snug text-text-primary">
                            Pedido a nombre de {account.name || "tu cuenta"}
                            {account.phoneFormatted ? ` · ${account.phoneFormatted}` : ""}
                            {orderModality === "delivery" && account.address && !editingAddress ? ` · ${deliveryAddress || account.address}` : ""}
                          </p>
                          {orderModality === "delivery" && (!account.address || editingAddress) && (
                            <div>
                              <label className="mb-1 block text-xs font-semibold text-text-secondary">Dirección de entrega *</label>
                              <InputBase
                                type="text"
                                value={deliveryAddress}
                                onChange={(e) => setDeliveryAddress(e.target.value)}
                                placeholder="Calle, número y departamento"
                                size="large" fieldClassName="w-full"
                                autoFocus={editingAddress}
                              />
                            </div>
                          )}
                          {orderModality === "delivery" && account.address && (
                            <button
                              type="button"
                              onClick={() => {
                                if (editingAddress) setDeliveryAddress(account.address);
                                setEditingAddress((v) => !v);
                              }}
                              className="btn btn-glass !min-h-9 !rounded-full !px-3 !py-1.5 text-xs"
                            >
                              {editingAddress ? "Usar mi dirección guardada" : "Cambiar dirección"}
                            </button>
                          )}
                        </div>
                      )}

                      {!account && modalidad === "local" && (
                        <div className="space-y-2 bg-background-secondary-default p-3 rounded-2xl border border-border-table/30">
                          <p className="text-xs font-semibold text-text-secondary ">Datos para la mesa</p>
                          <div className={tableId ? "" : "grid grid-cols-2 gap-2"}>
                            {!tableId && <div>
                              <label className="text-xs font-semibold text-text-secondary block mb-1">
                                N° de Mesa *
                              </label>
                              <NativeSelect
                                aria-label="Número de mesa"
                                value={selectedTableNum}
                                onChange={(e) => setSelectedTableNum(e.target.value)}
                                className="w-full"
                              >
                                <option value="">Elegir</option>
                                {SECTORES.map((sector) => (
                                  <optgroup key={sector.nombre} label={sector.nombre}>
                                    {sector.mesas.map((n) => <option key={n} value={n}>Mesa {n}</option>)}
                                  </optgroup>
                                ))}
                              </NativeSelect>
                            </div>}
                            <div>
                              <label className="text-xs font-semibold text-text-secondary block mb-1">
                                Tu Nombre *
                              </label>
                              <InputBase
                                type="text"
                                value={customerName}
                                onChange={(e) => setCustomerName(e.target.value)}
                                placeholder="Ej: Sofía"
                                size="large" fieldClassName="w-full"
                              />
                            </div>
                          </div>
                        </div>
                      )}

                      {!account && orderModality === "delivery" && (
                        <div className="space-y-2 bg-background-secondary-default p-3 rounded-2xl border border-border-table/30">
                          <p className="text-xs font-semibold text-text-secondary ">Datos para delivery</p>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="text-xs font-semibold text-text-secondary block mb-1">Tu nombre *</label>
                              <InputBase
                                type="text"
                                value={customerName}
                                onChange={(e) => setCustomerName(e.target.value)}
                                placeholder="Ej: Juan"
                                size="large" fieldClassName="w-full"
                              />
                            </div>
                            <div>
                              <label className="text-xs font-semibold text-text-secondary block mb-1 flex items-center gap-1"><Phone size={11} className="text-text-secondary" /> Teléfono *</label>
                              <InputBase
                                type="tel"
                                value={customerPhone}
                                onChange={(e) => setCustomerPhone(e.target.value)}
                                placeholder="223 555-1234"
                                size="large" fieldClassName="w-full"
                              />
                            </div>
                          </div>
                          <div>
                            <label className="text-xs font-semibold text-text-secondary block mb-1">Dirección de entrega *</label>
                            <InputBase
                              type="text"
                              value={deliveryAddress}
                              onChange={(e) => setDeliveryAddress(e.target.value)}
                              placeholder="Calle, número y departamento"
                              size="large" fieldClassName="w-full"
                            />
                          </div>
                        </div>
                      )}

                      {/* Aclaraciones / Notas adicionales */}
                      <div>
                        <InputBase
                          type="text"
                          placeholder="Aclaraciones (ej: sin hielo, edulcorante)"
                          value={orderNotes}
                          onChange={(e) => setOrderNotes(e.target.value)}
                          size="large" fieldClassName="w-full"
                        />
                      </div>
                    </div>
                  </div>

                  {/* FOOTER DEL CARRITO: Solo Subtotal, Total y Botón */}
                  <div className="p-4 sm:p-5 bg-background-primary-default border-t border-border-table/25 space-y-2.5">
                    <div className="space-y-2 pb-1">
                      <p className="text-xs font-semibold text-text-primary">Forma de pago</p>
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          aria-pressed={paymentMethod === "mercadopago"}
                          onClick={() => setPaymentMethod("mercadopago")}
                          disabled={!pagoOnline}
                          className={`disabled:opacity-60 rounded-xl border-2 px-2 py-2.5 text-sm font-semibold transition-colors ${
                            paymentMethod === "mercadopago"
                              ? "border-accent-600 bg-accent-700 text-white"
                              : "border-border-table/40 text-text-secondary hover:border-accent-600/40"
                          }`}
                        >
                          {PAYMENTS_SIMULATION ? "Pago simulado" : "Pago online"}
                          <span className="block text-xs font-medium">{!pagoOnline ? (modalidad === "local" ? "Solo delivery" : "Próximamente") : "Mercado Pago"}</span>
                        </button>
                        <button
                          type="button"
                          aria-pressed={paymentMethod === "cash"}
                          onClick={() => setPaymentMethod("cash")}
                          disabled={false}
                          className={`disabled:opacity-60 rounded-xl border-2 px-2 py-2.5 text-sm font-semibold transition-colors ${
                            paymentMethod === "cash"
                              ? "border-accent-600 bg-accent-700 text-white"
                              : "border-border-table/40 text-text-secondary hover:border-accent-600/40"
                          }`}
                        >
                          Efectivo<span className="block text-xs font-medium">{orderModality === "delivery" ? "al recibir" : "en la mesa"}</span>
                        </button>
                        <button
                          type="button"
                          aria-pressed={paymentMethod === "cc"}
                          onClick={() => setPaymentMethod("cc")}
                          disabled={!ccDisponible}
                          className={`disabled:opacity-60 rounded-xl border-2 px-2 py-2.5 text-sm font-semibold transition-colors ${
                            paymentMethod === "cc"
                              ? "border-accent-600 bg-accent-700 text-white"
                              : "border-border-table/40 text-text-secondary hover:border-accent-600/40"
                          }`}
                        >
                          Cuenta corriente<span className="block text-xs font-medium">{!ccDisponible ? "Solo delivery" : account ? "a tu cuenta" : "con tu cuenta"}</span>
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-sm font-semibold text-text-secondary">
                      <span>Subtotal</span>
                      <span>{formatCurrency(cartTotal)}</span>
                    </div>
                    {ahorroCafe > 0 && (
                      <div className="flex items-center justify-between text-sm font-semibold text-emerald-700" data-cafe-gratis>
                        <span>☕ Café gratis</span>
                        <span>−{formatCurrency(ahorroCafe)}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between text-lg font-semibold text-text-primary pt-1.5 border-t border-dashed border-border-table/30">
                      <span>Total</span>
                      <span>{formatCurrency(totalAPagar)}</span>
                    </div>

                    <Button
                      onClick={handleConfirmOrder}
                      disabled={isSending}
                      variant="primary" size="large" type="submit"
                    >
                      {isSending ? (
                        <>
                          <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          <span>Enviando pedido...</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 size={18} />
                          <span>
                            {paymentMethod === "mercadopago"
                              ? PAYMENTS_SIMULATION ? "Confirmar pago simulado" : "Pagar con Mercado Pago"
                              : "Confirmar Pedido"} · {formatCurrency(totalAPagar)}
                          </span>
                        </>
                      )}
                    </Button>
                  </div>
                </>
              )}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Cambio de modalidad con productos en el carrito */}
      {cambio && (
        <div className="fixed inset-0 z-[200] flex items-end justify-center bg-black/60 p-4 sm:items-center">
          <div role="alertdialog" aria-modal="true" aria-label="Cambiar modalidad" className="w-full max-w-md rounded-2xl bg-background-primary-default p-5 shadow-dropdown">
            <h2 className="text-xl font-semibold text-text-primary">¿Cambiar a {MODALIDAD_LABEL[cambio.a].toLowerCase()}?</h2>
            {cambio.sale.length > 0 && (
              <p className="mt-2 text-base text-text-primary">
                Se saca de tu pedido, porque no está en esa carta: <b>{cambio.sale.map((i) => nombrePublico(i.name)).join(", ")}</b>.
              </p>
            )}
            {cambio.queda.length > 0 && (
              <p className="mt-2 text-base text-text-primary">
                El resto queda con su precio para esa modalidad. Total: <b>{formatCurrency(cambio.queda.reduce((t, i) => t + i.price * i.quantity, 0))}</b>.
              </p>
            )}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Button type="button" onClick={() => setCambio(null)} variant="secondary" size="large">Dejar como está</Button>
              <Button type="button" onClick={confirmarCambio} variant="primary" size="large">Cambiar</Button>
            </div>
          </div>
        </div>
      )}

      {/* DOCK INFERIOR (PWA FLOATING DOCK) */}
      <div 
        className={`bottom-dock-wrap transition-opacity duration-200 ${isCartOpen || selectedProduct ? "opacity-0 pointer-events-none" : "opacity-100"}`} 
        role="navigation" 
        aria-label="Navegación principal"
      >
        <nav className="bottom-dock">
          <Link
            href="/"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab("inicio");
              setSelectedCategory("all");
              setSearchQuery("");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className={`dock-item ${activeTab === "inicio" ? "active" : ""}`}
          >
            <Home size={22} />
            <span>Inicio</span>
          </Link>

          <Link
            href="/menu"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab("menu");
              setSelectedCategory("all");
              setSearchQuery("");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className={`dock-item ${activeTab === "menu" ? "active" : ""}`}
          >
            <Coffee size={22} />
            <span>Menú</span>
          </Link>

          <button
            type="button"
            className="dock-item"
            onClick={() => setIsCartOpen(true)}
            aria-label="Ver mi pedido"
          >
            <div className="relative inline-flex items-center justify-center">
              <ShoppingBag size={22} />
              {cartCount > 0 && <span className="dock-badge">{cartCount}</span>}
            </div>
            <span>Pedido</span>
          </button>

          <Link href="/cuenta" className="dock-item">
            <User size={22} />
            <span>Mi cuenta</span>
          </Link>
        </nav>
      </div>
    </div>
  );
}

// Si el producto no tiene foto en la base, usar la foto preparada (si existe).
const withPhotos = (list: any[]) =>
  list.map((p) => (p?.image_url ? p : { ...p, image_url: preparedProductImage(p?.name) ?? p?.image_url ?? null }));

export default function MenuPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-background-secondary-default">
          <div className="w-10 h-10 border-4 border-border-table border-t-accent-600 rounded-full animate-spin" />
        </div>
      }
    >
      <MenuContent />
    </Suspense>
  );
}
