"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { DashboardShell } from "../components/dashboard-shell";
import { apiRequest } from "../components/api-client";
import { usePersistedState } from "../components/use-persisted-state";

type MenuItem = { id: string; name: string; category: string; price: number; status: "Published" | "Draft"; description: string; ingredients: string; allergens: string };
type ApiMenuItem = Omit<MenuItem, "id"> & { id: number };
const initialItems: MenuItem[] = [
  { id: "dish-1", name: "Slow-cooked chicken curry", category: "Curries", price: 12.5, status: "Published", description: "Slow-cooked with a gentle blend of spices.", ingredients: "Chicken, onion, ginger, garlic", allergens: "" },
  { id: "dish-2", name: "Garden vegetable thali", category: "Vegetarian", price: 10, status: "Published", description: "A balanced plate of seasonal vegetables and rice.", ingredients: "Seasonal vegetables, rice, lentils", allergens: "" },
  { id: "dish-3", name: "Homestyle rice & dhal", category: "Comfort food", price: 8.75, status: "Draft", description: "Everyday rice and slow-simmered dhal.", ingredients: "Rice, lentils, turmeric", allergens: "" },
];
const money = (amount: number) => `৳${amount.toFixed(2)}`;
const fromApi = (item: ApiMenuItem): MenuItem => ({ id: String(item.id), name: item.name, category: item.category, price: Number(item.price), status: item.status, description: item.description, ingredients: item.ingredients, allergens: item.allergens });
const toApi = (item: MenuItem) => ({ name: item.name, category: item.category, price: item.price, status: item.status, description: item.description, ingredients: item.ingredients, allergens: item.allergens });

