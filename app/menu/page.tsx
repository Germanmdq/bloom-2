"use client";

import { PedidoActivoBanner } from "@/components/PedidoActivoBanner";
import { recordarPedido } from "@/lib/orders/mi-pedido";
import { arsFormatter } from "@/lib/format";
import AutoplayVideo from "@/components/Menu/AutoplayVideo";
import { normalizePhoneOrKeep } from "@/lib/phone";
import React, { useState, useEffect, useMemo, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  IconBell, IconCash, IconChevronRight, IconCircleCheck, IconCoffee, IconCreditCard, IconHome, IconMoped,
  IconSearch, IconShoppingBag, IconToolsKitchen2, IconUser,
} from "@tabler/icons-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Row } from "@/components/ui/card";
import { Choice } from "@/components/ui/choice";
import { EmptyState, Loading } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/field";
import { ProductImage } from "@/components/ui/product-image";
import { Quantity } from "@/components/ui/quantity";
import { Sheet } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/status";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { saveOfflineOrder } from "@/lib/offline/order-queue";
import { preparedProductImage } from "@/lib/menu/catalog";
import { SalonIcon, TakeAwayIcon } from "@/components/Menu/AnimatedIcons";

// Formato de moneda argentina
const formatCurrency = (val: number) =>
  arsFormatter.format(val);

const PAYMENTS_SIMULATION = process.env.NEXT_PUBLIC_PAYMENTS_SIMULATION === "true";

// Fallback inicial para carga instantánea
const FALLBACK_CATEGORIES = [
  { id: "cat-cafeteria", name: "Cafetería" },
  { id: "cat-pasteleria", name: "Pastelería" },
  { id: "cat-desayunos", name: "Desayunos y Meriendas" },
  { id: "cat-jugos", name: "Jugos y Licuados" },
  { id: "cat-bebidas", name: "Bebidas" },
];

const FALLBACK_PRODUCTS = [
  {
    id: "p-1",
    category_id: "cat-cafeteria",
    name: "Café Doble Espresso",
    description: "Doble carga de café espresso de especialidad, aromático y con cuerpo.",
    price: 3300,
    image_url: "https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?q=80&w=800&auto=format&fit=crop",
  },
  {
    id: "p-2",
    category_id: "cat-cafeteria",
    name: "Capuchino Italiano",
    description: "Café, leche vaporizada, densa espuma y un toque de cacao puro.",
    price: 3800,
    image_url: "https://images.unsplash.com/photo-1534778101976-62847782c213?q=80&w=800&auto=format&fit=crop",
  },
  {
    id: "p-3",
    category_id: "cat-pasteleria",
    name: "Medialuna de Manteca",
    description: "Tradicional medialuna hojaldrada, suave y con almíbar artesanal.",
    price: 1100,
    image_url: "https://images.unsplash.com/photo-1555507036-ab1f4038808a?q=80&w=800&auto=format&fit=crop",
  },
  {
    id: "p-4",
    category_id: "cat-pasteleria",
    name: "Torta Lemon Pie",
    description: "Masa sablée crocante, curd de limón fresco y merengue italiano dorado.",
    price: 4500,
    image_url: "https://images.unsplash.com/photo-1519869325930-281384150729?q=80&w=800&auto=format&fit=crop",
  },
  {
    id: "p-5",
    category_id: "cat-desayunos",
    name: "Tostado Jamón & Queso",
    description: "En pan de campo tostado a la manteca con abundante queso derretido.",
    price: 5500,
    image_url: "https://images.unsplash.com/photo-1528735602780-2552fd46c7af?q=80&w=800&auto=format&fit=crop",
  },
  {
    id: "p-6",
    category_id: "cat-desayunos",
    name: "Bagel Veggie & Rúcula",
    description: "Vegetales asados de estación, queso crema a las finas hierbas y rúcula.",
    price: 6900,
    image_url: "https://images.unsplash.com/photo-1586190848861-99aa4a171e90?q=80&w=800&auto=format&fit=crop",
  },
  {
    id: "p-7",
    category_id: "cat-jugos",
    name: "Limonada con Menta & Jengibre",
    description: "Limones recién exprimidos, menta de huerta y un toque refrescante de jengibre.",
    price: 3200,
    image_url: "https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?q=80&w=800&auto=format&fit=crop",
  },
  {
    id: "p-8",
    category_id: "cat-bebidas",
    name: "Exprimido de Naranja Natural",
    description: "100% naranjas seleccionadas, recién exprimidas al momento.",
    price: 3500,
    image_url: "https://images.unsplash.com/photo-1613478223719-2ab802602423?q=80&w=800&auto=format&fit=crop",
  },
];

