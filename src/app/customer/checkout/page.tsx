"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";
import { useAuth } from "../../components/auth-context";
import { CustomerShell } from "../../components/customer-shell";
import { getCustomerCart, notifyCartUpdated, type CustomerCart } from "../../components/customer-cart-api";
import { placeCustomerOrder } from "../../components/customer-orders-api";
import { VoiceFormControls } from "../../components/voice-form-controls";
import { consumeVoiceConfirmation } from "../../components/voice-confirmation";

const money = (value: string | number) => Number(value).toFixed(2);

export default function CustomerCheckoutPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [cart, setCart] = useState<CustomerCart | null>(null);
  const [deliveryName, setDeliveryName] = useState(user?.name ?? "");
  const [deliveryPhone, setDeliveryPhone] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [loading, setLoading] = useState(true);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState("");
  const requestKey = useRef<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void getCustomerCart(controller.signal).then(setCart).catch((cause) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Your cart could not be loaded.");
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, []);

  const readyToPlace = Boolean(cart?.items.length) && Boolean(cart?.items.every((item) => item.available && !item.availability_message));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!readyToPlace) {
      setError("Some items are unavailable or exceed current stock. Return to your cart and update them.");
      return;
    }
    if (!consumeVoiceConfirmation(event.currentTarget) && !window.confirm("Place this Cash on Delivery order using the delivery details shown?")) return;
    setPlacing(true); setError("");
    requestKey.current ??= crypto.randomUUID();
    try {
      const order = await placeCustomerOrder({
        delivery_name: deliveryName,
        delivery_phone: deliveryPhone,
        delivery_address: deliveryAddress,
      }, requestKey.current);
      notifyCartUpdated();
      router.replace(`/customer/orders?order=${encodeURIComponent(order.order_number)}&placed=1`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The order could not be placed. Your cart is still saved.");
    } finally { setPlacing(false); }
  }

  return <CustomerShell active="cart">
    <div className="mx-auto max-w-6xl px-4 pb-16 pt-8 sm:px-6 lg:px-8">
      <Link href="/customer/cart" className="text-sm font-semibold text-[#527647]">← Back to cart</Link>
      <div className="mt-4"><p className="text-xs font-bold uppercase tracking-[0.16em] text-[#7b8b73]">Cash on Delivery</p><h1 className="mt-2 text-3xl font-bold sm:text-4xl">Checkout</h1><p className="mt-2 text-sm text-[#758072]">Confirm your delivery details and order summary.</p></div>
      {error && <p role="alert" className="mt-5 rounded-xl border border-[#edd8d1] bg-[#fff8f5] p-4 text-sm text-[#955444]">{error}</p>}
      {loading ? <div className="mt-7 animate-pulse rounded-2xl bg-white p-8 text-sm text-[#758072]">Loading checkout…</div>
        : !cart?.items.length ? <section className="mt-7 rounded-2xl border border-dashed border-[#d9dfd4] bg-white p-10 text-center"><h2 className="text-xl font-bold">Your cart is empty</h2><Link href="/customer/grocery" className="mt-4 inline-block font-semibold text-[#527647] underline">Continue shopping</Link></section>
          : <form ref={formRef} onSubmit={submit} className="mt-7 grid items-start gap-6 lg:grid-cols-[1fr_390px]">
            <div className="lg:col-span-2"><VoiceFormControls formRef={formRef}/></div>
            <div className="space-y-5">
              <section className="rounded-2xl border border-[#e7ebe3] bg-white p-5 sm:p-6"><h2 className="text-lg font-bold">Delivery details</h2><div className="mt-4 grid gap-4"><label className="text-sm font-semibold">Delivery name<input required minLength={2} maxLength={100} value={deliveryName} onChange={(event) => setDeliveryName(event.target.value)} autoComplete="name" className="mt-1.5 block h-11 w-full rounded-lg border border-[#dfe5dc] px-3 font-normal"/></label><label className="text-sm font-semibold">Phone number<input required minLength={7} maxLength={30} type="tel" value={deliveryPhone} onChange={(event) => setDeliveryPhone(event.target.value)} autoComplete="tel" placeholder="e.g. 01XXXXXXXXX" className="mt-1.5 block h-11 w-full rounded-lg border border-[#dfe5dc] px-3 font-normal"/></label><label className="text-sm font-semibold">Delivery address<textarea required minLength={8} maxLength={500} rows={3} value={deliveryAddress} onChange={(event) => setDeliveryAddress(event.target.value)} autoComplete="street-address" placeholder="House, street, area, city" className="mt-1.5 block w-full rounded-lg border border-[#dfe5dc] p-3 font-normal"/></label></div></section>
              <section className="rounded-2xl border border-[#e7ebe3] bg-white p-5 sm:p-6"><h2 className="text-lg font-bold">Payment method</h2><div className="mt-4 flex items-start gap-3 rounded-xl border border-[#dfe8d6] bg-[#f5f8f2] p-4"><span className="mt-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#587c48]"><span className="h-2.5 w-2.5 rounded-full bg-[#587c48]"/></span><div><p className="text-sm font-bold">Cash on Delivery</p><p className="mt-1 text-xs text-[#758072]">Pay in cash when your order arrives.</p></div></div></section>
            </div>
            <aside className="rounded-2xl border border-[#e7ebe3] bg-white p-5 lg:sticky lg:top-24"><h2 className="text-lg font-bold">Order summary</h2><div className="mt-4 space-y-4">{cart.items.map((item) => <div key={item.id} className="flex gap-3"><div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-[#edf1e8]"><Image src={item.image_url || "/product-image-fallback.svg"} alt={item.name} fill unoptimized sizes="64px" className="object-cover"/></div><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{item.name}</p><p className="mt-0.5 text-xs text-[#758072]">{item.seller_name}</p><p className="mt-1 text-xs text-[#758072]">{item.quantity} × ৳{money(item.unit_price)}{item.unit && ` / ${item.unit}`}</p></div><p className="shrink-0 text-sm font-bold">৳{money(item.subtotal)}</p></div>)}</div><div className="mt-5 space-y-2 border-t border-[#edf0e9] pt-4 text-sm"><div className="flex justify-between"><span className="text-[#687367]">Subtotal</span><span>৳{money(cart.subtotal)}</span></div><div className="flex justify-between"><span className="text-[#687367]">Delivery fee</span><span>Not configured</span></div><div className="flex justify-between pt-2 text-base font-bold"><span>Total</span><span>৳{money(cart.subtotal)}</span></div></div><p className="mt-3 text-xs leading-5 text-[#758072]">No delivery fee is configured, so the current total equals the item subtotal. The server will recheck prices and stock before ordering.</p><button data-voice-action="place-order" type="submit" disabled={placing || !readyToPlace} className="mt-5 w-full rounded-full bg-[#587c48] px-5 py-3.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">{placing ? "Placing order…" : "Place order · Cash on Delivery"}</button>{!readyToPlace && <p className="mt-3 text-xs text-[#955444]">Update unavailable items in your cart before continuing.</p>}</aside>
          </form>}
    </div>
  </CustomerShell>;
}
