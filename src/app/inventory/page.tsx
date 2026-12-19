"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { DashboardShell } from "@/shared/layouts/dashboard-shell";
import { apiRequest } from "@/shared/api/api-client";
import { usePersistedState } from "../components/use-persisted-state";

type StockItem = { id: string; name: string; note: string; quantity: number; unit: string; lowAt: number; icon: "leaf" | "box" };
type ApiStockItem = { id: number; name: string; note: string; quantity: number; unit: string; low_at: number; item_type: "capacity" | "ingredient" };
const initialItems: StockItem[] = [
  { id: "stock-1", name: "Chicken curry", note: "Daily meal capacity", quantity: 12, unit: "servings available", lowAt: 4, icon: "leaf" },
  { id: "stock-2", name: "Vegetable thali", note: "Daily meal capacity", quantity: 8, unit: "servings available", lowAt: 3, icon: "leaf" },
  { id: "stock-3", name: "Rice & dhal", note: "Daily meal capacity", quantity: 4, unit: "servings available", lowAt: 6, icon: "leaf" },
  { id: "stock-4", name: "Coconut milk", note: "Critical ingredient", quantity: 3, unit: "units on hand", lowAt: 5, icon: "box" },
];
const fromApi = (item: ApiStockItem): StockItem => ({ id: String(item.id), name: item.name, note: item.note, quantity: item.quantity, unit: item.unit, lowAt: item.low_at, icon: item.item_type === "capacity" ? "leaf" : "box" });
const toApi = (item: StockItem) => ({ name: item.name, note: item.note, quantity: item.quantity, unit: item.unit, low_at: item.lowAt, item_type: item.icon === "leaf" ? "capacity" : "ingredient" });

