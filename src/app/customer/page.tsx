"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CustomerShell } from "@/shared/layouts/customer-shell";
import { FoodCard } from "@/features/marketplace/food-card";
import { FoodCategory, MarketplaceFood, marketplaceGet } from "@/features/marketplace/api";

export default function CustomerHomePage() {
  const [featured, setFeatured] = useState<MarketplaceFood[]>([]);
  const [recent, setRecent] = useState<MarketplaceFood[]>([]);
  const [categories, setCategories] = useState<FoodCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      marketplaceGet<MarketplaceFood[]>("foods/?featured=true&sort=newest", controller.signal),
      marketplaceGet<MarketplaceFood[]>("foods/?sort=newest", controller.signal),
      marketplaceGet<FoodCategory[]>("categories/", controller.signal),
    ]).then(([featuredFoods, recentFoods, foodCategories]) => {
      setFeatured(featuredFoods.slice(0, 4));
      setRecent(recentFoods.slice(0, 4));
      setCategories(foodCategories);
      setError("");
    }).catch((cause) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "We couldn’t load the marketplace.");
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  return <CustomerShell active="home">
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-7 sm:px-6 sm:pt-10 lg:px-8">
      <section className="relative overflow-hidden rounded-[28px] bg-[#294330] px-6 py-10 text-white sm:px-10 sm:py-14 lg:px-14">
        <div className="relative z-10 max-w-2xl"><p className="text-xs font-bold uppercase tracking-[0.2em] text-[#c4d7b9]">Made nearby, made with care</p><h1 className="mt-4 text-4xl font-bold leading-tight tracking-tight sm:text-5xl">Good food feels like home.</h1><p className="mt-4 max-w-xl text-sm leading-6 text-[#e0e9dc] sm:text-base">Discover freshly prepared meals from approved home Chefs in your community.</p><Link href="/customer/explore" className="mt-7 inline-flex items-center rounded-full bg-[#e8efdf] px-5 py-3 text-sm font-bold text-[#345035] transition hover:bg-white">Explore food <span aria-hidden="true" className="ml-2">→</span></Link></div>
        <div aria-hidden="true" className="absolute -right-10 -top-24 h-80 w-80 rounded-full border-[38px] border-white/5 sm:right-10 sm:top-[-85px]"/><div aria-hidden="true" className="absolute -bottom-24 right-36 h-48 w-48 rounded-full bg-[#78946a]/20"/>
      </section>

      {error && <div role="alert" className="mt-7 rounded-2xl border border-[#edd8d1] bg-[#fff8f5] p-5 text-sm text-[#955444]"><p className="font-semibold">Marketplace unavailable</p><p className="mt-1">{error}</p><button onClick={() => window.location.reload()} className="mt-3 font-bold underline">Try again</button></div>}

      <section className="mt-10"><div className="mb-5 flex items-end justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.15em] text-[#7b8b73]">Handpicked</p><h2 className="mt-1 text-2xl font-bold">Featured foods</h2></div><Link href="/customer/explore" className="text-sm font-semibold text-[#527647] hover:underline">Explore all</Link></div>
        {loading ? <FoodGridSkeleton /> : featured.length ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{featured.map((food) => <FoodCard key={food.id} food={food}/>)}</div> : !error && <EmptyNotice title="Featured foods are on their way" detail="Featured dishes from approved Chefs will appear here."/>}
      </section>

      <section className="mt-12"><div className="mb-5"><p className="text-xs font-bold uppercase tracking-[0.15em] text-[#7b8b73]">Find your favorite</p><h2 className="mt-1 text-2xl font-bold">Browse by category</h2></div>
        {loading ? <div className="flex gap-3">{[1,2,3,4].map((key) => <div key={key} className="h-14 w-36 animate-pulse rounded-full bg-[#e9ede5]"/>)}</div> : categories.length ? <div className="flex flex-wrap gap-3">{categories.map((category) => <Link key={category.name} href={`/customer/explore?category=${encodeURIComponent(category.name)}`} className="rounded-full border border-[#e0e6dc] bg-white px-5 py-3 text-sm font-semibold shadow-sm transition hover:border-[#96aa89] hover:bg-[#f0f4ec]">{category.name}<span className="ml-2 text-xs text-[#849080]">{category.food_count}</span></Link>)}</div> : !error && <EmptyNotice title="No food categories yet" detail="Categories will appear when approved Chefs publish available dishes."/>}
      </section>

      <section className="mt-12"><div className="mb-5 flex items-end justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.15em] text-[#7b8b73]">Fresh from the kitchen</p><h2 className="mt-1 text-2xl font-bold">Recently added</h2></div><Link href="/customer/explore?sort=newest" className="text-sm font-semibold text-[#527647] hover:underline">See all</Link></div>
        {loading ? <FoodGridSkeleton/> : recent.length ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{recent.map((food) => <FoodCard key={food.id} food={food}/>)}</div> : !error && <EmptyNotice title="No available dishes yet" detail="New foods from approved Chefs will show up here."/>}
      </section>
    </div>
  </CustomerShell>;
}

function FoodGridSkeleton() {
  return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[1,2,3,4].map((key) => <div key={key} className="overflow-hidden rounded-2xl bg-white"><div className="aspect-[1.55/1] animate-pulse bg-[#e9ede5]"/><div className="space-y-3 p-5"><div className="h-3 w-1/4 animate-pulse rounded bg-[#e9ede5]"/><div className="h-5 w-3/4 animate-pulse rounded bg-[#e9ede5]"/><div className="h-3 w-full animate-pulse rounded bg-[#e9ede5]"/></div></div>)}</div>;
}

function EmptyNotice({ title, detail }: { title: string; detail: string }) {
  return <div className="rounded-2xl border border-dashed border-[#d9e0d5] bg-white/70 px-5 py-8 text-center"><h3 className="font-semibold">{title}</h3><p className="mt-1 text-sm text-[#798276]">{detail}</p></div>;
}
