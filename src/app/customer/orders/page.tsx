"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CustomerShell } from "../../components/customer-shell";
import { getCustomerOrder, getCustomerOrders, type CustomerOrder, type CustomerOrderSummary, type OrderStatus } from "../../components/customer-orders-api";
import { CustomerReviewForm } from "../../components/customer-review-form";

const money = (value: string) => Number(value).toFixed(2);
const statusStyle = (status: OrderStatus) => status === "Cancelled" || status === "Rejected"
  ? "bg-[#f7e9e5] text-[#a65c4d]"
  : status === "Completed"
    ? "bg-[#e9eee6] text-[#58704d]"
      : status === "Partially completed"
        ? "bg-[#f8f0df] text-[#91713a]"
    : "bg-[#edf2e8] text-[#45633e]";

export default function CustomerOrdersPage() {
  const [orders, setOrders] = useState<CustomerOrderSummary[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<CustomerOrder | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refreshOrders = useCallback((signal?: AbortSignal) => {
    void getCustomerOrders(signal).then((data) => {
      setOrders(data);
      setError("");
    }).catch((cause) => {
      if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "Your orders could not be loaded.");
    }).finally(() => {
      if (!signal?.aborted) setLoading(false);
    });
  }, []);

  const openOrder = useCallback(async (orderNumber: string, updateUrl = true) => {
    setDetailLoading(true);
    setDetailError("");
    if (updateUrl) {
      const url = new URL(window.location.href);
      url.searchParams.set("order", orderNumber);
      window.history.pushState({}, "", url);
    }
    try {
      setSelectedOrder(await getCustomerOrder(orderNumber));
    } catch (cause) {
      setSelectedOrder(null);
      setDetailError(cause instanceof Error ? cause.message : "Order details could not be loaded.");
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      refreshOrders(controller.signal);
      const orderNumber = new URLSearchParams(window.location.search).get("order");
      if (orderNumber) void openOrder(orderNumber, false);
    }, 0);
    const interval = window.setInterval(() => refreshOrders(), 12000);
    const handleFocus = () => refreshOrders();
    window.addEventListener("focus", handleFocus);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      window.removeEventListener("focus", handleFocus);
      controller.abort();
    };
  }, [openOrder, refreshOrders]);

  const selectedOrderNumber = selectedOrder?.order_number;
  useEffect(() => {
    if (!selectedOrderNumber) return;
    let active = true;
    const refreshDetails = async () => {
      try {
        const order = await getCustomerOrder(selectedOrderNumber);
        if (active) setSelectedOrder(order);
      } catch (cause) {
        if (active) setDetailError(cause instanceof Error ? cause.message : "Order details could not be refreshed.");
      }
    };
    const interval = window.setInterval(() => { void refreshDetails(); }, 8000);
    window.addEventListener("focus", refreshDetails);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshDetails);
    };
  }, [selectedOrderNumber]);

  useEffect(() => {
    const handlePopState = () => {
      const orderNumber = new URLSearchParams(window.location.search).get("order");
      if (orderNumber) void openOrder(orderNumber, false);
      else { setSelectedOrder(null); setDetailError(""); }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [openOrder]);

  const placed = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search).get("placed") === "1";

  return <CustomerShell active="orders"><div className="mx-auto max-w-5xl px-4 pb-16 pt-8 sm:px-6 lg:px-8">
    <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#7b8b73]">Customer</p><h1 className="mt-2 text-3xl font-bold sm:text-4xl">My orders</h1><p className="mt-2 text-sm text-[#758072]">Track orders placed with home chefs and the grocery catalog.</p>
    {placed && <p role="status" className="mt-5 rounded-xl border border-[#dce8d5] bg-[#f2f7ee] p-4 text-sm font-semibold text-[#45633e]">Your order was placed successfully. You can track its status below.</p>}
    {error && <p role="alert" className="mt-5 rounded-xl border border-[#edd8d1] bg-[#fff8f5] p-4 text-sm text-[#955444]">{error}</p>}
    {selectedOrder && <section id="order-details" className="mt-7 rounded-2xl border border-[#dce8d5] bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs text-[#758072]">{new Date(selectedOrder.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" })}</p><h2 className="mt-1 text-xl font-bold">Order {selectedOrder.order_number}</h2></div><span className={`rounded-full px-3 py-1.5 text-xs font-bold ${statusStyle(selectedOrder.status)}`}>{selectedOrder.status}</span></div>
      <p className="mt-2 text-sm text-[#758072]">Payment: {selectedOrder.payment_method === "cash_on_delivery" ? "Cash on Delivery" : selectedOrder.payment_method}</p>
      <div className="divide-y divide-[#edf0e9] border-y border-[#edf0e9]">{selectedOrder.items.map((item) => <div key={item.id} className="py-3"><div className="flex justify-between gap-4 text-sm"><div><p className="font-semibold">{item.product_name}</p><p className="mt-1 text-xs text-[#758072]">{item.quantity} × ৳{money(item.unit_price)} · {item.seller_name}</p></div><p className="font-semibold">৳{money(item.line_total)}</p></div><CustomerReviewForm orderItemId={item.id} canReview={item.can_review} review={item.review} onReviewed={() => void openOrder(selectedOrder.order_number, false)}/></div>)}</div>
      <p className="mt-4 text-right font-bold">Total: ৳{money(selectedOrder.total_amount)}</p>
      <div className="mt-5 rounded-xl bg-[#f7f8f4] p-4 text-sm"><h3 className="font-bold">Delivery information</h3><p className="mt-2">{selectedOrder.delivery_name} · {selectedOrder.delivery_phone}</p><p className="mt-1 text-[#687367]">{selectedOrder.delivery_address}</p></div>
      {selectedOrder.chef_orders.length > 0 && <div className="mt-5"><h3 className="font-bold">Chef fulfillment timeline</h3><div className="mt-3 space-y-4">{selectedOrder.chef_orders.map((part) => <section key={part.id} className="rounded-xl border border-[#edf0e9] p-4"><div className="flex flex-wrap justify-between gap-2"><h4 className="font-semibold">{part.chef_name}</h4><span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusStyle(part.status)}`}>{part.status}</span></div><ol className="mt-3 space-y-3 border-l-2 border-[#dce8d5] pl-4">{part.status_history.map((event, index) => <li key={`${event.created_at}-${index}`} className="relative text-sm"><span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-[#587c48]"/><p className="font-medium">{event.is_baseline ? `Tracking baseline: ${event.status}` : event.from_status ? `${event.from_status} → ${event.status}` : `Order placed: ${event.status}`}</p><p className="mt-0.5 text-xs text-[#758072]">{new Date(event.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" })}</p>{event.reason && <p className="mt-1 text-sm text-[#955444]">Reason: {event.reason}</p>}</li>)}</ol></section>)}</div></div>}
      {selectedOrder.central_fulfillments.map((part) => <p key={`${part.product_name}-${part.quantity}`} className="mt-3 text-sm text-[#758072]">Central item {part.product_name}: {part.status} (managed separately)</p>)}
    </section>}
    {detailLoading && <div className="mt-5 rounded-xl bg-white p-4 text-sm text-[#758072]">Loading order details…</div>}{detailError && <p role="alert" className="mt-5 rounded-xl border border-[#edd8d1] bg-[#fff8f5] p-4 text-sm text-[#955444]">{detailError}</p>}
    {loading ? <div className="mt-7 animate-pulse rounded-2xl bg-white p-8 text-sm text-[#758072]">Loading orders…</div>
      : orders.length ? <section className="mt-7 space-y-3">{orders.map((order) => <article data-voice-kind="order" data-voice-context-id={order.order_number} data-voice-label={`Order ${order.order_number}`} key={order.order_number} className="rounded-2xl border border-[#e7ebe3] bg-white p-5 transition hover:border-[#cbd7c3] hover:shadow-sm"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs text-[#758072]">{new Date(order.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" })}</p><h2 className="mt-1 font-bold">Order {order.order_number}</h2><p className="mt-1 text-sm text-[#758072]">{order.item_count} {order.item_count === 1 ? "item" : "items"} · Cash on Delivery</p></div><div className="flex items-center gap-3"><span className={`rounded-full px-3 py-1.5 text-xs font-bold ${statusStyle(order.status)}`}>{order.status}</span><span className="font-bold">৳{money(order.total_amount)}</span></div></div><button data-voice-open-order type="button" onClick={() => void openOrder(order.order_number)} className="mt-3 text-xs font-semibold text-[#527647] hover:underline">View order details →</button></article>)}</section>
        : <section className="mt-7 rounded-2xl border border-dashed border-[#d9dfd4] bg-white px-6 py-14 text-center"><h2 className="text-xl font-bold">No orders yet</h2><p className="mt-2 text-sm text-[#758072]">Your confirmed orders will appear here.</p><div className="mt-5 flex justify-center gap-3"><Link href="/customer/explore" className="rounded-full bg-[#587c48] px-5 py-3 text-sm font-bold text-white">Explore food</Link><Link href="/customer/grocery" className="rounded-full border border-[#dfe5dc] px-5 py-3 text-sm font-bold">Shop groceries</Link></div></section>}
  </div></CustomerShell>;
}
