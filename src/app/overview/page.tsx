"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { DashboardShell } from "@/shared/layouts/dashboard-shell";
import { apiFetch } from "@/shared/api/api-client";
import type { OrderStatus } from "@/features/orders/customer-api";

type ChefOrder = {
  id: number;
  order_number: string;
  created_at: string;
  status: OrderStatus;
  subtotal: string;
};

type ChefListing = { id: number; name: string; status?: string; is_available?: boolean };
type CustomRequest = { id: number; food_name: string; status: string; created_at: string };
type InventoryItem = { id: number; name: string; quantity: number; low_at: number; unit: string };
type Review = { id: number; rating: number; comment: string; product_name: string; reviewer_name: string; created_at: string };

type OverviewData = {
  orders: ChefOrder[];
  foods: ChefListing[];
  groceries: ChefListing[];
  requests: CustomRequest[];
  inventory: InventoryItem[];
  reviews: Review[];
};

const emptyOverview: OverviewData = { orders: [], foods: [], groceries: [], requests: [], inventory: [], reviews: [] };
const activeOrderStatuses: OrderStatus[] = ["Accepted", "Preparing", "Ready for pickup"];

async function getChefList<T>(path: string, signal?: AbortSignal): Promise<T[]> {
  const response = await apiFetch(path, { signal });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = body && typeof body === "object"
      ? Object.values(body as Record<string, unknown>).flat().join(" ")
      : "Chef overview data could not be loaded.";
    throw new Error(String(message || "Chef overview data could not be loaded."));
  }
  if (!Array.isArray(body)) throw new Error("The server returned an unexpected overview response.");
  return body as T[];
}

