"use client";

import { useCallback, useEffect, useState } from "react";
import { DashboardShell } from "@/shared/layouts/dashboard-shell";
import { apiFetch } from "@/shared/api/api-client";

type Review = {
  id: number;
  rating: number;
  comment: string;
  product_name: string;
  product_type: "food" | "grocery";
  reviewer_name: string;
  created_at: string;
};

export default function ReviewsInsightsPage() {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    try {
      const response = await apiFetch("/reviews/");
      const body = await response.json().catch(() => []);
      if (!response.ok) throw new Error(String(body.detail ?? "Reviews could not be loaded."));
      setReviews(body as Review[]);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Reviews could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const average = reviews.length ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length : 0;
  const visible = reviews.filter((review) => `${review.product_name} ${review.reviewer_name} ${review.comment}`.toLowerCase().includes(search.trim().toLowerCase()));

  return <DashboardShell active="reviews" searchPlaceholder="Reviews and feedback" searchValue={search} onSearch={setSearch} actionLabel="Refresh reviews" onAction={() => void refresh()}>
    <div><p className="text-xs font-bold uppercase tracking-wider text-[#809076]">Customer feedback</p><h1 className="mt-1 text-3xl font-bold">Reviews & insights</h1><p className="mt-2 text-sm text-[#7a8377]">Ratings and comments for completed orders containing your food or grocery listings.</p></div>
    {error && <p role="alert" className="mt-5 rounded-xl border border-[#ead5cf] bg-[#fff8f5] p-4 text-sm text-[#a35b4b]">{error}</p>}
    <div className="mt-7 grid gap-4 sm:grid-cols-2"><article className="rounded-xl border border-[#e3e6df] bg-white p-5"><p className="text-sm text-[#777e71]">Average rating</p><p className="mt-2 text-3xl font-bold text-[#496b3e]">{reviews.length ? `${average.toFixed(1)} / 5` : "—"}</p></article><article className="rounded-xl border border-[#e3e6df] bg-white p-5"><p className="text-sm text-[#777e71]">Completed-order reviews</p><p className="mt-2 text-3xl font-bold">{reviews.length}</p></article></div>
    <section className="mt-6 rounded-[18px] border border-[#e3e6df] bg-white p-5 md:p-7"><h2 className="text-xl font-bold">Recent reviews</h2>{loading ? <p className="mt-4 text-sm text-[#7a8377]">Loading reviews…</p> : visible.length ? <div className="mt-4 divide-y divide-[#e8eae5]">{visible.map((review) => <article key={review.id} className="py-5 first:pt-0 last:pb-0"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">{review.product_name}</h3><p className="mt-1 text-xs text-[#858981]">{review.product_type === "food" ? "Food" : "Grocery"} · {review.reviewer_name} · {new Date(review.created_at).toLocaleDateString("en-BD", { dateStyle: "medium", timeZone: "Asia/Dhaka" })}</p></div><span className="font-bold text-[#8b7135]">{"★".repeat(review.rating)}{"☆".repeat(5-review.rating)}</span></div>{review.comment && <p className="mt-3 whitespace-pre-line text-sm leading-6 text-[#60655d]">{review.comment}</p>}</article>)}</div> : <div className="mt-4 rounded-xl border border-dashed border-[#d9dfd4] p-9 text-center"><h3 className="font-semibold">{reviews.length ? "No matching reviews" : "No reviews yet"}</h3><p className="mt-1 text-sm text-[#7a8377]">{reviews.length ? "Try a different search." : "Reviews will appear after Customers rate completed orders containing your products."}</p></div>}</section>
  </DashboardShell>;
}
