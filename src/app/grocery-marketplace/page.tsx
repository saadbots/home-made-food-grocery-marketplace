"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/shared/api/api-client";
import { DashboardShell } from "@/shared/layouts/dashboard-shell";
import { GroceryCard } from "@/features/marketplace/grocery-card";
import type { GroceryCategory, GroceryProduct } from "@/features/marketplace/api";

async function getChefData<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await apiFetch(path, { signal });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = body && typeof body === "object" && "detail" in body ? String(body.detail) : "Grocery catalog could not be loaded.";
    throw new Error(detail);
  }
  return body as T;
}

export default function ChefGroceryMarketplacePage() {
  const router = useRouter();
  const [products, setProducts] = useState<GroceryProduct[]>([]);
  const [categories, setCategories] = useState<GroceryCategory[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState("newest");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (search.trim()) params.set("search", search.trim());
    if (category) params.set("category", category);
    params.set("sort", sort);
    return params.toString();
  }, [search, category, sort]);

  useEffect(() => {
    const controller = new AbortController();
    void getChefData<GroceryCategory[]>("/grocery-marketplace/categories/", controller.signal).then(setCategories).catch((cause) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load grocery categories."); });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      void getChefData<GroceryProduct[]>(`/grocery-marketplace/?${query}`, controller.signal).then((items) => { setProducts(items); setError(""); }).catch((cause) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load the grocery catalog."); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, search ? 250 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, retry, search]);

  return <DashboardShell active="grocery-marketplace" searchPlaceholder="Search grocery catalog" searchValue={search} onSearch={setSearch} actionLabel="My listings" onAction={() => router.push("/grocery-management")}>
    <div><p className="text-xs font-bold uppercase tracking-wider text-[#809076]">Read-only catalog</p><h1 className="mt-1 text-3xl font-bold">Grocery Marketplace</h1><p className="mt-2 text-sm text-[#7a8377]">Browse central catalog products and published listings from other approved Chefs. To manage your own products, open My Grocery Listings.</p></div>
    <section aria-label="Grocery catalog filters" className="mt-6 grid gap-3 rounded-2xl border border-[#e7ebe3] bg-white p-4 md:grid-cols-[1.5fr_1fr_1fr]">
      <label className="text-xs font-semibold text-[#657064]">Search<input value={search} onChange={(event) => setSearch(event.target.value)} maxLength={100} placeholder="Search products" className="mt-1.5 h-11 w-full rounded-xl border border-[#dfe5dc] px-3 text-sm"/></label>
      <label className="text-xs font-semibold text-[#657064]">Category<select value={category} onChange={(event) => setCategory(event.target.value)} className="mt-1.5 h-11 w-full rounded-xl border border-[#dfe5dc] bg-white px-3 text-sm"><option value="">All categories</option>{categories.map((item) => <option key={item.name}>{item.name}</option>)}</select></label>
      <label className="text-xs font-semibold text-[#657064]">Sort<select value={sort} onChange={(event) => setSort(event.target.value)} className="mt-1.5 h-11 w-full rounded-xl border border-[#dfe5dc] bg-white px-3 text-sm"><option value="newest">Newest</option><option value="price_asc">Price: low to high</option><option value="price_desc">Price: high to low</option></select></label>
    </section>
    {error && <div role="alert" className="mt-5 rounded-xl border border-[#edd8d1] bg-[#fff8f5] p-4 text-sm text-[#955444]">{error}<button onClick={() => setRetry((n) => n + 1)} className="ml-2 underline">Retry</button></div>}
    <div className="mt-7 flex items-center justify-between"><h2 className="text-lg font-bold">Available catalog items</h2><button onClick={() => setRetry((n) => n + 1)} className="text-sm font-semibold text-[#527647]">Refresh</button></div>
    {loading ? <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[1,2,3].map((n) => <div key={n} className="h-72 animate-pulse rounded-2xl bg-white"/>)}</div> : products.length ? <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{products.map((product) => <GroceryCard key={product.id} product={product} hrefPrefix={null}/>)}</div> : !error && <div className="mt-5 rounded-2xl border border-dashed border-[#d9e0d5] bg-white p-10 text-center text-sm text-[#798276]">No central or other Chef grocery products match these filters.</div>}
  </DashboardShell>;
}
