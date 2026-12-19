"use client";

import { useState, type FormEvent } from "react";
import { apiFetch } from "@/shared/api/api-client";
import { API_ROOT } from "@/shared/auth/auth-context";

type ExistingReview = { id: number; rating: number; comment: string; created_at: string } | null;

export function CustomerReviewForm({ orderItemId, canReview, review, onReviewed }: {
  orderItemId: number;
  canReview: boolean;
  review: ExistingReview;
  onReviewed: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await apiFetch(`${API_ROOT}/customer/reviews/`, {
        method: "POST",
        body: JSON.stringify({ order_item_id: orderItemId, rating, comment: comment.trim() }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(String(body.detail ?? Object.values(body).flat().join(" ") ?? "Your review could not be saved."));
      setOpen(false);
      onReviewed();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your review could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  if (review) return <div className="mt-3 rounded-lg bg-[#f7f8f4] p-3 text-xs"><p className="font-semibold text-[#45633e]">Your review: {"★".repeat(review.rating)}{"☆".repeat(5-review.rating)}</p>{review.comment && <p className="mt-1 whitespace-pre-line text-[#687367]">{review.comment}</p>}</div>;
  if (!canReview) return null;

  return <div className="mt-3">
    {!open ? <button type="button" onClick={() => setOpen(true)} className="rounded-full border border-[#dce8d5] px-3 py-2 text-xs font-semibold text-[#45633e] hover:bg-[#f2f7ee]">Write a review</button>
      : <form onSubmit={submit} className="rounded-xl border border-[#e7ebe3] bg-[#fbfcfa] p-3"><label className="block text-xs font-semibold">Rating<select value={rating} onChange={(event) => setRating(Number(event.target.value))} className="ml-2 rounded-lg border border-[#dfe3dc] bg-white px-2 py-1.5">{[5,4,3,2,1].map((value) => <option key={value} value={value}>{value} star{value === 1 ? "" : "s"}</option>)}</select></label><label className="mt-3 block text-xs font-semibold">Comment (optional)<textarea value={comment} onChange={(event) => setComment(event.target.value)} maxLength={2000} rows={2} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] bg-white px-3 py-2 text-sm font-normal" placeholder="Share useful feedback"/></label>{error && <p role="alert" className="mt-2 text-xs text-[#a35b4b]">{error}</p>}<div className="mt-3 flex gap-2"><button type="submit" disabled={busy} className="rounded-full bg-[#587c48] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Submit review"}</button><button type="button" disabled={busy} onClick={() => setOpen(false)} className="rounded-full border px-3 py-2 text-xs font-semibold">Cancel</button></div></form>}
  </div>;
}
