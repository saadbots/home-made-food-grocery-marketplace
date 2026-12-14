"use client";

import Link from "next/link";
import Image from "next/image";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { CustomerShell } from "../../../components/customer-shell";
import { MarketplaceFood, marketplaceGet } from "../../../components/marketplace-api";
import { addCustomerCartItem, notifyCartUpdated } from "../../../components/customer-cart-api";
import { ProductReviews } from "../../../components/product-reviews";

export default function FoodDetailsPage() {
  const params = useParams<{ id: string }>();
  const [food, setFood] = useState<MarketplaceFood | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cartMessage, setCartMessage] = useState("");
  const [addingToCart, setAddingToCart] = useState(false);
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    const controller = new AbortController();
    void marketplaceGet<MarketplaceFood>(`foods/${encodeURIComponent(params.id)}/`, controller.signal).then((result) => {
      setFood(result);
      setError("");
    }).catch((cause) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "This food could not be loaded.");
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [params.id]);

  async function addToCart() {
    if (!food) return;
    setAddingToCart(true); setCartMessage("");
    try {
      await addCustomerCartItem("food", food.id, quantity);
      notifyCartUpdated();
      setCartMessage("Added to your cart.");
    } catch (cause) {
      setCartMessage(cause instanceof Error ? cause.message : "This food could not be added to your cart.");
    } finally { setAddingToCart(false); }
  }

  return <CustomerShell active="explore"><div className="mx-auto max-w-6xl px-4 pb-16 pt-7 sm:px-6 lg:px-8">
    <Link href="/customer/explore" className="text-sm font-semibold text-[#527647] hover:underline">← Back to explore</Link>
    {loading ? <div className="mt-6 grid animate-pulse gap-8 rounded-3xl bg-white p-5 md:grid-cols-2"><div className="aspect-square rounded-2xl bg-[#e9ede5]"/><div className="space-y-4 py-4"><div className="h-5 w-1/3 rounded bg-[#e9ede5]"/><div className="h-10 w-3/4 rounded bg-[#e9ede5]"/><div className="h-24 rounded bg-[#e9ede5]"/></div></div> : error ? <div role="alert" className="mt-6 rounded-2xl border border-[#edd8d1] bg-white p-8 text-center"><h1 className="text-xl font-bold">Food details unavailable</h1><p className="mt-2 text-sm text-[#955444]">{error}</p><Link href="/customer/explore" className="mt-4 inline-block font-semibold text-[#527647] underline">Browse available foods</Link></div> : food && <article className="mt-6 overflow-hidden rounded-3xl border border-[#e7ebe3] bg-white shadow-sm">
      <div className="grid md:grid-cols-[1.05fr_.95fr]">
        <div className="relative min-h-72 bg-[#edf1e8] md:min-h-[520px]"> <Image src={food.image_url || "/product-image-fallback.svg"} alt={food.name} fill unoptimized referrerPolicy="no-referrer" className="object-cover"/></div>
        <div className="p-6 sm:p-9 lg:p-12"><p className="text-xs font-bold uppercase tracking-[0.16em] text-[#7b8b73]">{food.category}</p><h1 className="mt-3 text-3xl font-bold leading-tight tracking-tight sm:text-4xl">{food.name}</h1><p className="mt-3 text-sm text-[#717d70]">Prepared by <span className="font-semibold text-[#3c4f3c]">{food.chef_name}</span></p><div className="mt-6 flex flex-wrap items-center gap-3"><span className="text-2xl font-bold text-[#45653e]">৳{Number(food.price).toFixed(2)}</span><span className="rounded-full bg-[#edf3e8] px-3 py-1.5 text-xs font-bold text-[#45653e]">{food.is_available ? "Available" : "Unavailable"}</span><span className="text-xs text-[#828b7f]">{food.rating === null ? "Not rated yet" : `★ ${food.rating.toFixed(1)} (${food.review_count})`}</span></div>
          {food.description && <div className="mt-7"><h2 className="text-sm font-bold">About this dish</h2><p className="mt-2 whitespace-pre-line text-sm leading-6 text-[#687367]">{food.description}</p></div>}
          <div className="mt-7 rounded-2xl bg-[#f7f8f4] p-4"><h2 className="text-sm font-bold">Ingredients</h2><p className="mt-2 whitespace-pre-line text-sm leading-6 text-[#687367]">{food.ingredients.trim() || "Ingredient information has not been provided."}</p></div>
          <div className="mt-4 rounded-2xl border border-[#ecefe9] p-4"><h2 className="text-sm font-bold">Allergen information</h2><p className="mt-2 whitespace-pre-line text-sm leading-6 text-[#687367]">{food.allergens.trim() || "Allergen details have not been provided."}</p></div>
          <div className="mt-4 rounded-2xl border border-[#ecefe9] p-4"><h2 className="text-sm font-bold">Estimated nutrition</h2>{food.nutrition_estimate ? <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">{Object.entries(food.nutrition_estimate).map(([key,value]) => <div key={key} className="flex justify-between gap-2"><dt className="capitalize text-[#758072]">{key}</dt><dd className="font-medium">{value}</dd></div>)}</dl> : <p className="mt-2 text-sm text-[#758072]">Nutrition estimates have not been provided for this dish.</p>}</div>
          <label className="mt-6 block text-sm font-semibold">Quantity<input data-voice-quantity type="number" min={1} max={1000} step={1} value={quantity} onChange={(event) => setQuantity(Math.max(1, Number(event.target.value) || 1))} className="mt-1.5 h-11 w-28 rounded-lg border border-[#dfe3dc] px-3"/></label>{cartMessage && <p role="status" className="mt-5 rounded-lg bg-[#f2f5ee] p-3 text-sm text-[#45653e]">{cartMessage}</p>}<button data-voice-action="add-to-cart" type="button" disabled={addingToCart} onClick={() => void addToCart()} className="mt-4 w-full rounded-xl bg-[#587c48] px-5 py-4 text-sm font-bold text-white disabled:opacity-60">{addingToCart ? "Adding…" : "Add to cart"}</button>
        </div>
      </div>
    </article>}
    {food && !error && <ProductReviews path={`foods/${food.id}/reviews/`}/>}
  </div></CustomerShell>;
}
