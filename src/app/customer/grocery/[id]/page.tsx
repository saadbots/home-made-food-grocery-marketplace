"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { CustomerShell } from "../../../components/customer-shell";
import { GroceryProduct, marketplaceGet } from "../../../components/marketplace-api";
import { addCustomerCartItem, notifyCartUpdated } from "../../../components/customer-cart-api";
import { ProductReviews } from "../../../components/product-reviews";

export default function GroceryDetailsPage() {
  const params = useParams<{ id: string }>();
  const [product, setProduct] = useState<GroceryProduct | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cartMessage, setCartMessage] = useState("");
  const [addingToCart, setAddingToCart] = useState(false);
  const [quantity, setQuantity] = useState(1);
  useEffect(() => {
    const controller = new AbortController();
    void marketplaceGet<GroceryProduct>(`grocery-products/${encodeURIComponent(params.id)}/`, controller.signal).then(setProduct).catch((cause) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Product could not be loaded."); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [params.id]);

  async function addToCart() {
    if (!product) return;
    setAddingToCart(true); setCartMessage("");
    try {
      await addCustomerCartItem("grocery", product.id, quantity);
      notifyCartUpdated();
      setCartMessage("Added to your cart.");
    } catch (cause) {
      setCartMessage(cause instanceof Error ? cause.message : "This grocery product could not be added to your cart.");
    } finally { setAddingToCart(false); }
  }
  return <CustomerShell active="grocery"><div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8"><Link href="/customer/grocery" className="text-sm font-semibold text-[#527647]">← Back to groceries</Link>
    {loading ? <div className="mt-6 h-96 animate-pulse rounded-3xl bg-white"/> : error || !product ? <div role="alert" className="mt-6 rounded-2xl bg-white p-8 text-center"><h1 className="text-2xl font-bold">Grocery item unavailable</h1><p className="mt-2 text-sm text-[#778174]">{error || "This item may no longer be published."}</p></div> : <article className="mt-6 grid gap-8 overflow-hidden rounded-3xl border border-[#e7ebe3] bg-white p-5 shadow-sm md:grid-cols-2 md:p-8"><div className="relative min-h-64 overflow-hidden rounded-2xl bg-[#edf1e9] md:min-h-[390px]"><Image src={product.image_url || "/product-image-fallback.svg"} alt={product.name} fill unoptimized sizes="(max-width: 768px) 100vw, 50vw" className="object-cover"/></div><div className="flex flex-col py-2"><p className="text-xs font-bold uppercase tracking-wider text-[#7b8b73]">{product.category}</p><h1 className="mt-2 text-3xl font-bold">{product.name}</h1><p className="mt-3 text-2xl font-bold text-[#385338]">৳{product.price}<span className="text-base font-medium text-[#7e887a]"> / {product.unit}</span></p><p className="mt-2 text-xs text-[#828b7f]">{product.rating === null ? "Not rated yet" : `★ ${product.rating.toFixed(1)} (${product.review_count})`}</p><p className="mt-5 leading-7 text-[#667064]">{product.description || "No description provided."}</p><dl className="mt-6 space-y-3 border-t border-[#edf0e9] pt-5 text-sm"><div className="flex justify-between gap-4"><dt className="text-[#798276]">Seller</dt><dd className="text-right font-semibold">{product.source_label}</dd></div><div className="flex justify-between gap-4"><dt className="text-[#798276]">Availability</dt><dd className="font-semibold">{product.is_available && product.stock_quantity > 0 ? `${product.stock_quantity} in stock` : "Unavailable"}</dd></div></dl><label className="mt-6 block text-sm font-semibold">Quantity<input data-voice-quantity type="number" min={1} max={Math.max(1, product.stock_quantity)} step={1} value={quantity} onChange={(event) => setQuantity(Math.max(1, Math.min(product.stock_quantity || 1, Number(event.target.value) || 1)))} className="mt-1.5 h-11 w-28 rounded-lg border border-[#dfe3dc] px-3"/></label>{cartMessage && <p role="status" className="mt-5 rounded-lg bg-[#f2f5ee] p-3 text-sm text-[#45653e]">{cartMessage}</p>}<button data-voice-action="add-to-cart" type="button" disabled={addingToCart} onClick={() => void addToCart()} className="mt-auto rounded-full bg-[#587c48] px-5 py-3 text-sm font-bold text-white disabled:opacity-60">{addingToCart ? "Adding…" : "Add to cart"}</button></div></article>}
    {product && !error && <ProductReviews path={`grocery-products/${product.id}/reviews/`}/>}
  </div></CustomerShell>;
}
