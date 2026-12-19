"use client";

import { useEffect, useMemo, useState } from "react";
import { CustomerShell } from "@/shared/layouts/customer-shell";
import { FoodCard } from "@/features/marketplace/food-card";
import { FoodCategory, MarketplaceFood, marketplaceGet } from "@/features/marketplace/api";

export default function ExploreFoodClient({ initialCategory, initialSort }: { initialCategory: string; initialSort: string }) {
  const [foods, setFoods] = useState<MarketplaceFood[]>([]);
  const [categories, setCategories] = useState<FoodCategory[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState(initialCategory);
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [sort, setSort] = useState(initialSort);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void marketplaceGet<FoodCategory[]>("categories/", controller.signal).then(setCategories).catch(() => setCategories([]));
    return () => controller.abort();
  }, []);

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
    const timeout = window.setTimeout(() => {
      setLoading(true);
      void marketplaceGet<MarketplaceFood[]>(`foods/?${query}`, controller.signal).then((result) => {
        setFoods(result);
        setError("");
      }).catch((cause) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "We couldn’t load foods.");
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, search ? 250 : 0);
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [query, retryCount, search]);

  return <CustomerShell active="explore"><div className="mx-auto max-w-7xl px-4 pb-16 pt-8 sm:px-6 lg:px-8">
    <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-[#7b8b73]">Explore the marketplace</p><h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Find something delicious</h1><p className="mt-2 text-sm text-[#747f73]">Browse published dishes from approved home Chefs.</p></div>
    <section aria-label="Food filters" className="mt-7 grid gap-3 rounded-2xl border border-[#e7ebe3] bg-white p-4 shadow-sm md:grid-cols-2 xl:grid-cols-[minmax(220px,1.5fr)_minmax(160px,1fr)_repeat(2,minmax(120px,.65fr))_minmax(160px,.8fr)]">
      <label className="text-xs font-semibold text-[#657064]">Search food<input data-voice-search value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Try a dish name" maxLength={100} className="mt-1.5 h-11 w-full rounded-xl border border-[#dfe5dc] px-3 text-sm text-[#29372d] outline-none focus:border-[#7d9b6e]"/></label>
      <label className="text-xs font-semibold text-[#657064]">Category<select value={category} onChange={(event) => setCategory(event.target.value)} className="mt-1.5 h-11 w-full rounded-xl border border-[#dfe5dc] bg-white px-3 text-sm text-[#29372d]"><option value="">All categories</option>{categories.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}</select></label>
      <label className="text-xs font-semibold text-[#657064]">Min price<input type="number" min="0" step="0.01" value={minPrice} onChange={(event) => setMinPrice(event.target.value)} placeholder="৳0" className="mt-1.5 h-11 w-full rounded-xl border border-[#dfe5dc] px-3 text-sm"/></label>
      <label className="text-xs font-semibold text-[#657064]">Max price<input type="number" min="0" step="0.01" value={maxPrice} onChange={(event) => setMaxPrice(event.target.value)} placeholder="Any" className="mt-1.5 h-11 w-full rounded-xl border border-[#dfe5dc] px-3 text-sm"/></label>
      <label className="text-xs font-semibold text-[#657064]">Sort by<select value={sort} onChange={(event) => setSort(event.target.value)} className="mt-1.5 h-11 w-full rounded-xl border border-[#dfe5dc] bg-white px-3 text-sm"><option value="newest">Newest</option><option value="price_asc">Price: low to high</option><option value="price_desc">Price: high to low</option></select></label>
    </section>
    {error && <div role="alert" className="mt-6 rounded-xl border border-[#edd8d1] bg-[#fff8f5] p-4 text-sm text-[#955444]"><strong>Couldn’t load foods.</strong> {error} <button onClick={() => setRetryCount((value) => value + 1)} className="ml-2 underline">Retry</button></div>}
    <div className="mt-7 flex items-center justify-between"><h2 className="text-lg font-bold">Available foods</h2><span className="text-sm text-[#778174]">{loading ? "Loading…" : `${foods.length} ${foods.length === 1 ? "dish" : "dishes"}`}</span></div>
    {loading ? <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[1,2,3,4,5,6].map((key) => <div key={key} className="h-72 animate-pulse rounded-2xl bg-white"/>)}</div> : foods.length ? <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{foods.map((food) => <FoodCard key={food.id} food={food}/>)}</div> : !error && <div className="mt-5 rounded-2xl border border-dashed border-[#d9e0d5] bg-white px-5 py-12 text-center"><h3 className="text-lg font-semibold">No foods match those filters</h3><p className="mt-2 text-sm text-[#798276]">Try a different search or clear a price/category filter.</p><button onClick={() => { setSearch(""); setCategory(""); setMinPrice(""); setMaxPrice(""); }} className="mt-4 rounded-full bg-[#edf2e8] px-4 py-2 text-sm font-bold text-[#416039]">Clear filters</button></div>}
  </div></CustomerShell>;
}
