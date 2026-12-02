"use client";

import { InputBase } from "@/components/base/input/input";
import { Button } from "@/components/base/buttons/button";
import { NativeSelect } from "@/components/base/select/native-select";
import { useState, FormEvent } from "react";
import { motion } from "framer-motion";
import { IconTag, IconCurrencyDollar, IconPhoto as IconPhoto, IconCheck } from "@tabler/icons-react";

interface Category {
    id: string;
    name: string;
}

interface ProductFormData {
    id: string;
    name: string;
    description: string;
    price: string;
    category_id: string;
    image_url: string;
}

interface ProductFormModalProps {
    product: ProductFormData;
    categories: Category[];
    loading: boolean;
    onChange: (updated: ProductFormData) => void;
    onSave: (e: FormEvent) => void;
    onAddCategory: (name: string) => Promise<Category | null>;
    onClose: () => void;
}

export function ProductFormModal({ product, categories, loading, onChange, onSave, onAddCategory, onClose }: ProductFormModalProps) {
    const [isAddingCategory, setIsAddingCategory] = useState(false);
    const [newCategoryName, setNewCategoryName] = useState("");

    const handleAddCategory = async () => {
        if (!newCategoryName.trim()) return;
        const created = await onAddCategory(newCategoryName.trim());
        if (created) onChange({ ...product, category_id: created.id });
        setIsAddingCategory(false);
        setNewCategoryName("");
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 bg-black/20 "
                onClick={onClose}
            />
            <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 20 }}
                className="relative bg-white/90 backdrop-blur-3xl p-10 rounded-2xl border border-white/40 shadow-dropdown w-full max-w-2xl overflow-y-auto max-h-[90vh]"
            >
                <h3 className="text-4xl font-semibold text-text-primary mb-10 tracking-tight">
                    {product.id ? "Editar Producto" : "Nuevo Producto"}
                </h3>

                <form onSubmit={onSave} className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    <div className="space-y-6">
                        <div>
                            <label className="block text-xs font-semibold text-text-secondary mb-3 ml-1">Nombre</label>
                            <div className="relative">
                                <IconTag className="pointer-events-none absolute z-10 left-4 top-1/2 -translate-y-1/2 text-text-tertiary" size={18} />
                                <InputBase
                                    type="text" required
                                    value={product.name}
                                    onChange={e => onChange({ ...product, name: e.target.value })}
                                    size="large" fieldClassName="w-full pl-12"
                                    placeholder="Ej: Flat White"
                                />
                            </div>
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-text-secondary mb-3 ml-1">Precio</label>
                            <div className="relative">
                                <IconCurrencyDollar className="pointer-events-none absolute z-10 left-4 top-1/2 -translate-y-1/2 text-text-tertiary" size={18} />
                                <InputBase
                                    type="number" step="0.01" required
                                    value={product.price}
                                    onChange={e => onChange({ ...product, price: e.target.value })}
                                    size="large" fieldClassName="w-full pl-12"
                                    placeholder="0.00"
                                />
                            </div>
                        </div>
                        <div>
                            <div className="flex justify-between items-center mb-3 ml-1">
                                <label className="text-xs font-semibold text-text-secondary ">Categoría</label>
                                <Button
                                    type="button"
                                    onClick={() => setIsAddingCategory(!isAddingCategory)}
                                    variant="primary" size="large"
                                >
                                    {isAddingCategory ? "Cancelar" : "+ Nueva"}
                                </Button>
                            </div>
                            {isAddingCategory ? (
                                <div className="flex gap-2">
                                    <InputBase
                                        type="text"
                                        value={newCategoryName}
                                        onChange={e => setNewCategoryName(e.target.value)}
                                        size="large" fieldClassName="flex-1"
                                        placeholder="Nombre de categoría..."
                                        autoFocus
                                    />
                                    <Button
                                        type="button"
                                        onClick={handleAddCategory}
                                        variant="primary" size="large"
                                    >
                                        <IconCheck size={18} />
                                    </Button>
                                </div>
                            ) : (
                                <NativeSelect
                                    required
                                    value={product.category_id}
                                    onChange={e => onChange({ ...product, category_id: e.target.value })}
                                    className="w-full"
                                >
                                    <option value="" disabled>Seleccionar...</option>
                                    {categories.map(cat => (
                                        <option key={cat.id} value={cat.id}>{cat.name}</option>
                                    ))}
                                </NativeSelect>
                            )}
                        </div>
                    </div>

                    <div className="space-y-6">
                        <div>
                            <label className="block text-xs font-semibold text-text-secondary mb-3 ml-1">Imagen URL</label>
                            <div className="relative">
                                <IconPhoto className="pointer-events-none absolute z-10 left-4 top-1/2 -translate-y-1/2 text-text-tertiary" size={18} />
                                <InputBase
                                    type="text"
                                    value={product.image_url}
                                    onChange={e => onChange({ ...product, image_url: e.target.value })}
                                    size="large" fieldClassName="w-full pl-12"
                                    placeholder="https://..."
                                />
                            </div>
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-text-secondary mb-3 ml-1">Descripción</label>
                            <textarea
                                rows={4}
                                value={product.description}
                                onChange={e => onChange({ ...product, description: e.target.value })}
                                className="w-full bg-white/60 border border-black/5 rounded-2xl px-5 py-4 focus:ring-4 focus:ring-black/5 outline-none transition-all resize-none font-medium"
                                placeholder="Detalles del producto..."
                            />
                        </div>
                    </div>

                    <div className="md:col-span-2 flex gap-4 pt-6">
                        <Button
                            type="button"
                            onClick={onClose}
                            variant="secondary" size="large" className="flex-1"
                        >
                            Descartar
                        </Button>
                        <Button
                            type="submit"
                            disabled={loading}
                            variant="primary" size="large" className="flex-[2]"
                        >
                            {loading ? "Guardando..." : "Guardar Producto"}
                        </Button>
                    </div>
                </form>
            </motion.div>
        </div>
    );
}