// Emojis e íconos por nombre de categoría (funciona con cualquier ID de Supabase)
const CATEGORY_EMOJIS: Record<string, React.ReactNode> = {
  "menú del día": "🍛",
  "cafetería": "☕",
  "platos": "🍽️",
  "ofertas": "🏷️",
  "cafetería delivery": "🛵",
  "pastelería": "🧁",
  "desayunos y meriendas": "🥞",
  "jugos y licuados": "🍹",
  "bebidas": "🥤",
  "sandwiches": "🥪",
  "hamburguesas": "🍔",
  "pizzas": "🍕",
  "pastas": "🍝",
  "milanesas": (
    <img
      src="/icons/milanesa.png"
      alt="Milanesa"
      className="w-10 h-10 object-contain drop-shadow-sm inline-block"
    />
  ),
  "ensaladas": "🥗",
  "empanadas": "🥟",
  "tartas individuales": "🥧",
  "panificados": "🥖",
  "postres": "🍰",
  "tortillas": "🫓",
  "promociones": "🏷️",
};

// Orden pensado para que cada modalidad muestre sólo las categorías útiles.
// Si una categoría todavía no existe en la base, simplemente no se muestra.
// Primero las categorías que hoy existen en la base; después nombres viejos
// que se conservan por si se vuelven a cargar.
const LOCAL_CATEGORY_NAMES = [
  "menú del día",
  "cafetería",
  "platos",
  "ofertas",
  "desayunos y meriendas",
  "platos diarios",
  "ensaladas",
  "hamburguesas",
  "milanesas",
  "pastas",
  "pizzas",
  "tartas individuales",
  "promociones",
];

const TAKEAWAY_CATEGORY_NAMES = [
  "cafetería delivery",
  "cafetería",
  "platos",
  "menú del día",
  "ofertas",
  "panificados",
  "pastelería",
  "bebidas",
  "jugos y licuados",
  "sandwiches",
  "empanadas",
];

