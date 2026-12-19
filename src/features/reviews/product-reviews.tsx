"use client";

import { useEffect, useState } from "react";
import { marketplaceGet } from "@/features/marketplace/api";

type Review = { id: number; rating: number; comment: string; product_name: string; product_type: "food" | "grocery"; reviewer_name: string; created_at: string };

export function ProductReviews({ path }: { path: string }) {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void marketplaceGet<Review[]>(path, controller.signal).then(setReviews).catch((cause) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Reviews could not be loaded.");
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [path]);

  return <section className="mt-6 rounded-2xl border border-[#e7ebe3] bg-white p-5 sm:p-6"><h2 className="text-xl font-bold">Customer reviews</h2>{loading ? <p className="mt-4 text-sm text-[#758072]">Loading reviews…</p> : error ? <p role="alert" className="mt-4 text-sm text-[#955444]">{error}</p> : reviews.length ? <div className="mt-4 divide-y divide-[#edf0e9]">{reviews.map((review) => <article key={review.id} className="py-4 first:pt-0 last:pb-0"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{review.reviewer_name}</p><p aria-label={`${review.rating} out of 5 stars`} className="text-sm font-bold text-[#8b7135]">{"★".repeat(review.rating)}{"☆".repeat(5-review.rating)}</p></div><p className="mt-1 text-xs text-[#858981]">{new Date(review.created_at).toLocaleDateString("en-BD", { dateStyle: "medium", timeZone: "Asia/Dhaka" })}</p>{review.comment && <p className="mt-2 whitespace-pre-line text-sm leading-6 text-[#687367]">{review.comment}</p>}</article>)}</div> : <p className="mt-3 text-sm text-[#758072]">No reviews yet. Reviews from Customers with completed orders will appear here.</p>}</section>;
}