function formatDate(value: string) {
  return new Date(value).toLocaleString("en-BD", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
}

export default function ChefOverviewPage() {
  const [data, setData] = useState<OverviewData>(emptyOverview);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  const refresh = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const [orders, foods, groceries, requests, inventory, reviews] = await Promise.all([
        getChefList<ChefOrder>("/checkout-orders/", signal),
        getChefList<ChefListing>("/foods/", signal),
        getChefList<ChefListing>("/grocery-products/", signal),
        getChefList<CustomRequest>("/custom-requests/", signal),
        getChefList<InventoryItem>("/inventory/", signal),
        getChefList<Review>("/reviews/", signal),
      ]);
      if (!signal?.aborted) setData({ orders, foods, groceries, requests, inventory, reviews });
    } catch (cause) {
      if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "Chef overview data could not be loaded.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => { void refresh(controller.signal); }, 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [refresh]);

  const incomingOrders = data.orders.filter((order) => order.status === "New");
  const activeOrders = data.orders.filter((order) => activeOrderStatuses.includes(order.status));
  const pendingRequests = data.requests.filter((request) => request.status === "New");
  const lowStock = data.inventory.filter((item) => item.quantity <= item.low_at);
  const query = search.trim().toLowerCase();
  const recentOrders = useMemo(() => data.orders.filter((order) => !query || order.order_number.toLowerCase().includes(query)).slice(0, 5), [data.orders, query]);
  const recentReviews = useMemo(() => data.reviews.filter((review) => !query || `${review.product_name} ${review.reviewer_name} ${review.comment}`.toLowerCase().includes(query)).slice(0, 5), [data.reviews, query]);

  return <DashboardShell active="overview" searchPlaceholder="Search orders and reviews" searchValue={search} onSearch={setSearch} actionLabel="Refresh overview" onAction={() => void refresh()}>
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><p className="text-xs font-bold uppercase tracking-wider text-[#809076]">Chef portal</p><h1 className="mt-1 text-3xl font-bold">Overview</h1><p className="mt-2 text-sm text-[#7a8377]">A current snapshot of your orders, listings, requests, inventory, and customer feedback.</p></div>
      <Link href="/" className="rounded-lg border border-[#dfe3dc] bg-white px-4 py-2.5 text-sm font-semibold text-[#496b3e] hover:bg-[#f5f7f2]">Open Orders</Link>
    </div>

    {error && <div role="alert" className="mt-6 rounded-xl border border-[#ead5cf] bg-[#fff8f5] p-4 text-sm text-[#a35b4b]"><p>{error}</p><button type="button" onClick={() => void refresh()} className="mt-2 font-semibold underline">Try again</button></div>}

    <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {[
        { label: "Incoming orders", count: incomingOrders.length, note: "Awaiting your response", href: "/", icon: "✳" },
        { label: "Active orders", count: activeOrders.length, note: "Accepted, preparing, or ready", href: "/", icon: "◷" },
        { label: "Food listings", count: data.foods.length, note: "Your food and menu items", href: "/food-menus", icon: "▧" },
        { label: "Grocery listings", count: data.groceries.length, note: "Your grocery products", href: "/grocery-management", icon: "▤" },
        { label: "Pending custom requests", count: pendingRequests.length, note: "New requests awaiting a response", href: "/custom-requests", icon: "◇" },
        { label: "Low-stock inventory", count: lowStock.length, note: "At or below your set threshold", href: "/inventory", icon: "!" },
      ].map((metric) => <Link key={metric.label} href={metric.href} className="rounded-2xl border border-[#e3e6df] bg-white p-5 transition hover:border-[#cbd7c4] hover:shadow-sm">
        <div className="flex items-start justify-between gap-3"><p className="text-sm text-[#777e71]">{metric.label}</p><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#edf2e8] font-bold text-[#587c48]">{metric.icon}</span></div>
        <p className="mt-3 text-3xl font-bold text-[#252923]">{loading || error ? "—" : metric.count}</p><p className="mt-1 text-xs text-[#858981]">{metric.note}</p>
      </Link>)}
    </div>

    <div className="mt-7 grid gap-6 xl:grid-cols-2">
      <section className="rounded-2xl border border-[#e3e6df] bg-white p-5 md:p-6">
        <div className="flex items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Recent orders</h2><p className="mt-1 text-sm text-[#7a8377]">Your latest Customer orders.</p></div><Link href="/" className="text-sm font-semibold text-[#527647] hover:underline">Manage orders</Link></div>
        {loading ? <p role="status" className="mt-5 text-sm text-[#7a8377]">Loading orders…</p> : recentOrders.length ? <ul className="mt-4 divide-y divide-[#edf0e9]">{recentOrders.map((order) => <li key={order.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-semibold">Order {order.order_number}</p><p className="mt-1 text-xs text-[#858981]">{formatDate(order.created_at)}</p></div><span className="rounded-full bg-[#edf2e8] px-3 py-1.5 text-xs font-semibold text-[#45633e]">{order.status}</span></li>)}</ul> : <p className="mt-5 rounded-xl bg-[#f8faf6] p-4 text-sm text-[#7a8377]">{error ? "Orders are unavailable until the request succeeds." : "No customer orders yet."}</p>}
      </section>

      <section className="rounded-2xl border border-[#e3e6df] bg-white p-5 md:p-6">
        <div className="flex items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Recent reviews</h2><p className="mt-1 text-sm text-[#7a8377]">Feedback on your completed orders.</p></div><Link href="/reviews-insights" className="text-sm font-semibold text-[#527647] hover:underline">All reviews</Link></div>
        {loading ? <p role="status" className="mt-5 text-sm text-[#7a8377]">Loading reviews…</p> : recentReviews.length ? <ul className="mt-4 divide-y divide-[#edf0e9]">{recentReviews.map((review) => <li key={review.id} className="py-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{review.product_name}</p><span className="text-sm font-bold text-[#8b7135]">{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}</span></div><p className="mt-1 text-xs text-[#858981]">{review.reviewer_name} · {formatDate(review.created_at)}</p>{review.comment && <p className="mt-2 text-sm leading-6 text-[#60655d]">{review.comment}</p>}</li>)}</ul> : <p className="mt-5 rounded-xl bg-[#f8faf6] p-4 text-sm text-[#7a8377]">{error ? "Reviews are unavailable until the request succeeds." : "No customer reviews yet."}</p>}
      </section>
    </div>

    {!loading && !error && !data.orders.length && !data.foods.length && !data.groceries.length && !data.requests.length && !data.inventory.length && !data.reviews.length && <p className="mt-6 rounded-xl border border-dashed border-[#d9dfd4] bg-white p-6 text-center text-sm text-[#7a8377]">Your Chef dashboard is ready. Your business summary will appear here as you receive orders and manage listings.</p>}
  </DashboardShell>;
}
