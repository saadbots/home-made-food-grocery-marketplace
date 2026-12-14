"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CustomerShell } from "../../components/customer-shell";
import {
  CART_UPDATED_EVENT,
  getCustomerCart,
  notifyCartUpdated,
  removeCustomerCartItem,
  updateCustomerCartItem,
  type CustomerCart,
} from "../../components/customer-cart-api";

const money = (value: string | number) => Number(value).toFixed(2);

export default function CustomerCartPage() {
  const [cart, setCart] = useState<CustomerCart | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyItem, setBusyItem] = useState<number | null>(null);
  const [error, setError] = useState("");
  const checkoutReady = Boolean(cart?.items.length) && Boolean(cart?.items.every((item) => item.available && !item.availability_message));

  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const result = await getCustomerCart(signal);
      if (!signal?.aborted) { setCart(result); setError(""); }
    } catch (cause) {
      if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "Your cart could not be loaded.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const initialRefresh = window.setTimeout(() => { void refresh(controller.signal); }, 0);
    const onUpdated = () => { void refresh(); };
    window.addEventListener(CART_UPDATED_EVENT, onUpdated);
    window.addEventListener("focus", onUpdated);
    return () => {
      window.clearTimeout(initialRefresh);
      controller.abort();
      window.removeEventListener(CART_UPDATED_EVENT, onUpdated);
      window.removeEventListener("focus", onUpdated);
    };
  }, [refresh]);

  async function changeQuantity(itemId: number, quantity: number) {
    setBusyItem(itemId); setError("");
    try {
      setCart(await updateCustomerCartItem(itemId, quantity));
      notifyCartUpdated();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The quantity could not be updated.");
      await refresh();
    } finally { setBusyItem(null); }
  }

  async function removeItem(itemId: number) {
    setBusyItem(itemId); setError("");
    try {
      await removeCustomerCartItem(itemId);
      if (cart) setCart({ ...cart, items: cart.items.filter((item) => item.id !== itemId) });
      notifyCartUpdated();
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The item could not be removed.");
    } finally { setBusyItem(null); }
  }

  return <CustomerShell active="cart">
    <div className="mx-auto max-w-6xl px-4 pb-16 pt-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-[#7b8b73]">Customer</p><h1 className="mt-2 text-3xl font-bold sm:text-4xl">Your cart</h1><p className="mt-2 text-sm text-[#758072]">Review your selected food and grocery items.</p></div>
        <button type="button" onClick={() => { setLoading(true); void refresh(); }} className="rounded-full border border-[#dfe5dc] px-4 py-2 text-sm font-semibold">Refresh cart</button>
      </div>
      {error && <p role="alert" className="mt-5 rounded-xl border border-[#edd8d1] bg-[#fff8f5] p-4 text-sm text-[#955444]">{error}</p>}
      {loading ? <div className="mt-7 animate-pulse rounded-2xl bg-white p-8 text-sm text-[#758072]">Loading your cart…</div>
        : !cart?.items.length ? <section className="mt-7 rounded-2xl border border-dashed border-[#d9dfd4] bg-white px-6 py-16 text-center"><div className="text-4xl" aria-hidden="true">🛒</div><h2 className="mt-4 text-xl font-bold">Your cart is empty</h2><p className="mt-2 text-sm text-[#758072]">Browse home-cooked food or groceries and add something you like.</p><div className="mt-6 flex flex-wrap justify-center gap-3"><Link href="/customer/explore" className="rounded-full bg-[#587c48] px-5 py-3 text-sm font-bold text-white">Explore food</Link><Link href="/customer/grocery" className="rounded-full border border-[#dfe5dc] px-5 py-3 text-sm font-bold">Shop groceries</Link></div></section>
        : <div className="mt-7 grid items-start gap-6 lg:grid-cols-[1fr_320px]">
          <section className="space-y-3" aria-label="Cart items">
            {cart.items.map((item) => {
              const productHref = item.product_type === "food" ? `/customer/food/${item.product_id}` : `/customer/grocery/${item.product_id}`;
              const maximum = item.product_type === "grocery" ? item.stock_quantity ?? 0 : 1000;
              return <article data-voice-kind="item" data-voice-context-id={String(item.id)} data-voice-label={item.name} key={item.id} className={`rounded-2xl border bg-white p-4 sm:p-5 ${item.available ? "border-[#e7ebe3]" : "border-[#eedbd5]"}`}>
                <div className="flex flex-wrap gap-4">
                  <Link href={productHref} className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-[#edf1e8] sm:h-28 sm:w-28"><Image src={item.image_url || "/product-image-fallback.svg"} alt={item.name} fill unoptimized sizes="112px" className="object-cover"/></Link>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-2"><div><Link href={productHref} className="font-bold hover:underline">{item.name}</Link><p className="mt-1 text-xs text-[#758072]">{item.product_type === "food" ? "Food" : "Grocery"} · {item.seller_name}</p></div><p className="shrink-0 text-sm font-bold text-[#45653e]">৳{money(item.unit_price)}{item.unit && <span className="font-medium text-[#758072]"> / {item.unit}</span>}</p></div>
                    {item.availability_message && <p role="status" className={`mt-2 text-xs font-semibold ${item.available ? "text-[#8a6d31]" : "text-[#955444]"}`}>{item.availability_message}</p>}
                    {item.available && item.product_type === "grocery" && <p className="mt-1 text-xs text-[#758072]">{item.stock_quantity} in stock</p>}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2"><button data-voice-action="decrease-quantity" data-voice-context-id={String(item.id)} type="button" aria-label={`Decrease ${item.name} quantity`} disabled={!item.available || busyItem === item.id || item.quantity <= 1} onClick={() => void changeQuantity(item.id, item.quantity - 1)} className="h-8 w-8 rounded-full border disabled:opacity-40">−</button><span className="min-w-6 text-center text-sm font-bold" aria-live="polite">{item.quantity}</span><button data-voice-action="increase-quantity" data-voice-context-id={String(item.id)} type="button" aria-label={`Increase ${item.name} quantity`} disabled={!item.available || busyItem === item.id || item.quantity >= maximum} onClick={() => void changeQuantity(item.id, item.quantity + 1)} className="h-8 w-8 rounded-full border disabled:opacity-40">+</button></div>
                      <div className="flex items-center gap-4"><p className="text-sm font-bold">৳{money(item.subtotal)}</p><button data-voice-action="remove-item" data-voice-context-id={String(item.id)} type="button" disabled={busyItem === item.id} onClick={() => void removeItem(item.id)} className="text-xs font-semibold text-[#955444] underline disabled:opacity-50">Remove</button></div>
                    </div>
                  </div>
                </div>
              </article>;
            })}
          </section>
          <aside className="rounded-2xl border border-[#e7ebe3] bg-white p-5 lg:sticky lg:top-24"><h2 className="text-lg font-bold">Cart summary</h2><div className="mt-4 flex justify-between text-sm text-[#687367]"><span>Items</span><span>{cart.item_count}</span></div><div className="mt-3 flex justify-between border-t border-[#edf0e9] pt-4 text-base font-bold"><span>Subtotal</span><span>৳{money(cart.subtotal)}</span></div><p className="mt-3 text-xs leading-5 text-[#758072]">Prices are checked again before the order is placed. Payment is Cash on Delivery.</p><Link href="/customer/checkout" aria-disabled={!checkoutReady} tabIndex={checkoutReady ? 0 : -1} className={`mt-5 block rounded-full px-5 py-3 text-center text-sm font-bold text-white ${checkoutReady ? "bg-[#587c48] hover:bg-[#486a3d]" : "pointer-events-none bg-[#a8b3a2]"}`}>Checkout</Link>{!checkoutReady && <p className="mt-3 text-xs text-[#955444]">Remove unavailable items or reduce quantities to match current stock before checkout.</p>}</aside>
        </div>}
    </div>
  </CustomerShell>;
}