export default function InventoryPage() {
  const [items, setItems, storageReady] = usePersistedState<StockItem[]>("home-food.inventory", initialItems);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<StockItem | null>(null);
  const [creating, setCreating] = useState(false);
  const visible = useMemo(() => { const q = search.trim().toLowerCase(); return items.filter((item) => `${item.name} ${item.note}`.toLowerCase().includes(q)); }, [items, search]);

  useEffect(() => {
    if (!storageReady) return;
    let active = true;
    void apiRequest<ApiStockItem[]>("/inventory/").then((remote) => {
      if (active && remote?.length) setItems(remote.map(fromApi));
    });
    return () => { active = false; };
  }, [storageReady, setItems]);

  async function syncItems(nextItems: StockItem[], changedId: string | undefined) {
    const remote = await apiRequest<ApiStockItem[]>("/inventory/");
    if (remote === null) return;
    if (!remote.length) {
      const saved = await Promise.all(nextItems.map((item) => apiRequest<ApiStockItem>("/inventory/", { method: "POST", body: JSON.stringify(toApi(item)) })));
      if (saved.every((item): item is ApiStockItem => item !== null)) setItems(saved.map(fromApi));
      return;
    }
    const item = nextItems.find((row) => row.id === changedId);
    if (!item) return;
    const match = remote.find((row) => String(row.id) === item.id) ?? remote.find((row) => row.name === item.name);
    const saved = await apiRequest<ApiStockItem>(match ? `/inventory/${match.id}/` : "/inventory/", { method: match ? "PATCH" : "POST", body: JSON.stringify(toApi(item)) });
    if (saved) setItems((current) => current.map((row) => row.id === item.id ? fromApi(saved) : row));
  }

  function saveDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    const item: StockItem = { id: editing?.id ?? `stock-${Date.now()}`, name: String(form.get("name") ?? "").trim(), note: String(form.get("note") ?? "").trim() || "Critical ingredient", quantity: Number(form.get("quantity")), unit: String(form.get("unit") ?? "units on hand").trim(), lowAt: Number(form.get("lowAt")), icon: form.get("kind") === "capacity" ? "leaf" : "box" };
    if (!item.name || item.quantity < 0 || item.lowAt < 0) return;
    const nextItems = editing ? items.map((row) => row.id === editing.id ? item : row) : [...items, item];
    setItems(nextItems);
    void syncItems(nextItems, editing?.id ?? item.id);
    setEditing(null); setCreating(false);
  }

  return <DashboardShell active="inventory" searchPlaceholder="Search inventory..." searchValue={search} onSearch={setSearch} actionLabel="Add food" onAction={() => setCreating(true)}>
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="text-[34px] font-bold leading-tight tracking-tight text-[#252923]">Inventory</h1><p className="mt-1 text-[14px] text-[#858981]">Keep meal capacity and critical ingredient stock current.</p></div><p className="pt-1 text-[13px] text-[#858981]">Thursday, 16 May</p></div>
    <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {!storageReady ? <div role="status" className="rounded-2xl border border-[#e3e6df] bg-white p-8 text-center text-sm text-[#858981]">Loading inventory…</div> : visible.map((item) => {
        const quantity = drafts[item.id] ?? String(item.quantity); const low = Number(quantity) <= item.lowAt;
        return <article key={item.id} className="rounded-[17px] border border-[#e3e6df] bg-white p-5 shadow-[0_1px_2px_rgba(24,38,27,0.025)]">
          <div className="flex items-start justify-between gap-2"><span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#edf2e8] text-[#617e55]">{item.icon === "leaf" ? <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M20.5 3.5C12 3.5 5 5 5 12c0 3 2 5 5 5 7 0 9.5-7 10.5-13.5Z"/><path d="M3.5 21c2.8-5.8 6.7-9.5 12-12"/></svg> : <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4.5 7.5 7.5 4 7.5-4M12 12v9"/></svg>}</span><span className={`inline-flex items-center gap-2 rounded-full px-3 py-2 text-[11px] font-semibold ${low ? "bg-[#fbefeb] text-[#a35b4b]" : "bg-[#edf2e8] text-[#45633e]"}`}><span className={`h-2 w-2 rounded-full ${low ? "bg-[#b76b58]" : "bg-[#527447]"}`}/>{low ? "Low stock" : "Available"}</span></div>
          <button type="button" onClick={() => setEditing(item)} className="mt-5 text-left text-[20px] font-bold leading-tight text-[#252923] hover:text-[#587c48]">{item.name}</button><p className="mt-2 text-[12px] text-[#858981]">{item.note}</p>
          <p className="mt-7 text-[32px] font-bold leading-none text-[#252923]">{quantity}</p><p className="mt-2 text-[11px] text-[#858981]">{item.unit}</p>
          <div className="mt-4 flex h-10 w-fit items-center overflow-hidden rounded-lg border border-[#e0e3dd]"><button type="button" aria-label={`Decrease ${item.name}`} onClick={() => setDrafts((current) => ({ ...current, [item.id]: String(Math.max(0, Number(quantity) - 1)) }))} className="h-full w-10 text-lg text-[#465346] hover:bg-[#f5f6f1]">−</button><input aria-label={`${item.name} quantity`} inputMode="numeric" value={quantity} onChange={(event) => setDrafts((current) => ({ ...current, [item.id]: event.target.value.replace(/[^0-9]/g, "") }))} className="h-full w-12 border-x border-[#e0e3dd] text-center text-[14px] outline-none"/><button type="button" aria-label={`Increase ${item.name}`} onClick={() => setDrafts((current) => ({ ...current, [item.id]: String(Number(quantity) + 1) }))} className="h-full w-10 text-lg text-[#465346] hover:bg-[#f5f6f1]">＋</button></div>
          <button type="button" onClick={() => { const updated = { ...item, quantity: Math.max(0, Number(quantity) || 0) }; const nextItems = items.map((row) => row.id === item.id ? updated : row); setItems(nextItems); void syncItems(nextItems, item.id); setDrafts((current) => { const next = { ...current }; delete next[item.id]; return next; }); }} className="mt-3 w-full rounded-lg border border-[#dfe3dc] py-3 text-[14px] font-semibold text-[#526f45] transition hover:bg-[#f5f7f2]">Save stock</button>
        </article>;
      })}
    </div>
    {storageReady && !visible.length && <div className="mt-6 rounded-2xl border border-[#e3e6df] bg-white py-14 text-center text-sm text-[#858981]">No inventory items match your search.</div>}
    {(creating || editing) && <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16251c]/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) { setCreating(false); setEditing(null); } }}><form onSubmit={saveDetails} className="w-full max-w-[520px] rounded-2xl bg-white p-6 shadow-2xl md:p-8"><div className="flex justify-between"><div><h2 className="text-2xl font-bold">{editing ? "Edit inventory item" : "Add inventory item"}</h2><p className="mt-1 text-sm text-[#858981]">Track meal capacity or ingredient stock.</p></div><button type="button" aria-label="Close" onClick={() => { setCreating(false); setEditing(null); }} className="text-2xl text-[#858981]">×</button></div><div className="mt-6 grid gap-4 sm:grid-cols-2">
      <label className="text-sm font-medium sm:col-span-2">Name<input name="name" required defaultValue={editing?.name} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium sm:col-span-2">Description<input name="note" defaultValue={editing?.note} placeholder="Daily meal capacity" className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium">Quantity<input name="quantity" type="number" min="0" required defaultValue={editing?.quantity ?? 0} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium">Unit<input name="unit" required defaultValue={editing?.unit ?? "units on hand"} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium">Low-stock alert at<input name="lowAt" type="number" min="0" required defaultValue={editing?.lowAt ?? 3} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium">Item type<select name="kind" defaultValue={editing?.icon === "leaf" ? "capacity" : "ingredient"} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] bg-white px-3 py-2.5"><option value="capacity">Meal capacity</option><option value="ingredient">Ingredient</option></select></label></div><div className="mt-7 flex justify-end gap-3"><button type="button" onClick={() => { setCreating(false); setEditing(null); }} className="rounded-lg border border-[#dfe3dc] px-4 py-2.5 text-sm font-semibold">Cancel</button><button type="submit" className="rounded-lg bg-[#587c48] px-5 py-2.5 text-sm font-semibold text-white">Save item</button></div></form></div>}
  </DashboardShell>;
}
