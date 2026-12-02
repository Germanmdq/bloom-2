import { Button } from "@/components/base/buttons/button";
import React, { useState, useEffect, useMemo } from "react";
import { IconX, IconCheck, IconPlus, IconMinus } from "@tabler/icons-react";

interface VariantOption {
    name: string;
    price?: number;
}

interface VariantGroup {
    id: string;
    name: string;
    min: number;
    max: number;
    options: VariantOption[];
    /** Por cantidad: la suma por sabor debe ser exactamente `max` (ej. 6 o 12 empanadas). */
    selectionMode?: "toggle" | "quantity";
}

interface CheckoutInfo {
    name: string;
    phone: string;
    address: string;
    type: "delivery" | "retiro";
}

const PEDIDOS_YA_BLOOM_URL =
    "https://www.pedidosya.com.ar/restaurantes/mar-del-plata/bloom-mar-del-plata-5c1357e3-e095-476e-9eee-eeda4620b75e-menu";

interface VariantSelectorProps {
    product: any;
    isOpen: boolean;
    onClose: () => void;
    onAddToOrder: (product: any, selectedVariants: any[], observations?: string) => void;
    onAddAndCheckout?: (product: any, selectedVariants: any[], observations?: string, checkoutInfo?: CheckoutInfo) => void;
}

const EMPANADA_FLAVORS: VariantOption[] = [
    { name: "Carne", price: 0 },
    { name: "Pollo", price: 0 },
    { name: "Jamón y Queso", price: 0 },
    { name: "Choclo", price: 0 },
];

/** Línea Coca-Cola 500 ml (Argentina) */
const LINEA_COCA_OPTIONS: VariantOption[] = [
    { name: "Coca-Cola", price: 0 },
    { name: "Coca-Cola Sin Azúcar", price: 0 },
    { name: "Sprite", price: 0 },
    { name: "Sprite Sin Azúcar", price: 0 },
    { name: "Fanta Naranja", price: 0 },
    { name: "Fanta Uva", price: 0 },
    { name: "Schweppes Pomelo", price: 0 },
    { name: "Schweppes Tónica", price: 0 },
    { name: "Agua Kin", price: 0 },
];

/** Aguas / gaseosas saborizadas tipo Aquarius */
const SABORIZADAS_OPTIONS: VariantOption[] = [
    { name: "Naranja", price: 0 },
    { name: "Manzana", price: 0 },
    { name: "Pomelo", price: 0 },
    { name: "Uva", price: 0 },
    { name: "Limón", price: 0 },
    { name: "Pera", price: 0 },
    { name: "Mandarina", price: 0 },
    { name: "Durazno", price: 0 },
];

function getEmpanadaPackSize(productName: string): 6 | 12 | null {
    const n = productName.toLowerCase();
    if (!n.includes("empanada")) return null;
    if (n.includes("unidad") || n.includes("c/u") || n.includes("c.u") || /\bc\/u\b/.test(n)) return null;
    if (n.includes("media") || n.includes("½") || n.includes("1/2") || n.includes("medio")) return 6;
    if (n.includes("docena")) return 12;
    return null;
}

function isLineaCocaProduct(productName: string): boolean {
    const n = productName.toLowerCase();
    if (n.includes("saborizada") && !n.includes("coca")) return false;
    if (n.includes("aquarius")) return false;
    return (
        n.includes("coca") ||
        n.includes("línea coca") ||
        n.includes("linea coca") ||
        (n.includes("gaseosa") && !n.includes("saborizada") && !n.includes("aquarius"))
    );
}

function isSaborizadaProduct(productName: string): boolean {
    const n = productName.toLowerCase();
    return n.includes("saborizada") || n.includes("aquarius");
}

function buildSelectedVariants(
    groups: VariantGroup[],
    selections: Record<string, VariantOption[]>,
    quantitySelections: Record<string, Record<string, number>>
): VariantOption[] {
    const out: VariantOption[] = [];
    for (const g of groups) {
        if (g.selectionMode === "quantity") {
            const m = quantitySelections[g.id] || {};
            for (const opt of g.options) {
                const c = m[opt.name] || 0;
                if (c > 0) out.push({ name: `${opt.name} ×${c}`, price: opt.price });
            }
        } else {
            out.push(...(selections[g.id] || []));
        }
    }
    return out;
}