// Cambiar esta versión cuando cambia la estructura del catálogo. Así no se
// hidratan categorías/productos de una versión anterior desde localStorage.
const MENU_CACHE_VERSION = "v2-four-categories";
const menuCacheKey = (name: string) => `bloom_${MENU_CACHE_VERSION}_${name}`;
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
  const tableId = tableParam ? parseInt(tableParam, 10) : null;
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
  const [categories, setCategories] = useState<any[]>(FALLBACK_CATEGORIES);
  const [products, setProducts] = useState<any[]>(FALLBACK_PRODUCTS);
  const [whatsappNumber, setWhatsappNumber] = useState("5492231234567");
  const [latestNotification, setLatestNotification] = useState<any | null>(null);

  // Filtros y búsqueda
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [catalogMode, setCatalogMode] = useState<"local" | "takeaway">("local");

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

  // Modalidad del pedido: 'mesa' | 'delivery' | 'retiro'
  const [orderModality, setOrderModality] = useState<"mesa" | "delivery" | "retiro">(
    "mesa"
  );
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "mercadopago">("cash");
  const [selectedTableNum, setSelectedTableNum] = useState<string>(
    tableId ? String(tableId) : ""
  );
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  // Cliente con sesión: sus datos salen de la cuenta y el formulario solo se muestra a invitados.
  const [account, setAccount] = useState<{ name: string; phone: string; phoneFormatted: string; address: string } | null>(null);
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
        const res = await fetch("/api/cuenta", { cache: "no-store" });
        if (!res.ok) return;
        const json = await res.json();
        const p = json?.profile;
        if (cancelled || !p) return;
        setAccount({ name: p.fullName ?? "", phone: p.phone ?? "", phoneFormatted: p.phoneFormatted ?? p.phone ?? "", address: p.address ?? "" });
        setCustomerName((v) => v || p.fullName || "");
        setCustomerPhone((v) => v || p.phone || "");
        setDeliveryAddress((v) => v || p.address || "");
      } catch {
        // Sin sesión o sin red: se sigue como invitado.
      }
    })();
    return () => { cancelled = true; };
  }, []);
  const [voiceOrderModality, setVoiceOrderModality] = useState<"mesa" | "retiro" | "delivery" | null>(null);

  useEffect(() => {
    if (tableId) {
      setOrderModality("mesa");
      setSelectedTableNum(String(tableId));
    }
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
    } catch (e) {
      console.warn("[Menu] Error leyendo caché local:", e);
    }

    // 2. Carga en red para mantener datos al día
    async function loadData() {
      try {
        const [{ data: cats }, { data: prodsRaw }, { data: settings }] = await Promise.all([
          supabase.from("categories").select("id, name, sort_order").order("sort_order", { ascending: true }),
          supabase.from("products").select("id, name, description, price, image_url, category_id, active").eq("active", true),
          supabase.from("app_settings").select("whatsapp, plato_del_dia_id, plato_dia_price").eq("id", 1).maybeSingle(),
        ]);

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
      }
    }
    loadData();
  }, [supabase]);

  // Viene desde "Mi cuenta": rearmar el carrito con el precio vigente del catálogo.
  useEffect(() => {
    if (repeatOrderLoaded || searchParams.get("repeat") !== "1" || products.length === 0) return;
    setRepeatOrderLoaded(true);
    try {
      const raw = sessionStorage.getItem(REPEAT_ORDER_KEY);
      const previous = raw ? JSON.parse(raw) as Array<{ id?: string; name: string; quantity: number }> : [];
      const restored = previous.map((item) => {
        const product = products.find((p: any) => p.id === item.id || p.name === item.name);
        return product ? { id: product.id, name: product.name, price: Number(product.price) || 0, quantity: item.quantity, image_url: product.image_url } : null;
      }).filter(Boolean) as CartItem[];
      sessionStorage.removeItem(REPEAT_ORDER_KEY);
      if (restored.length) {
        setCart(restored);
        setActiveTab("menu");
        setIsCartOpen(true);
        toast.success("Rearmamos tu último pedido", { description: "Podés revisarlo antes de confirmar." });
      } else {
        toast.error("No encontramos productos disponibles para repetir.");
      }
    } catch {
      sessionStorage.removeItem(REPEAT_ORDER_KEY);
      toast.error("No se pudo recuperar el pedido anterior.");
    }
  }, [products, repeatOrderLoaded, searchParams]);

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

  const visibleCategories = useMemo(() => {
    const names = catalogMode === "local" ? LOCAL_CATEGORY_NAMES : TAKEAWAY_CATEGORY_NAMES;
    // Solo categorías que tienen productos (ej.: "Empanadas" vacía no se muestra)
    return names
      .map((name) => categories.find((cat) => cat.name?.toLowerCase() === name))
      .filter((cat: any) => cat && products.some((p: any) => p.category_id === cat.id));
  }, [categories, catalogMode, products]);

  // Las facturas suelen ser lo primero que se busca. Las detectamos también
  // cuando el negocio las llamó "Pastelería" o "Panificados".
  const facturasCategory = useMemo(
    () =>
      categories.find((category) => /factura|medialuna/i.test(category.name || "")) ||
      categories.find((category) => /pasteler[ií]a|panificados/i.test(category.name || "")),
    [categories]
  );

  const openCategory = (categoryId: string) => {
    setSelectedCategory(categoryId);
    setSearchQuery("");
    setActiveTab("menu");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const hasFacturas = useMemo(
    () => products.some((product) => /factura|medialuna/i.test(product.name || "")),
    [products]
  );

  const openFacturas = () => {
    if (facturasCategory) {
      openCategory(facturasCategory.id);
      return;
    }
    setSelectedCategory("all");
    setSearchQuery("factura");
    setActiveTab("menu");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const changeCatalogMode = (mode: "local" | "takeaway", openMenu = false) => {
    setCatalogMode(mode);
    setSelectedCategory("all");
    setSearchQuery("");
    if (openMenu) {
      setActiveTab("menu");
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  // Filtrado reactivo de productos, según la modalidad elegida y la búsqueda.
  const filteredProducts = useMemo(() => {
    const allowedCategoryIds = new Set(visibleCategories.map((category: any) => category.id));
    return products.filter((p) => {
      const matchCatalogMode = allowedCategoryIds.has(p.category_id);
      const matchCategory =
        selectedCategory === "all" ||
        p.category_id === selectedCategory ||
        p.category_name?.toLowerCase() === selectedCategory.toLowerCase();

      const q = searchQuery.toLowerCase().trim();
      const matchSearch =
        !q ||
        p.name?.toLowerCase().includes(q) ||
        p.description?.toLowerCase().includes(q);

      return matchCatalogMode && matchCategory && matchSearch;
    });
  }, [products, selectedCategory, searchQuery, visibleCategories]);

  // Carrito helpers
  const cartTotal = useMemo(
    () => cart.reduce((acc, item) => acc + item.price * item.quantity, 0),
    [cart]
  );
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

  const handleVoiceAddItems = (voiceItems: Array<{ id: string; quantity: number }>) => {
    const additions = voiceItems
      .map((item) => {
        const product = products.find((candidate: any) => candidate.id === item.id);
        return product
          ? {
              id: product.id,
              name: product.name,
              price: Number(product.price) || 0,
              quantity: item.quantity,
              image_url: product.image_url,
            }
          : null;
      })
      .filter(Boolean) as CartItem[];

    if (!additions.length) return;
    setCart((previous) => {
      const next = [...previous];
      for (const addition of additions) {
        const existingIndex = next.findIndex((item) => item.id === addition.id);
        if (existingIndex >= 0) {
          next[existingIndex] = { ...next[existingIndex], quantity: next[existingIndex].quantity + addition.quantity };
        } else {
          next.push(addition);
        }
      }
      return next;
    });
    toast.success("Agregamos tu pedido al carrito", { description: `${additions.length} producto(s) reconocido(s).` });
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
      const parsedTable = parseInt(selectedTableNum, 10);
      if (isNaN(parsedTable) || parsedTable < 1 || parsedTable > 40) {
        toast.error("Por favor ingresá un número de mesa válido (1 al 40).");
        return;
      }
      if (!customerName.trim()) {
        toast.error("Por favor ingresá tu nombre.");
        return;
      }
    } else if (orderModality === "retiro") {
      if (!customerName.trim()) {
        toast.error("Por favor ingresá tu nombre para retirar en el local.");
        return;
      }
    }

    setIsSending(true);

    const numericTable = orderModality === "mesa" ? (parseInt(selectedTableNum, 10) || 1) : null;
    const computedCustomerName = customerName.trim() || (numericTable ? `Mesa ${numericTable}` : "Cliente Web");

    const orderPayload = {
      client_id: crypto.randomUUID(),
      table_id: numericTable,
      delivery_type: orderModality === "mesa" ? "salon" : (orderModality === "delivery" ? "delivery" : "takeaway"),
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
      payment_method: paymentMethod === "mercadopago" ? "MERCADO_PAGO" : "PENDING",
    };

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
      setDeliveryAddress("");
      setCustomerPhone("");
      setVoiceOrderModality(null);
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
      setOrderSuccess(true);
      setCustomerName("");
      setDeliveryAddress("");
      setCustomerPhone("");
      toast.success(
        orderModality === "mesa"
          ? `¡Pedido enviado para Mesa ${numericTable}! 🎉`
          : orderModality === "delivery"
          ? "¡Pedido para Delivery registrado! 🛵"
          : "¡Pedido para Retiro registrado! 🏃"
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
      setDeliveryAddress("");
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

  if (!mounted) return <Loading full label="Preparando la carta…" />;

  const irA = (tab: "inicio" | "menu") => {
    setActiveTab(tab);
    setSelectedCategory("all");
    setSearchQuery("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const categoria = (p: any) => categories.find((c) => c.id === p?.category_id)?.name || "Bloom";

  return (
    <div className="min-h-[100dvh] overflow-x-clip bg-page pb-[calc(6.5rem+env(safe-area-inset-bottom))] text-ink lg:pb-12" suppressHydrationWarning>
      <header className="sticky top-0 z-40 border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 lg:px-6">
          <Link href="/" onClick={(e) => { e.preventDefault(); irA("inicio"); }} className="flex min-h-12 items-center gap-3">
            <span className="grid size-11 place-items-center rounded-control bg-brand text-gold"><IconCoffee size={26} /></span>
            <span className="font-display text-2xl font-bold text-brand">Bloom</span>
          </Link>

          <nav className="hidden gap-1 lg:flex" aria-label="Secciones">
            <Button size="sm" variant={activeTab === "inicio" ? "primary" : "ghost"} onClick={() => irA("inicio")}>Inicio</Button>
            <Button size="sm" variant={activeTab === "menu" ? "primary" : "ghost"} onClick={() => irA("menu")}>Menú</Button>
          </nav>

          <div className="flex items-center gap-2">
            {tableLabel && <Badge tone="brand">{tableLabel}</Badge>}
            <div className="hidden gap-2 lg:flex">
              <Button asChild size="sm" variant="ghost"><Link href="/cuenta"><IconUser size={22} /> Mi cuenta</Link></Button>
              <Button size="sm" onClick={() => setIsCartOpen(true)}><IconShoppingBag size={22} /> Pedido{cartCount > 0 ? ` (${cartCount})` : ""}</Button>
            </div>
            <button
              type="button"
              onClick={enableNotifications}
              className="relative grid size-12 place-items-center rounded-full text-brand hover:bg-sunken"
              aria-label="Recibir novedades y el plato del día"
            >
              <IconBell size={24} />
              {latestNotification && <span className="absolute right-2.5 top-2.5 size-3 rounded-full border-2 border-surface bg-gold" />}
            </button>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-6xl lg:px-2"><PedidoActivoBanner /></div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.main
          key={activeTab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="mx-auto max-w-6xl px-4 pt-4 lg:px-6 lg:pt-6"
        >
          {activeTab === "inicio" ? (
            <div className="grid gap-5 lg:grid-cols-2 lg:gap-6">
              <section className="space-y-4">
                <h1 className="text-3xl font-bold leading-tight text-brand lg:text-5xl">¿Qué te preparamos hoy?</h1>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => changeCatalogMode("takeaway", true)}
                    className="flex min-h-36 flex-col items-start justify-between rounded-card bg-brand p-4 text-left text-cream transition-transform duration-150 active:scale-[0.98]"
                  >
                    <TakeAwayIcon size={46} className="text-gold" />
                    <span className="font-display text-2xl font-bold leading-tight">Para llevar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => changeCatalogMode("local", true)}
                    className="flex min-h-36 flex-col items-start justify-between rounded-card bg-gold p-4 text-left text-brand transition-transform duration-150 active:scale-[0.98]"
                  >
                    <SalonIcon size={46} />
                    <span className="font-display text-2xl font-bold leading-tight">En el local</span>
                  </button>
                </div>
                <Button block variant="outline" onClick={() => irA("menu")}>
                  Ver el menú completo <IconChevronRight size={22} />
                </Button>
                {latestNotification && (
                  <button type="button" onClick={enableNotifications} className="flex w-full items-center gap-3 rounded-card bg-gold-soft p-4 text-left">
                    <IconBell size={26} className="shrink-0 text-gold-ink" />
                    <span className="min-w-0">
                      <span className="block text-lg font-bold">{latestNotification.title}</span>
                      <span className="block text-base text-ink-soft">{latestNotification.body}</span>
                    </span>
                  </button>
                )}
              </section>

              {platoDia && (
                <button
                  type="button"
                  onClick={() => handleOpenProduct(platoDia)}
                  className="flex flex-col overflow-hidden rounded-card border border-line bg-surface text-left transition-shadow hover:shadow-lg lg:row-span-2"
                >
                  <ProductImage src={platoDia.image_url} name={platoDia.name} sizes="(min-width: 1024px) 560px, 100vw" priority className="aspect-[4/3] w-full lg:aspect-auto lg:min-h-80 lg:flex-1" />
                  <span className="block w-full space-y-2 p-5">
                    <Badge tone="gold">Plato del día</Badge>
                    <span className="block font-display text-2xl font-bold leading-tight">{platoDia.name}</span>
                    {platoDia.description && <span className="line-clamp-2 block text-lg text-ink-soft">{platoDia.description}</span>}
                    <span className="flex items-center justify-between gap-3 pt-1">
                      <span className="text-2xl font-bold tabular-nums text-brand">{formatCurrency(platoDia.price)}</span>
                      <span className={buttonVariants({ size: "sm" })}>Pedir</span>
                    </span>
                  </span>
                </button>
              )}

              <div className="aspect-video overflow-hidden rounded-card bg-brand">
                <AutoplayVideo className="h-full w-full object-cover" src="/videos/yogurt-pouring.mp4" poster="/videos/yogurt-poster.jpg" label="Preparación de yogurt Bloom" />
              </div>
            </div>
          ) : (
            <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start lg:gap-7">
              <div className="sticky top-16 z-30 -mx-4 space-y-3 bg-page px-4 pb-3 pt-1 lg:top-24 lg:mx-0 lg:px-0">
                <label className="relative block">
                  <span className="sr-only">Buscar en la carta</span>
                  <IconSearch size={24} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" />
                  <Input type="search" className="pl-12" placeholder="Buscar en la carta" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
                </label>
                <nav
                  aria-label="Categorías"
                  className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:max-h-[calc(100dvh-13rem)] lg:flex-col lg:overflow-y-auto lg:px-0 [&::-webkit-scrollbar]:hidden"
                >
                  {[{ id: "all", name: "Todo" }, ...visibleCategories].map((cat: any) => (
                    <Button
                      key={cat.id}
                      size="sm"
                      variant={selectedCategory === cat.id ? "primary" : "soft"}
                      aria-pressed={selectedCategory === cat.id}
                      onClick={() => setSelectedCategory(cat.id)}
                      className="shrink-0 whitespace-nowrap rounded-full lg:justify-start lg:whitespace-normal lg:text-left"
                    >
                      {cat.name}
                    </Button>
                  ))}
                </nav>
              </div>

              {filteredProducts.length > 0 ? (
                <section aria-label="Productos" className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:gap-5">
                  {filteredProducts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleOpenProduct(p)}
                      className="flex min-w-0 flex-col overflow-hidden rounded-card border border-line bg-surface text-left transition-shadow hover:shadow-lg active:scale-[0.99]"
                    >
                      <ProductImage src={p.image_url} name={p.name} sizes="(min-width: 1024px) 290px, (min-width: 768px) 33vw, 50vw" className="aspect-square w-full" />
                      <span className="flex w-full flex-1 flex-col gap-1 p-3.5">
                        <span className="break-words text-lg font-bold leading-tight">{p.name}</span>
                        {p.description && <span className="line-clamp-2 text-base text-ink-soft max-sm:hidden">{p.description}</span>}
                        <span className="mt-auto pt-1 text-xl font-bold tabular-nums text-brand">{formatCurrency(p.price)}</span>
                      </span>
                    </button>
                  ))}
                </section>
              ) : (
                <EmptyState icon={<IconSearch size={30} />} title="No encontramos ese producto" description="Probá con otra palabra o mirá toda la carta.">
                  <Button block onClick={() => { setSearchQuery(""); setSelectedCategory("all"); }}>Ver toda la carta</Button>
                </EmptyState>
              )}
            </div>
          )}
        </motion.main>
      </AnimatePresence>

      <ProductoSheet
        producto={selectedProduct}
        categoria={categoria(selectedProduct)}
        cantidad={modalQuantity}
        setCantidad={setModalQuantity}
        agregar={handleAddToCart}
        cerrar={() => setSelectedProduct(null)}
      />

      <Sheet
        open={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        title="Tu pedido"
        className="max-sm:h-[94dvh]"
        footer={!orderSuccess && cart.length > 0 && (
          <Button block size="lg" onClick={handleConfirmOrder} loading={isSending}>
            {isSending
              ? "Enviando pedido…"
              : `${paymentMethod === "mercadopago" ? (PAYMENTS_SIMULATION ? "Confirmar pago simulado" : "Pagar") : "Confirmar pedido"} · ${formatCurrency(cartTotal)}`}
          </Button>
        )}
      >
        {orderSuccess ? (
          <EmptyState
            className="border-0"
            icon={<IconCircleCheck size={34} />}
            title="¡Recibimos tu pedido!"
            description={orderModality === "mesa"
              ? `En breve te lo alcanzamos a la mesa ${selectedTableNum || 1}.`
              : orderModality === "delivery" ? "Te lo llevamos a tu dirección." : "Te avisamos cuando puedas retirarlo."}
          />
        ) : cart.length === 0 ? (
          <EmptyState className="border-0" icon={<IconShoppingBag size={30} />} title="Todavía no elegiste nada" description="Mirá la carta y sumá lo que más te guste.">
            <Button block onClick={() => { setIsCartOpen(false); irA("menu"); }}>Ver el menú</Button>
          </EmptyState>
        ) : (
          <div className="space-y-6">
            <ul className="divide-y divide-line">
              {cart.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-3 first:pt-0">
                  <div className="min-w-0">
                    <p className="break-words text-lg font-bold leading-tight">{item.name}</p>
                    <p className="mt-1 text-lg font-semibold tabular-nums text-ink-soft">{formatCurrency(item.price * item.quantity)}</p>
                  </div>
                  <Quantity removable name={item.name} value={item.quantity} onMinus={() => updateQuantity(item.id, -1)} onPlus={() => updateQuantity(item.id, 1)} className="shrink-0" />
                </li>
              ))}
            </ul>

            <section className="space-y-3">
              <h3 className="text-xl font-bold">¿Cómo lo querés?</h3>
              <Choice
                label="Cómo querés tu pedido"
                value={orderModality}
                onChange={setOrderModality}
                options={[
                  { id: "retiro", label: "Retiro", icon: <IconShoppingBag size={26} /> },
                  { id: "mesa", label: "En el local", icon: <IconToolsKitchen2 size={26} /> },
                  { id: "delivery", label: "Delivery", icon: <IconMoped size={26} /> },
                ]}
              />

              {orderModality === "mesa" && (
                <Field label="Número de mesa (1 a 40)">
                  <Input type="number" inputMode="numeric" min={1} max={40} value={selectedTableNum} onChange={(e) => setSelectedTableNum(e.target.value)} />
                </Field>
              )}

              {account ? (
                <div className="rounded-control bg-sunken p-4 text-lg">
                  <p className="font-bold">{account.name || "Tu cuenta"}</p>
                  {account.phoneFormatted && <p className="text-ink-soft">{account.phoneFormatted}</p>}
                  {orderModality === "delivery" && account.address && !editingAddress && <p className="text-ink-soft">{deliveryAddress || account.address}</p>}
                </div>
              ) : (
                <>
                  <Field label="Tu nombre">
                    <Input autoComplete="name" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
                  </Field>
                  {orderModality !== "mesa" && (
                    <Field label={orderModality === "delivery" ? "Teléfono" : "Teléfono (opcional)"}>
                      <Input type="tel" inputMode="tel" autoComplete="tel" placeholder="223 615 1152" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} />
                    </Field>
                  )}
                </>
              )}

              {orderModality === "delivery" && (!account?.address || editingAddress) && (
                <Field label="Dirección de entrega">
                  <Input autoComplete="street-address" placeholder="Calle, número y departamento" value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} autoFocus={editingAddress} />
                </Field>
              )}
              {orderModality === "delivery" && account?.address && (
                <Button
                  size="sm"
                  variant="soft"
                  onClick={() => {
                    if (editingAddress) setDeliveryAddress(account.address);
                    setEditingAddress((v) => !v);
                  }}
                >
                  {editingAddress ? "Usar mi dirección guardada" : "Cambiar dirección"}
                </Button>
              )}

              <Field label="Aclaraciones (opcional)">
                <Input placeholder="Sin hielo, con edulcorante…" value={orderNotes} onChange={(e) => setOrderNotes(e.target.value)} />
              </Field>
            </section>

            <section className="space-y-3">
              <h3 className="text-xl font-bold">¿Cómo pagás?</h3>
              <Choice
                label="Forma de pago"
                value={paymentMethod}
                onChange={setPaymentMethod}
                options={[
                  { id: "cash", label: "Efectivo al recibir", icon: <IconCash size={26} /> },
                  { id: "mercadopago", label: PAYMENTS_SIMULATION ? "Pago simulado" : "Mercado Pago", icon: <IconCreditCard size={26} /> },
                ]}
              />
              <Row strong label="Total">{formatCurrency(cartTotal)}</Row>
            </section>
          </div>
        )}
      </Sheet>

      <nav aria-label="Navegación principal" className="pwa-safe-bottom fixed inset-x-0 bottom-0 z-[100] border-t border-line bg-surface lg:hidden">
        <div className="mx-auto grid h-20 max-w-lg grid-cols-4">
          {([
            { id: "inicio", label: "Inicio", icon: IconHome, accion: () => irA("inicio") },
            { id: "menu", label: "Menú", icon: IconCoffee, accion: () => irA("menu") },
            { id: "pedido", label: "Pedido", icon: IconShoppingBag, accion: () => setIsCartOpen(true) },
          ] as const).map(({ id, label, icon: Icono, accion }) => (
            <button
              key={id}
              type="button"
              onClick={accion}
              aria-current={activeTab === id ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-1 text-base font-bold ${activeTab === id ? "text-brand" : "text-ink-soft"}`}
            >
              <span className={`relative grid h-9 w-14 place-items-center rounded-full ${activeTab === id ? "bg-gold-soft" : ""}`}>
                <Icono size={26} />
                {id === "pedido" && cartCount > 0 && (
                  <span className="absolute -top-1 right-0 grid h-6 min-w-6 place-items-center rounded-full bg-gold px-1 text-sm font-bold text-brand">{cartCount}</span>
                )}
              </span>
              {label}
            </button>
          ))}
          <Link href="/cuenta" className="flex flex-col items-center justify-center gap-1 text-base font-bold text-ink-soft">
            <span className="grid h-9 w-14 place-items-center"><IconUser size={26} /></span>
            Cuenta
          </Link>
        </div>
      </nav>
    </div>
  );
}

/** Detalle del producto. Recuerda el último para que la hoja no se vacíe mientras se cierra. */
function ProductoSheet({ producto, categoria, cantidad, setCantidad, agregar, cerrar }: {
  producto: any | null;
  categoria: string;
  cantidad: number;
  setCantidad: React.Dispatch<React.SetStateAction<number>>;
  agregar: () => void;
  cerrar: () => void;
}) {
  const [ultimo, setUltimo] = useState({ producto, categoria });
  if (producto && producto !== ultimo.producto) setUltimo({ producto, categoria });
  const p = producto ?? ultimo.producto;

  return (
    <Sheet
      open={Boolean(producto)}
      onClose={cerrar}
      title={p?.name ?? "Producto"}
      hideTitle
      media={p && <ProductImage src={p.image_url} name={p.name} sizes="(min-width: 640px) 512px, 100vw" className="aspect-[4/3] w-full" />}
      footer={p && (
        <div className="flex items-center gap-3">
          <Quantity name={p.name} value={cantidad} onMinus={() => setCantidad((q) => Math.max(1, q - 1))} onPlus={() => setCantidad((q) => q + 1)} className="shrink-0" />
          <Button className="min-w-0 flex-1 px-3" onClick={agregar}>Agregar {formatCurrency(p.price * cantidad)}</Button>
        </div>
      )}
    >
      {p && (
        <div className="space-y-2">
          <Badge tone="gold">{producto ? categoria : ultimo.categoria}</Badge>
          <p className="break-words font-display text-3xl font-bold leading-tight" aria-hidden>{p.name}</p>
          {p.description && <p className="text-lg text-ink-soft">{p.description}</p>}
          <p className="text-2xl font-bold tabular-nums text-brand">{formatCurrency(p.price)}</p>
        </div>
      )}
    </Sheet>
  );
}

// Si el producto no tiene foto en la base, usar la foto preparada (si existe).
const withPhotos = (list: any[]) =>
  list.map((p) => (p?.image_url ? p : { ...p, image_url: preparedProductImage(p?.name) ?? p?.image_url ?? null }));

export default function MenuPage() {
  return (
    <Suspense
      fallback={<Loading full label="Preparando la carta…" />}
    >
      <MenuContent />
    </Suspense>
  );
}
