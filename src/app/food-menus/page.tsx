"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { DashboardShell } from "../components/dashboard-shell";
import { apiRequest } from "../components/api-client";

type MenuItem = { id: string; name: string; category: string; price: number; status: "Published" | "Draft"; description: string; ingredients: string; allergens: string; imageUrl: string; isAvailable: boolean; isFeatured: boolean };
type ApiMenuItem = Omit<MenuItem, "id" | "imageUrl" | "isAvailable" | "isFeatured"> & { id: number; image_url: string; is_available: boolean; is_featured: boolean };
const money = (amount: number) => `৳${amount.toFixed(2)}`;
const fromApi = (item: ApiMenuItem): MenuItem => ({ id: String(item.id), name: item.name, category: item.category, price: Number(item.price), status: item.status, description: item.description, ingredients: item.ingredients, allergens: item.allergens, imageUrl: item.image_url ?? "", isAvailable: item.is_available, isFeatured: item.is_featured });

export default function FoodMenusPage() {
  const [items, setItems] = useState<MenuItem[]>([]);
  const [search, setSearch] = useState("");
  const [formItem, setFormItem] = useState<MenuItem | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const visibleItems = useMemo(() => { const query = search.trim().toLowerCase(); return items.filter((item) => `${item.name} ${item.category} ${item.ingredients}`.toLowerCase().includes(query)); }, [items, search]);
  const publishedCount = items.filter((item) => item.status === "Published").length;

  useEffect(() => {
    let active = true;
    void apiRequest<ApiMenuItem[]>("/foods/").then((remote) => {
      if (!active) return;
      if (remote === null) setError("Could not load your menu from the server.");
      else setItems(remote.map(fromApi));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function saveItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      name: String(form.get("name") ?? "").trim(),
      category: String(form.get("category") ?? "").trim(),
      price: Number(form.get("price")),
      status: form.get("status") === "Draft" ? "Draft" : "Published",
      description: String(form.get("description") ?? "").trim(),
      ingredients: String(form.get("ingredients") ?? "").trim(),
      allergens: String(form.get("allergens") ?? "").trim(),
      image_url: String(form.get("image_url") ?? "").trim(),
      is_available: form.get("is_available") === "on",
      is_featured: form.get("is_featured") === "on",
    };
    if (!payload.name || !payload.category || !Number.isFinite(payload.price) || payload.price < 0) return;
    setSaving(true); setError("");
    const saved = await apiRequest<ApiMenuItem>(formItem ? `/foods/${formItem.id}/` : "/foods/", { method: formItem ? "PATCH" : "POST", body: JSON.stringify(payload) });
    if (!saved) setError("The server could not save this dish. Check the image URL and try again.");
    else {
      const next = fromApi(saved);
      setItems((current) => formItem ? current.map((item) => item.id === next.id ? next : item) : [next, ...current]);
      setFormItem(null); setIsCreating(false);
    }
    setSaving(false);
  }

  async function changeItem(item: MenuItem, changes: Partial<MenuItem>) {
    const next = { ...item, ...changes };
    const saved = await apiRequest<ApiMenuItem>(`/foods/${item.id}/`, { method: "PATCH", body: JSON.stringify({
      name: next.name, category: next.category, price: next.price, status: next.status,
      description: next.description, ingredients: next.ingredients, allergens: next.allergens,
      image_url: next.imageUrl, is_available: next.isAvailable, is_featured: next.isFeatured,
    }) });
    if (saved) setItems((current) => current.map((row) => row.id === item.id ? fromApi(saved) : row));
    else setError("The server could not update this dish.");
  }

  return <DashboardShell active="food" searchPlaceholder="Search food & menus..." searchValue={search} onSearch={setSearch} actionLabel="Add food" onAction={() => { setFormItem(null); setIsCreating(true); }}>
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="text-[34px] font-bold leading-tight tracking-tight text-[#252923]">Food &amp; menus</h1><p className="mt-1 text-[14px] text-[#858981]">Manage the PostgreSQL menu customers can browse.</p></div><p className="pt-1 text-[13px] text-[#858981]">Changes save to your Chef account.</p></div>
    {error && <p role="alert" className="mt-5 rounded-xl border border-[#edd8d1] bg-[#fff8f5] p-4 text-sm text-[#955444]">{error}</p>}
    <section className="mt-8 rounded-[18px] border border-[#e3e6df] bg-white p-5 md:p-7">
      <div className="mb-5 flex flex-wrap items-center gap-3"><span className="rounded-full bg-[#edf2e8] px-3 py-2 text-[12px] font-semibold text-[#45633e]">{publishedCount} published</span><span className="rounded-full bg-[#f1f1ed] px-3 py-2 text-[12px] font-semibold text-[#64675f]">{items.length} total</span><button type="button" onClick={() => { setFormItem(null); setIsCreating(true); }} className="ml-auto rounded-xl bg-[#587c48] px-5 py-3.5 text-[14px] font-semibold text-white hover:bg-[#486a3d]">＋ Add food</button></div>
      <div className="overflow-x-auto"><div className="min-w-[800px]"><div className="grid grid-cols-[2fr_1fr_.7fr_.8fr_1.2fr] rounded-lg bg-[#f4f5f1] px-4 py-4 text-[10px] font-semibold uppercase tracking-wide text-[#81857c]"><span>Dish</span><span>Category</span><span>Price</span><span>Publish</span><span>Availability &amp; actions</span></div>
        {loading && <div className="py-12 text-center text-sm text-[#858981]">Loading menu from the server…</div>}
        {!loading && visibleItems.map((item) => <div key={item.id} className="grid min-h-[100px] grid-cols-[2fr_1fr_.7fr_.8fr_1.2fr] items-center border-b border-[#e8eae5] px-4 py-4 text-[13px] last:border-b-0"><div className="pr-4"><p className="font-semibold text-[#292e27]">{item.name}{item.isFeatured && <span className="ml-2 rounded-full bg-[#fbf2db] px-2 py-1 text-[9px] text-[#90743c]">Featured</span>}</p><p className="mt-1 line-clamp-1 text-[11px] text-[#858981]">{item.ingredients || "Ingredients not provided"}</p></div><span className="text-[#4f544d]">{item.category}</span><span className="font-semibold">{money(item.price)}</span><span className="text-xs">{item.status}</span><div className="flex flex-wrap items-center gap-x-3 gap-y-2"><button type="button" onClick={() => void changeItem(item, { isAvailable: !item.isAvailable })} className="text-[11px] font-semibold text-[#526f45] hover:underline">{item.isAvailable ? "Available" : "Unavailable"}</button><button type="button" onClick={() => setFormItem(item)} className="text-[12px] font-semibold text-[#526f45] hover:underline">Edit</button><button type="button" onClick={() => void changeItem(item, { status: item.status === "Published" ? "Draft" : "Published" })} className="text-[12px] font-semibold text-[#526f45] hover:underline">{item.status === "Published" ? "Pause" : "Publish"}</button></div></div>)}
        {!loading && !visibleItems.length && <div className="py-14 text-center text-sm text-[#858981]">{items.length ? "No dishes match your search." : "Your server menu is empty. Add a food to get started."}</div>}</div></div>
    </section>
    {(isCreating || formItem) && <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16251c]/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) { setIsCreating(false); setFormItem(null); } }}><form onSubmit={saveItem} className="max-h-[92vh] w-full max-w-[600px] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl md:p-8"><div className="flex items-start justify-between gap-4"><div><h2 className="text-2xl font-bold">{formItem ? "Edit dish" : "Add a dish"}</h2><p className="mt-1 text-sm text-[#858981]">Dish details customers can browse.</p></div><button type="button" aria-label="Close" onClick={() => { setIsCreating(false); setFormItem(null); }} className="text-2xl leading-none text-[#858981]">×</button></div><div className="mt-6 grid gap-4 sm:grid-cols-2">
      <label className="text-sm font-medium sm:col-span-2">Dish name<input name="name" required defaultValue={formItem?.name} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium">Category<input name="category" required defaultValue={formItem?.category} placeholder="Curries" className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium">Price (BDT)<input name="price" type="number" min="0" step="0.01" required defaultValue={formItem?.price} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium sm:col-span-2">Description<textarea name="description" rows={2} defaultValue={formItem?.description} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium">Ingredients<input name="ingredients" defaultValue={formItem?.ingredients} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium">Allergens<input name="allergens" defaultValue={formItem?.allergens} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium sm:col-span-2">Image URL (HTTP/HTTPS)<input name="image_url" type="url" defaultValue={formItem?.imageUrl} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium">Publish<select name="status" defaultValue={formItem?.status ?? "Published"} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] bg-white px-3 py-2.5"><option>Published</option><option>Draft</option></select></label><div className="flex flex-col justify-center gap-3 text-sm"><label className="flex items-center gap-2"><input name="is_available" type="checkbox" defaultChecked={formItem?.isAvailable ?? true}/>Available for customers</label><label className="flex items-center gap-2"><input name="is_featured" type="checkbox" defaultChecked={formItem?.isFeatured ?? false}/>Feature on Customer home</label></div></div><div className="mt-7 flex justify-end gap-3"><button type="button" disabled={saving} onClick={() => { setIsCreating(false); setFormItem(null); }} className="rounded-lg border border-[#dfe3dc] px-4 py-2.5 text-sm font-semibold">Cancel</button><button disabled={saving} type="submit" className="rounded-lg bg-[#587c48] px-5 py-2.5 text-sm font-semibold text-white">{saving ? "Saving…" : "Save dish"}</button></div></form></div>}
  </DashboardShell>;
}