function sumGroupQuantities(groupId: string, quantitySelections: Record<string, Record<string, number>>): number {
    const m = quantitySelections[groupId] || {};
    return Object.values(m).reduce((a, b) => a + b, 0);
}

// MOCK — si el producto no trae `options` desde la DB
const MOCK_VARIANTS: Record<string, VariantGroup[]> = {
    Milanesa: [
        {
            id: "guarnicion",
            name: "Elige tu Guarnición",
            min: 1,
            max: 1,
            options: [
                { name: "Papas Fritas", price: 0 },
                { name: "Puré de Papa", price: 0 },
                { name: "Puré de Calabaza", price: 0 },
                { name: "Ensalada Mixta", price: 0 },
                { name: "Huevos Fritos (+Extra)", price: 1500 },
            ],
        },
        {
            id: "coccion",
            name: "Punto de Cocción",
            min: 1,
            max: 1,
            options: [
                { name: "A Punto", price: 0 },
                { name: "Cocido", price: 0 },
                { name: "Jugoso", price: 0 },
            ],
        },
    ],
    Hamburguesa: [
        {
            id: "adicionales",
            name: "Adicionales",
            min: 0,
            max: 5,
            options: [
                { name: "Bacon Extra", price: 2000 },
                { name: "Cebolla Caramelizada", price: 1000 },
                { name: "Huevo Frito", price: 1200 },
                { name: "Queso Cheddar", price: 1500 },
            ],
        },
    ],
    Pizza: [
        {
            id: "gustos",
            name: "Gustos (Hasta 2)",
            min: 1,
            max: 2,
            options: [
                { name: "Muzzarella", price: 0 },
                { name: "Napolitana", price: 0 },
                { name: "Fugazzeta", price: 0 },
                { name: "Jamón y Morrones", price: 0 },
            ],
        },
    ],
    Pasta: [
        {
            id: "salsa",
            name: "Elige tu Salsa",
            min: 1,
            max: 1,
            options: [
                { name: "Filetto (Roja)", price: 0 },
                { name: "Crema", price: 0 },
                { name: "Mixta (Rosa)", price: 0 },
                { name: "Bolognesa", price: 1500 },
                { name: "Parisienne", price: 1800 },
                { name: "Pesto", price: 1200 },
            ],
        },
        {
            id: "pasta_extra",
            name: "Extra Queso",
            min: 0,
            max: 1,
            options: [{ name: "Queso Rallado Extra", price: 500 }],
        },
    ],
    Guarnicion: [
        {
            id: "guarnicion",
            name: "Elegí tu Guarnición",
            min: 1,
            max: 1,
            options: [
                { name: "Papas Fritas", price: 0 },
                { name: "Ensalada", price: 0 },
                { name: "Puré", price: 0 },
            ],
        },
    ],
    Filet: [
        {
            id: "preparacion",
            name: "Preparación",
            min: 1,
            max: 1,
            options: [
                { name: "Empanado", price: 0 },
                { name: "A la romana", price: 0 },
            ],
        },
        {
            id: "guarnicion",
            name: "Elegí tu Guarnición",
            min: 1,
            max: 1,
            options: [
                { name: "Papas Fritas", price: 0 },
                { name: "Ensalada", price: 0 },
                { name: "Puré", price: 0 },
            ],
        },
    ],
};

