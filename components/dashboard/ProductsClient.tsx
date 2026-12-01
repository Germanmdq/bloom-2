"use client";
import { formatARS } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { List, PageHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { Field, Input, Select } from "@/components/ui/field";
import { ProductImage } from "@/components/ui/product-image";
import { Sheet } from "@/components/ui/sheet";
import { useState, useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import { IconChevronRight, IconEdit, IconPlus, IconTag, IconTrash } from "@tabler/icons-react";

function formatName(name: string): string {
    if (!name) return "";
    return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
}

interface ProductsClientProps {
    initialProducts: any[];
    initialCategories: any[];
    rawProducts?: any[];
}

export default function ProductsClient({ initialProducts, initialCategories, rawProducts = [] }: ProductsClientProps) {
    const [products, setProducts] = useState<any[]>(initialProducts);
    const [categories, setCategories] = useState<any[]>(initialCategories);
    const [loading, setLoading] = useState(false);
    const [searchTerm, setSearchTerm] = useState("");
    const [isEditing, setIsEditing] = useState(false);
    const [isQuickPricing, setIsQuickPricing] = useState(false);
    const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
    const [currentProduct, setCurrentProduct] = useState<any>({
        id: "", name: "", description: "", price: "", category_id: "", raw_product_id: ""
    });
    const [isAddingCategory, setIsAddingCategory] = useState(false);
    const [newCategoryName, setNewCategoryName] = useState("");
    const [saveError, setSaveError] = useState<string | null>(null);

    const supabase = createClient();

    useEffect(() => {
        const handleEscape = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                if (isAddingCategory) setIsAddingCategory(false);
                else if (isEditing) setIsEditing(false);
                else if (selectedCategory) setSelectedCategory(null);
            }
        };
        window.addEventListener('keydown', handleEscape);
        return () => window.removeEventListener('keydown', handleEscape);
    }, [isAddingCategory, isEditing, selectedCategory]);

    async function fetchData() {
        const [{ data: catData }, { data: prodData }] = await Promise.all([
            supabase.from('categories').select('*'),
            supabase.from('products').select('*, categories(name)'),
        ]);
        if (catData) setCategories(catData);
        if (prodData) setProducts(prodData);
    }

    async function handleSave(e: React.FormEvent) {
        e.preventDefault();
        setLoading(true);
        setSaveError(null);
        const productData = {
            name: currentProduct.name,
            description: currentProduct.description,
            price: parseFloat(currentProduct.price),
            category_id: currentProduct.category_id,
            raw_product_id: currentProduct.raw_product_id || null,
        };
        const { error } = currentProduct.id
            ? await supabase.from('products').update(productData).eq('id', currentProduct.id)
            : await supabase.from('products').insert([productData]);
        if (error) {
            setSaveError(error.message);
            setLoading(false);
            return;
        }
        setIsEditing(false);
        await fetchData();
        setLoading(false);
    }

    async function handleDelete(id: string) {
        if (!confirm('¿Eliminar este producto?')) return;
        const { error } = await supabase.from('products').delete().eq('id', id);
        if (error) { alert('Error al eliminar: ' + error.message); return; }
        await fetchData();
    }

    async function handleUpdatePrice(id: string, newPrice: string) {
        const price = parseFloat(newPrice);
        if (isNaN(price)) return;
        setProducts(products.map(p => p.id === id ? { ...p, price } : p));
        await supabase.from('products').update({ price }).eq('id', id);
    }

    async function handleAddCategory() {
        if (!newCategoryName.trim()) return;
        const { data } = await supabase.from('categories').insert([{ name: newCategoryName }]).select().single();
        if (data) {
            setCategories([...categories, data]);
            setIsAddingCategory(false);
            setNewCategoryName("");
        }
    }

    const filteredProducts = products.filter(p =>
        p.name.toLowerCase().includes(searchTerm.toLowerCase())
    );

    const productsByCategory = filteredProducts.reduce((acc: any, product) => {
        const catName = product.categories?.name || "Otros";
        if (!acc[catName]) acc[catName] = [];
        acc[catName].push(product);
        return acc;
    }, {});

    const categoryGridItems = categories.map(cat => ({
        name: cat.name,
        count: productsByCategory[cat.name]?.length || 0,
        id: cat.id
    })).filter(c => c.count > 0);

    const cerrarEdicion = () => { setIsEditing(false); setSaveError(null); };

    return (
        <div>
            <PageHeader title="Productos" description="Precios, fotos y categorías de la carta">
                <Button size="sm" variant="soft" onClick={() => setIsAddingCategory(true)}><IconTag size={22} /> Nueva categoría</Button>
                <Button
                    size="sm"
                    onClick={() => {
                        setCurrentProduct({ id: "", name: "", description: "", price: "", category_id: categories[0]?.id });
                        setIsEditing(true);
                    }}
                >
                    <IconPlus size={22} /> Nuevo producto
                </Button>
            </PageHeader>

            <List>
                {categoryGridItems.map((category) => (
                    <li key={category.id}>
                        <button onClick={() => setSelectedCategory(category.name)} className="flex min-h-16 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-sunken">
                            <span className="min-w-0 break-words text-xl font-bold">{formatName(category.name)}</span>
                            <span className="flex shrink-0 items-center gap-2 text-base text-ink-soft">
                                {category.count} {category.count === 1 ? "producto" : "productos"} <IconChevronRight size={22} />
                            </span>
                        </button>
                    </li>
                ))}
            </List>

            <Sheet
                open={Boolean(selectedCategory) && !isEditing}
                onClose={() => { setSelectedCategory(null); setIsQuickPricing(false); }}
                title={selectedCategory ? formatName(selectedCategory) : "Categoría"}
                className="sm:max-w-5xl"
                footer={
                    <Button block variant={isQuickPricing ? "primary" : "outline"} aria-pressed={isQuickPricing} onClick={() => setIsQuickPricing(!isQuickPricing)}>
                        {isQuickPricing ? "Terminar de editar precios" : "Editar precios"}
                    </Button>
                }
            >
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {(selectedCategory ? productsByCategory[selectedCategory] : [])?.map((product: any) => (
                        <article key={product.id} className="flex flex-col overflow-hidden rounded-card border border-line">
                            <ProductImage src={product.image_url} name={formatName(product.name)} sizes="(min-width: 1024px) 320px, (min-width: 640px) 50vw, 100vw" className="aspect-[16/9] w-full" />
                            <div className="flex flex-1 flex-col gap-2 p-4">
                                <h3 className="break-words text-xl font-bold leading-tight">{formatName(product.name)}</h3>
                                {isQuickPricing ? (
                                    <Field label="Precio">
                                        <Input type="number" inputMode="numeric" defaultValue={product.price} onBlur={(e) => handleUpdatePrice(product.id, e.target.value)} />
                                    </Field>
                                ) : (
                                    <p className="text-xl font-bold tabular-nums text-brand">{formatARS(product.price)}</p>
                                )}
                                {product.description && <p className="line-clamp-2 text-base text-ink-soft">{product.description}</p>}
                                <p className="text-base text-ink-soft">{product.total_vendidos || 0} vendidos</p>
                                <div className="mt-auto grid grid-cols-2 gap-2 pt-1">
                                    <Button
                                        size="sm"
                                        variant="soft"
                                        onClick={() => {
                                            setCurrentProduct({ ...product, price: String(product.price), raw_product_id: product.raw_product_id || "" });
                                            setIsEditing(true);
                                        }}
                                    >
                                        <IconEdit size={20} /> Editar
                                    </Button>
                                    <Button size="sm" variant="danger-soft" onClick={() => handleDelete(product.id)}><IconTrash size={20} /> Borrar</Button>
                                </div>
                            </div>
                        </article>
                    ))}
                </div>
            </Sheet>

            <Sheet open={isEditing} onClose={cerrarEdicion} title={currentProduct.id ? "Editar producto" : "Nuevo producto"}>
                <form onSubmit={handleSave} className="space-y-4">
                    <Field label="Nombre"><Input required value={currentProduct.name} onChange={e => setCurrentProduct({ ...currentProduct, name: e.target.value })} /></Field>
                    <Field label="Descripción"><Input value={currentProduct.description} onChange={e => setCurrentProduct({ ...currentProduct, description: e.target.value })} /></Field>
                    <Field label="Precio"><Input type="number" inputMode="numeric" required value={currentProduct.price} onChange={e => setCurrentProduct({ ...currentProduct, price: e.target.value })} /></Field>
                    <Field label="Categoría">
                        <Select value={currentProduct.category_id} onChange={e => setCurrentProduct({ ...currentProduct, category_id: e.target.value })}>
                            {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </Select>
                    </Field>
                    <Field label="Descontar stock de">
                        <Select value={currentProduct.raw_product_id || ""} onChange={e => setCurrentProduct({ ...currentProduct, raw_product_id: e.target.value })}>
                            <option value="">No descuenta stock</option>
                            {rawProducts.map((rp: any) => <option key={rp.id} value={rp.id}>{rp.name} (hay {rp.current_stock} {rp.unit})</option>)}
                        </Select>
                    </Field>
                    {saveError && <Alert tone="bad">{saveError}</Alert>}
                    <Button type="submit" block loading={loading}>Guardar producto</Button>
                </form>
            </Sheet>

            <Sheet open={isAddingCategory} onClose={() => setIsAddingCategory(false)} title="Nueva categoría">
                <div className="space-y-4">
                    <Field label="Nombre"><Input value={newCategoryName} onChange={e => setNewCategoryName(e.target.value)} /></Field>
                    <Button block onClick={handleAddCategory}>Guardar categoría</Button>
                </div>
            </Sheet>
        </div>
    );
}
