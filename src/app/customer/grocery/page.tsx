"use client";

import { useEffect, useMemo, useState } from "react";
import { CustomerShell } from "@/shared/layouts/customer-shell";
import { GroceryCard } from "@/features/marketplace/grocery-card";
import { GroceryCategory, GroceryProduct, marketplaceGet } from "@/features/marketplace/api";

export default function GroceryMarketplacePage() {
  const [products, setProducts] = useState<GroceryProduct[]>([]);
  const [categories, setCategories] = useState<GroceryCategory[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [sort, setSort] = useState("newest");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (search.trim()) params.set("search", search.trim());
    if (category) params.set("category", category);
    if (minPrice) params.set("min_price", minPrice);
    if (maxPrice) params.set("max_price", maxPrice);
    params.set("sort", sort);
    return params.toString();
  }, [search, category, minPrice, maxPrice, sort]);

  useEffect(() => {
    const controller = new AbortController();
    void marketplaceGet<GroceryCategory[]>("grocery-categories/", controller.signal).then(setCategories).catch((cause) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load categories."); });
    return () => controller.abort();
  }, [retry]);
  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") setRetry((current) => current + 1);
    };
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    const interval = window.setInterval(refreshWhenVisible, 20000);
    return () => {
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      window.clearInterval(interval);
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      setLoading(true);
      void marketplaceGet<GroceryProduct[]>(`grocery-products/?${query}`, controller.signal).then((items) => { setProducts(items); setError(""); }).catch((cause) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load groceries."); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, search ? 250 : 0);
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [query, retry, search]);

  return <CustomerShell active="grocery"><div className="mx-auto max-w-7xl px-4 pb-16 pt-8 sm:px-6 lg:px-8">
    <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#7b8b73]">Everyday essentials</p><h1 className="mt-2 text-3xl font-bold sm:text-4xl">Grocery marketplace</h1><p className="mt-2 text-sm text-[#747f73]">Browse available catalog items and listings from approved Chefs.</p>
    <section aria-label="Grocery filters" className="mt-7 grid gap-3 rounded-2xl border border-[#e7ebe3] bg-white p-4 shadow-sm md:grid-cols-2 xl:grid-cols-[1.5fr_1fr_.65fr_.65fr_.8fr]">
      <label className="text-xs font-semibold text-[#657064]">Search groceries<input data-voice-search value={search} onChange={(e) => setSearch(e.target.value)} maxLength={100} placeholder="Rice, vegetables..." className="mt-1.5 h-11 w-full rounded-xl border border-[#dfe5dc] px-3 text-sm"/></label>
      <label className="text-xs font-semibold text-[#657064]">Category<select value={category} onChange={(e) => setCategory(e.target.value)} className="mt-1.5 h-11 w-full rounded-xl border border-[#dfe5dc] bg-white px-3 text-sm"><option value="">All categories</option>{categories.map((item) => <option key={item.name}>{item.name}</option>)}</select></label>
      <label className="text-xs font-semibold text-[#657064]">Min price<input type="number" min="0" step="0.01" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} className="mt-1.5 h-11 w-full rounded-xl border border-[#dfe5dc] px-3 text-sm"/></label>
      <label className="text-xs font-semibold text-[#657064]">Max price<input type="number" min="0" step="0.01" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} className="mt-1.5 h-11 w-full rounded-xl border border-[#dfe5dc] px-3 text-sm"/></label>
      <label className="text-xs font-semibold text-[#657064]">Sort<select value={sort} onChange={(e) => setSort(e.target.value)} className="mt-1.5 h-11 w-full rounded-xl border border-[#dfe5dc] bg-white px-3 text-sm"><option value="newest">Newest</option><option value="price_asc">Price: low to high</option><option value="price_desc">Price: high to low</option></select></label>
    </section>
    {error && <div role="alert" className="mt-5 rounded-xl border border-[#edd8d1] bg-[#fff8f5] p-4 text-sm text-[#955444]">{error}<button onClick={() => setRetry((n) => n + 1)} className="ml-2 underline">Retry</button></div>}
    <div className="mt-7 flex justify-between"><h2 className="text-lg font-bold">Available groceries</h2><div className="flex items-center gap-3"><span className="text-sm text-[#778174]">{loading ? "Loading…" : `${products.length} items`}</span><button onClick={() => setRetry((n) => n + 1)} className="text-sm font-semibold text-[#527647]">Refresh</button></div></div>
    {loading ? <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[1,2,3].map((n) => <div key={n} className="h-72 animate-pulse rounded-2xl bg-white"/>)}</div> : products.length ? <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{products.map((product) => <GroceryCard key={product.id} product={product}/>)}</div> : !error && <div className="mt-5 rounded-2xl border border-dashed border-[#d9e0d5] bg-white px-5 py-12 text-center"><h3 className="text-lg font-semibold">No groceries match these filters</h3><p className="mt-2 text-sm text-[#798276]">Try changing your search or price range.</p></div>}
  </div></CustomerShell>;
}