function getVariantsForProduct(product: any): VariantGroup[] {
    if (product.options && Array.isArray(product.options) && product.options.length > 0) {
        const firstGroup = product.options[0];
        if (firstGroup.options && Array.isArray(firstGroup.options)) return product.options;
    }
    const name = product.name.toLowerCase();
    const isPlataDelDia = product.kind === "plato_del_dia";
    const bebidaGroup: VariantGroup = {
        id: "bebida",
        name: "Bebida (incluída)",
        min: 0,
        max: 1,
        options: [
            { name: "Agua mineral", price: 0 },
            { name: "Gaseosa saborizada", price: 0 },
            { name: "Sin bebida", price: 0 },
        ],
    };

    if (name.includes("empanada")) {
        const pack = getEmpanadaPackSize(product.name);
        if (pack === 6 || pack === 12) {
            return [
                {
                    id: "empanada_por_sabor",
                    name: `Cantidad por sabor (total ${pack})`,
                    min: pack,
                    max: pack,
                    selectionMode: "quantity",
                    options: EMPANADA_FLAVORS,
                },
            ];
        }
        return [
            {
                id: "gusto_empanada",
                name: "Elegí el gusto",
                min: 1,
                max: 1,
                options: EMPANADA_FLAVORS,
            },
        ];
    }

    if (isSaborizadaProduct(product.name)) {
        return [
            {
                id: "sabor_saborizada",
                name: "Elegí el sabor",
                min: 1,
                max: 1,
                options: SABORIZADAS_OPTIONS,
            },
        ];
    }

    if (isLineaCocaProduct(product.name)) {
        return [
            {
                id: "sabor_linea_coca",
                name: "Elegí el sabor (línea Coca)",
                min: 1,
                max: 1,
                options: LINEA_COCA_OPTIONS,
            },
        ];
    }

    if (name.includes("milanesa") || name.includes("lomo") || name.includes("bife"))
        return isPlataDelDia ? [...MOCK_VARIANTS.Milanesa, bebidaGroup] : MOCK_VARIANTS.Milanesa;
    if (name.includes("hamburguesa") || name.includes("burger"))
        return isPlataDelDia ? [...MOCK_VARIANTS.Hamburguesa, bebidaGroup] : MOCK_VARIANTS.Hamburguesa;
    if (name.includes("pizza")) return isPlataDelDia ? [...MOCK_VARIANTS.Pizza, bebidaGroup] : MOCK_VARIANTS.Pizza;
    if (
        name.includes("sorrentinos") ||
        name.includes("ravioles") ||
        name.includes("noquis") ||
        name.includes("ñoquis") ||
        name.includes("tallarines") ||
        name.includes("spaghetti")
    )
        return isPlataDelDia ? [...MOCK_VARIANTS.Pasta, bebidaGroup] : MOCK_VARIANTS.Pasta;
    if (name.includes("filet")) return isPlataDelDia ? [...MOCK_VARIANTS.Filet, bebidaGroup] : MOCK_VARIANTS.Filet;
    if (name.includes("guarnición") || name.includes("guarnicion") || name.includes("pechuga") || name.includes("patamuslo"))
        return isPlataDelDia ? [...MOCK_VARIANTS.Guarnicion, bebidaGroup] : MOCK_VARIANTS.Guarnicion;
    if (isPlataDelDia) return [bebidaGroup];
    return [];
}

const EMPTY_CHECKOUT: CheckoutInfo = {
    name: "",
    phone: "",
    address: "",
    type: "delivery",
};