export default function FoodMenusPage() {
  const [items, setItems, storageReady] = usePersistedState<MenuItem[]>("home-food.menu-items", initialItems);
  const [search, setSearch] = useState("");
  const [formItem, setFormItem] = useState<MenuItem | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const visibleItems = useMemo(() => { const query = search.trim().toLowerCase(); return items.filter((item) => `${item.name} ${item.category} ${item.ingredients}`.toLowerCase().includes(query)); }, [items, search]);
  const publishedCount = items.filter((item) => item.status === "Published").length;

  useEffect(() => {
    if (!storageReady) return;
    let active = true;
    void apiRequest<ApiMenuItem[]>("/foods/").then((remote) => {
      if (active && remote?.length) setItems(remote.map(fromApi));
    });
    return () => { active = false; };
  }, [storageReady, setItems]);

  async function syncItem(next: MenuItem, existingId: string | undefined, currentItems: MenuItem[]) {
    const remote = await apiRequest<ApiMenuItem[]>("/foods/");
    if (remote === null) return;
    if (!remote.length) {
      const localRows = existingId ? currentItems.map((item) => item.id === existingId ? next : item) : [...currentItems, next];
      const saved = await Promise.all(localRows.map((item) => apiRequest<ApiMenuItem>("/foods/", { method: "POST", body: JSON.stringify(toApi(item)) })));
      if (saved.every((item): item is ApiMenuItem => item !== null)) setItems(saved.map(fromApi));
      return;
    }
    const match = remote.find((item) => String(item.id) === next.id) ?? remote.find((item) => item.name === next.name);
    const saved = await apiRequest<ApiMenuItem>(match ? `/foods/${match.id}/` : "/foods/", { method: match ? "PATCH" : "POST", body: JSON.stringify(toApi(next)) });
    if (saved) setItems((current) => current.map((item) => item.id === next.id ? fromApi(saved) : item));
  }

  function saveItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const next: MenuItem = { id: formItem?.id ?? `dish-${Date.now()}`, name: String(form.get("name") ?? "").trim(), category: String(form.get("category") ?? "").trim() || "Other", price: Number(form.get("price")), status: form.get("status") === "Draft" ? "Draft" : "Published", description: String(form.get("description") ?? "").trim(), ingredients: String(form.get("ingredients") ?? "").trim(), allergens: String(form.get("allergens") ?? "").trim() };
    if (!next.name || !Number.isFinite(next.price) || next.price < 0) return;
    setItems((current) => formItem ? current.map((item) => item.id === formItem.id ? next : item) : [...current, next]);
    void syncItem(next, formItem?.id, items);
    setFormItem(null); setIsCreating(false);
  }

  return <DashboardShell active="food" searchPlaceholder="Search food & menus..." searchValue={search} onSearch={setSearch} actionLabel="Add food" onAction={() => setIsCreating(true)}>
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="text-[34px] font-bold leading-tight tracking-tight text-[#252923]">Food &amp; menus</h1><p className="mt-1 text-[14px] text-[#858981]">Create, publish, pause, and edit customer-facing dishes.</p></div><p className="pt-1 text-[13px] text-[#858981]">Thursday, 16 May</p></div>
    <section className="mt-8 rounded-[18px] border border-[#e3e6df] bg-white p-5 md:p-7">
      <div className="mb-5 flex flex-wrap items-center gap-3"><span className="inline-flex items-center gap-2 rounded-full bg-[#edf2e8] px-3 py-2 text-[12px] font-semibold text-[#45633e]"><span className="h-2 w-2 rounded-full bg-[#527447]"/>{publishedCount} live dishes</span><span className="inline-flex items-center gap-2 rounded-full bg-[#f1f1ed] px-3 py-2 text-[12px] font-semibold text-[#64675f]"><span className="h-2 w-2 rounded-full bg-[#777a72]"/>{items.length} total</span><button type="button" onClick={() => setIsCreating(true)} className="ml-auto rounded-xl bg-[#587c48] px-5 py-3.5 text-[14px] font-semibold text-white hover:bg-[#486a3d]">＋ Add food</button></div>
      <div className="overflow-x-auto"><div className="min-w-[760px]"><div className="grid grid-cols-[2.1fr_1.1fr_.8fr_.9fr_.9fr] rounded-lg bg-[#f4f5f1] px-4 py-4 text-[10px] font-semibold uppercase tracking-wide text-[#81857c]"><span>Dish</span><span>Category</span><span>Price</span><span>Status</span><span>Actions</span></div>
        {visibleItems.map((item) => <div key={item.id} className="grid min-h-[100px] grid-cols-[2.1fr_1.1fr_.8fr_.9fr_.9fr] items-center border-b border-[#e8eae5] px-4 py-4 text-[13px] last:border-b-0"><div className="pr-4"><p className="font-semibold text-[#292e27]">{item.name}</p><p className="mt-1 line-clamp-1 text-[11px] text-[#858981]">Nutrition and ingredients available</p></div><span className="text-[#4f544d]">{item.category}</span><span className="font-semibold">{money(item.price)}</span><span><span className={`inline-flex items-center gap-2 rounded-full px-3 py-2 text-[11px] font-semibold ${item.status === "Published" ? "bg-[#edf2e8] text-[#45633e]" : "bg-[#fbefeb] text-[#a35b4b]"}`}><span className={`h-2 w-2 rounded-full ${item.status === "Published" ? "bg-[#527447]" : "bg-[#b76b58]"}`}/>{item.status}</span></span><div className="flex flex-col items-start gap-2"><button type="button" onClick={() => setFormItem(item)} className="px-1 text-[12px] font-semibold text-[#526f45] hover:underline">Edit</button><button type="button" onClick={() => { const updated = { ...item, status: item.status === "Published" ? "Draft" as const : "Published" as const }; const nextItems = items.map((row) => row.id === item.id ? updated : row); setItems(nextItems); void syncItem(updated, item.id, items); }} className="px-1 text-[12px] font-semibold text-[#526f45] hover:underline">{item.status === "Published" ? "Pause" : "Publish"}</button></div></div>)}
        {!visibleItems.length && <div className="py-14 text-center text-sm text-[#858981]">No dishes match your search.</div>}</div></div>
    </section>
    {(isCreating || formItem) && <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16251c]/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) { setIsCreating(false); setFormItem(null); } }}><form onSubmit={saveItem} className="max-h-[92vh] w-full max-w-[600px] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl md:p-8"><div className="flex items-start justify-between gap-4"><div><h2 className="text-2xl font-bold">{formItem ? "Edit dish" : "Add a dish"}</h2><p className="mt-1 text-sm text-[#858981]">Add the details customers need to choose confidently.</p></div><button type="button" aria-label="Close" onClick={() => { setIsCreating(false); setFormItem(null); }} className="text-2xl leading-none text-[#858981]">×</button></div><div className="mt-6 grid gap-4 sm:grid-cols-2">
      <label className="text-sm font-medium sm:col-span-2">Dish name<input name="name" required defaultValue={formItem?.name} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium">Category<input name="category" required defaultValue={formItem?.category} placeholder="Curries" className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium">Price (BDT)<input name="price" type="number" min="0" step="0.01" required defaultValue={formItem?.price} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium sm:col-span-2">Description<textarea name="description" rows={2} defaultValue={formItem?.description} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium">Ingredients<input name="ingredients" defaultValue={formItem?.ingredients} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium">Allergens<input name="allergens" defaultValue={formItem?.allergens} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium">Status<select name="status" defaultValue={formItem?.status ?? "Published"} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] bg-white px-3 py-2.5"><option>Published</option><option>Draft</option></select></label></div><div className="mt-7 flex justify-end gap-3"><button type="button" onClick={() => { setIsCreating(false); setFormItem(null); }} className="rounded-lg border border-[#dfe3dc] px-4 py-2.5 text-sm font-semibold">Cancel</button><button type="submit" className="rounded-lg bg-[#587c48] px-5 py-2.5 text-sm font-semibold text-white">Save dish</button></div></form></div>}
  </DashboardShell>;
}