export function VariantSelector({ product, isOpen, onClose, onAddToOrder: _onAddToOrder, onAddAndCheckout }: VariantSelectorProps) {
    const [selections, setSelections] = useState<Record<string, VariantOption[]>>({});
    const [quantitySelections, setQuantitySelections] = useState<Record<string, Record<string, number>>>({});
    const [observations, setObservations] = useState("");
    const [checkoutInfo, setCheckoutInfo] = useState<CheckoutInfo>(EMPTY_CHECKOUT);
    const [errors, setErrors] = useState<Record<string, string>>({});

    useEffect(() => {
        if (!isOpen || !product?.id) return;
        setSelections({});
        setQuantitySelections({});
        setObservations("");
        setCheckoutInfo(EMPTY_CHECKOUT);
        setErrors({});
    }, [isOpen, product?.id]);

    const variantGroups = useMemo(() => (isOpen && product ? getVariantsForProduct(product) : []), [isOpen, product]);

    const adjustQuantity = (group: VariantGroup, optionName: string, delta: number) => {
        if (group.selectionMode !== "quantity") return;
        setQuantitySelections((prev) => {
            const m = { ...(prev[group.id] || {}) };
            const cur = m[optionName] || 0;
            const next = Math.max(0, cur + delta);
            const othersSum = Object.entries(m).reduce((s, [k, v]) => s + (k === optionName ? 0 : v), 0);
            const newSum = othersSum + next;
            if (delta > 0 && newSum > group.max) return prev;
            if (next === 0) {
                delete m[optionName];
                return { ...prev, [group.id]: m };
            }
            return { ...prev, [group.id]: { ...m, [optionName]: next } };
        });
    };

    const toggleOption = (groupId: string, option: VariantOption, group: VariantGroup) => {
        setSelections((prev) => {
            const current = prev[groupId] || [];
            const isSelected = current.some((o) => o.name === option.name);
            if (isSelected) return { ...prev, [groupId]: current.filter((o) => o.name !== option.name) };
            if (group.max === 1) return { ...prev, [groupId]: [option] };
            if (current.length < group.max) return { ...prev, [groupId]: [...current, option] };
            return prev;
        });
    };

    const isGroupSatisfied = (group: VariantGroup) => {
        if (group.selectionMode === "quantity") return sumGroupQuantities(group.id, quantitySelections) === group.max;
        return (selections[group.id] || []).length >= group.min;
    };

    const canSubmit = variantGroups.length === 0 || variantGroups.every((g) => isGroupSatisfied(g));

    const previewVariants = useMemo(
        () => buildSelectedVariants(variantGroups, selections, quantitySelections),
        [variantGroups, selections, quantitySelections]
    );

    const totalExtra = useMemo(() => previewVariants.reduce((acc, opt) => acc + (opt.price || 0), 0), [previewVariants]);

    const reset = () => {
        setSelections({});
        setQuantitySelections({});
        setObservations("");
        setCheckoutInfo(EMPTY_CHECKOUT);
        setErrors({});
    };

    const validateAndCheckout = () => {
        if (!canSubmit || !onAddAndCheckout) return;
        const e: Record<string, string> = {};
        if (!checkoutInfo.name.trim()) e.name = "Ingresá tu nombre";
        if (!checkoutInfo.phone.trim()) e.phone = "Ingresá tu teléfono";
        if (checkoutInfo.type === "delivery" && !checkoutInfo.address.trim()) e.address = "Ingresá la dirección";
        setErrors(e);
        if (Object.keys(e).length > 0) return;
        onAddAndCheckout(product, previewVariants, observations.trim(), checkoutInfo);
        reset();
    };

    const ci = checkoutInfo;
    const setCi = (patch: Partial<CheckoutInfo>) => setCheckoutInfo((prev) => ({ ...prev, ...patch }));

    if (!isOpen || !product) return null;

    return (
        <div className="fixed inset-0 z-[200] bg-black/60 flex items-end sm:items-center justify-center animate-in fade-in duration-200">
            <div className="bg-background-primary-default rounded-t-3xl sm:rounded-2xl w-full sm:max-w-lg max-h-[95vh] flex flex-col shadow-dropdown overflow-hidden">
                <div className="px-5 pt-5 pb-4 border-b border-border-table flex justify-between items-start">
                    <div>
                        <h2 className="text-xl font-semibold text-text-primary leading-tight">{product.name}</h2>
                        <p className="text-text-secondary text-sm mt-0.5">
                            {onAddAndCheckout ? "Personalizá y elegí cómo recibir" : "Personalizá tu pedido"}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => {
                            reset();
                            onClose();
                        }}
                        className="p-2 bg-background-secondary-default rounded-full text-text-secondary hover:text-text-primary shrink-0 ml-3"
                    >
                        <IconX size={20} />
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
                    {variantGroups.map((group) => (
                        <div key={group.id}>
                            <div className="flex items-center justify-between mb-3 gap-2">
                                <h3 className="font-semibold text-text-primary text-sm flex items-center gap-2">
                                    {group.name}
                                    {isGroupSatisfied(group) && <IconCheck size={15} className="text-green-500 shrink-0" strokeWidth={3} />}
                                </h3>
                                <span className="text-xs font-semibold bg-background-secondary-default text-text-secondary px-2 py-0.5 rounded-md shrink-0">
                                    {group.selectionMode === "quantity"
                                        ? `${sumGroupQuantities(group.id, quantitySelections)} / ${group.max}`
                                        : group.max === 1
                                          ? "Elegí 1"
                                          : `Hasta ${group.max}`}
                                </span>
                            </div>

                            {group.selectionMode === "quantity" ? (
                                <div className="rounded-xl border-2 border-border-table overflow-hidden divide-y divide-border-table">
                                    {group.options.map((option) => {
                                        const count = (quantitySelections[group.id] || {})[option.name] || 0;
                                        return (
                                            <div
                                                key={option.name}
                                                className="flex items-center justify-between gap-3 px-3 py-2.5 bg-background-secondary-default/80"
                                            >
                                                <div className="min-w-0">
                                                    <span className="font-semibold text-sm text-text-primary block">{option.name}</span>
                                                    {option.price ? (
                                                        <span className="text-xs text-text-secondary">+${option.price.toLocaleString('es-AR')} c/u</span>
                                                    ) : null}
                                                </div>
                                                <div className="flex items-center gap-2 shrink-0">
                                                    <button
                                                        type="button"
                                                        aria-label={`Menos ${option.name}`}
                                                        onClick={() => adjustQuantity(group, option.name, -1)}
                                                        className="w-9 h-9 rounded-lg bg-background-primary-default border-2 border-border-table flex items-center justify-center text-text-secondary hover:border-bloom-300 active:scale-95 transition-all disabled:opacity-40"
                                                        disabled={count <= 0}
                                                    >
                                                        <IconMinus size={16} strokeWidth={2.5} />
                                                    </button>
                                                    <span className="w-7 text-center font-semibold text-text-primary tabular-nums">{count}</span>
                                                    <button
                                                        type="button"
                                                        aria-label={`Más ${option.name}`}
                                                        onClick={() => adjustQuantity(group, option.name, 1)}
                                                        className="w-9 h-9 rounded-lg bg-bloom-600 border-2 border-bloom-600 flex items-center justify-center text-white hover:bg-bloom-700 active:scale-95 transition-all disabled:opacity-40"
                                                        disabled={sumGroupQuantities(group.id, quantitySelections) >= group.max}
                                                    >
                                                        <IconPlus size={16} strokeWidth={2.5} />
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div className="grid grid-cols-2 gap-2">
                                    {group.options.map((option) => {
                                        const isSelected = (selections[group.id] || []).some((o) => o.name === option.name);
                                        return (
                                            <button
                                                key={option.name}
                                                type="button"
                                                onClick={() => toggleOption(group.id, option, group)}
                                                className={`p-3 rounded-xl border-2 text-left text-sm transition-all flex justify-between items-center relative overflow-hidden ${isSelected ? "border-bloom-500 bg-bloom-50 text-bloom-700" : "border-border-table bg-background-secondary-default text-text-secondary hover:border-bloom-200"}`}
                                            >
                                                {isSelected && <div className="absolute left-0 top-0 bottom-0 w-1 bg-bloom-500" />}
                                                <span className="font-semibold">{option.name}</span>
                                                {option.price ? <span className="text-xs text-text-secondary">+${option.price.toLocaleString('es-AR')}</span> : null}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    ))}

                    <div>
                        <h3 className="font-semibold text-text-secondary text-sm mb-2">
                            📝 Observaciones <span className="text-text-tertiary font-normal normal-case">(opcional)</span>
                        </h3>
                        <textarea
                            value={observations}
                            onChange={(e) => setObservations(e.target.value)}
                            placeholder="Ej: sin cebolla, bien cocido, sin sal…"
                            rows={2}
                            className="w-full border-2 border-border-table rounded-xl px-4 py-3 text-text-primary placeholder:text-text-tertiary focus:outline-none focus:border-bloom-300 resize-none text-sm font-medium"
                        />
                    </div>

                    {onAddAndCheckout && (
                        <div className="space-y-4 border-t border-border-table pt-4">
                            <h3 className="font-semibold text-text-primary text-sm ">¿Cómo recibís el pedido?</h3>

                            <div className="grid grid-cols-2 gap-2">
                                {[
                                    { id: "delivery" as const, label: "🛵 Delivery" },
                                    { id: "retiro" as const, label: "🏃 Retiro en local" },
                                ].map((t) => (
                                    <button
                                        key={t.id}
                                        type="button"
                                        onClick={() => setCi({ type: t.id })}
                                        className={`py-2.5 rounded-xl font-semibold text-xs transition-all ${ci.type === t.id ? "bg-bloom-600 text-white shadow-md" : "bg-background-secondary-default text-text-secondary"}`}
                                    >
                                        {t.label}
                                    </button>
                                ))}
                            </div>

                            <a
                                href={PEDIDOS_YA_BLOOM_URL}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex w-full items-center justify-center gap-2 rounded-xl bg-bloom-600 py-3 text-center text-xs font-semibold text-white shadow-md transition-opacity hover:opacity-95"
                            >
                                A más de 250 m — pedí en PedidosYa
                            </a>

                            <input
                                type="text"
                                placeholder="Nombre completo *"
                                value={ci.name}
                                onChange={(e) => setCi({ name: e.target.value })}
                                className={`w-full px-4 py-3 rounded-xl border text-sm font-medium outline-none transition-all ${errors.name ? "border-red-400 bg-red-50" : "border-border-table focus:border-bloom-400"}`}
                            />
                            {errors.name && <p className="text-red-500 text-xs -mt-2">{errors.name}</p>}

                            <input
                                type="tel"
                                placeholder="Teléfono / WhatsApp *"
                                value={ci.phone}
                                onChange={(e) => setCi({ phone: e.target.value })}
                                className={`w-full px-4 py-3 rounded-xl border text-sm font-medium outline-none transition-all ${errors.phone ? "border-red-400 bg-red-50" : "border-border-table focus:border-bloom-400"}`}
                            />
                            {errors.phone && <p className="text-red-500 text-xs -mt-2">{errors.phone}</p>}

                            {ci.type === "delivery" && (
                                <div>
                                    <input
                                        type="text"
                                        placeholder="Dirección de entrega *"
                                        value={ci.address}
                                        onChange={(e) => setCi({ address: e.target.value })}
                                        className={`w-full px-4 py-3 rounded-xl border text-sm font-medium outline-none transition-all ${errors.address ? "border-red-400 bg-red-50" : "border-border-table focus:border-bloom-400"}`}
                                    />
                                    {errors.address && <p className="text-red-500 text-xs mt-1">{errors.address}</p>}
                                </div>
                            )}
                        </div>
                    )}
                </div>

                <div className="px-5 pb-5 pt-4 border-t border-border-table bg-background-primary-default space-y-2">
                    {totalExtra > 0 && (
                        <div className="flex justify-between text-sm px-1 mb-1">
                            <span className="text-text-secondary font-medium">Extra</span>
                            <span className="font-semibold text-bloom-600">+${totalExtra.toLocaleString('es-AR')}</span>
                        </div>
                    )}

                    {!canSubmit ? (
                        <div className="w-full py-3.5 rounded-xl text-center text-sm font-semibold bg-background-secondary-default text-text-secondary">
                            Completá las opciones para continuar
                        </div>
                    ) : (
                        <>
                            {onAddAndCheckout && (
                                <Button
                                    type="button"
                                    onClick={validateAndCheckout}
                                    variant="primary" size="large" className="w-full"
                                >
                                    ✓ Confirmar Pedido
                                </Button>
                            )}
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
