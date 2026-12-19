"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { API_ROOT } from "@/shared/auth/auth-context";
import { apiFetch } from "@/shared/api/api-client";
import { VoiceFormControls } from "@/features/voice/voice-form-controls";
import type { ChefOrderStatusEvent, OrderStatus } from "@/features/orders/customer-api";

type CheckoutItem = {
  id: number;
  product_type: "food" | "grocery";
  product_name: string;
  unit_label: string;
  unit_price: string;
  quantity: number;
  line_total: string;
};

type CheckoutOrder = {
  id: number;
  order_number: string;
  created_at: string;
  delivery_name: string;
  delivery_phone: string;
  delivery_address: string;
  payment_method: "cash_on_delivery";
  status: OrderStatus;
  subtotal: string;
  items: CheckoutItem[];
  status_history: ChefOrderStatusEvent[];
};

const nextStatus: Partial<Record<OrderStatus, OrderStatus>> = {
  New: "Accepted",
  Accepted: "Preparing",
  Preparing: "Ready for pickup",
  "Ready for pickup": "Completed",
};

const statusStyle = (status: OrderStatus) => status === "Cancelled" || status === "Rejected"
  ? "bg-[#f7e9e5] text-[#a65c4d]"
  : status === "Completed"
    ? "bg-[#e9eee6] text-[#58704d]"
    : "bg-[#edf2e8] text-[#45633e]";

const money = (value: string) => Number(value).toFixed(2);

async function requestOrders(path: string, init?: RequestInit) {
  const response = await apiFetch(`${API_ROOT}/chef/checkout-orders/${path}`, init);
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message = body && typeof body === "object"
      ? Object.values(body as Record<string, unknown>).flat().join(" ")
      : "Customer orders could not be loaded.";
    throw new Error(String(message || "Customer orders could not be loaded."));
  }
  return body;
}

export function ChefCheckoutOrdersSection({ search }: { search: string }) {
  const [orders, setOrders] = useState<CheckoutOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyOrder, setBusyOrder] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [rejectingOrder, setRejectingOrder] = useState<CheckoutOrder | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const rejectionFormRef = useRef<HTMLFormElement>(null);

  const load = useCallback(async () => {
    try {
      const data = await requestOrders("");
      setOrders(data as CheckoutOrder[]);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Customer orders could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    const interval = window.setInterval(() => { void load(); }, 15000);
    window.addEventListener("focus", load);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      window.removeEventListener("focus", load);
    };
  }, [load]);

  const visibleOrders = useMemo(() => {
    const query = search.trim().toLowerCase();
    return orders.filter((order) => !query || [
      order.order_number,
      order.delivery_name,
      order.delivery_phone,
      order.delivery_address,
      ...order.items.map((item) => item.product_name),
    ].join(" ").toLowerCase().includes(query));
  }, [orders, search]);

  async function updateStatus(order: CheckoutOrder, status: OrderStatus, reason = "") {
    setBusyOrder(order.id);
    setError("");
    setNotice("");
    try {
      const updated = await requestOrders(`${order.id}/status/`, {
        method: "PATCH",
        body: JSON.stringify({ status, ...(reason ? { reason } : {}) }),
      }) as CheckoutOrder;
      setOrders((current) => current.map((item) => item.id === updated.id ? updated : item));
      setNotice(`${order.order_number} updated to ${status}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Order status could not be updated.");
    } finally {
      setBusyOrder(null);
    }
  }

  function requestRejectionReason(order: CheckoutOrder) {
    setRejectionReason("");
    setRejectingOrder(order);
  }

  function submitRejection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rejectingOrder || !rejectionReason.trim()) return;
    const order = rejectingOrder;
    setRejectingOrder(null);
    void updateStatus(order, "Rejected", rejectionReason.trim());
  }

  function requestCancellation(order: CheckoutOrder) {
    if (!window.confirm(`Cancel order ${order.order_number}?`)) return;
    const reason = window.prompt("Cancellation reason (optional):");
    void updateStatus(order, "Cancelled", reason?.trim() ?? "");
  }

  return <section aria-labelledby="checkout-orders-heading" className="mt-7">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-[#809076]">Online checkout</p>
        <h3 id="checkout-orders-heading" className="mt-1 text-xl font-bold">Customer orders</h3>
        <p className="mt-1 text-xs text-[#7a8377]">New orders appear here alongside your existing Orders workflow.</p>
      </div>
      <span className="text-xs text-[#758072]">Cash on Delivery</span>
    </div>

    {notice && <p role="status" className="mt-4 rounded-xl bg-[#edf4e9] p-3 text-sm text-[#42613a]">{notice}</p>}
    {error && <p role="alert" className="mt-4 rounded-xl bg-[#fff1ed] p-3 text-sm text-[#955444]">{error}</p>}
    {loading ? <div className="mt-4 animate-pulse rounded-2xl bg-white p-6 text-sm text-[#758072]">Loading customer checkout orders…</div>
      : visibleOrders.length ? <div className="mt-4 space-y-4">{visibleOrders.map((order) => <article data-voice-kind="order" data-voice-context-id={String(order.id)} data-voice-label={`Order ${order.order_number}`} key={order.id} className="rounded-2xl border border-[#e7ebe3] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><p className="text-xs text-[#758072]">{new Date(order.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" })}</p><h4 className="mt-1 font-bold">Order {order.order_number}</h4></div>
          <span className={`rounded-full px-3 py-1.5 text-xs font-bold ${statusStyle(order.status)}`}>{order.status}</span>
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-[1fr_1.2fr]">
          <div className="rounded-xl bg-[#f7f8f4] p-4"><h5 className="text-sm font-bold">Delivery details</h5><p className="mt-2 text-sm font-semibold">{order.delivery_name}</p><a href={`tel:${order.delivery_phone}`} className="mt-1 block text-sm text-[#527647] underline">{order.delivery_phone}</a><p className="mt-2 whitespace-pre-line text-sm leading-6 text-[#687367]">{order.delivery_address}</p><p className="mt-3 text-xs text-[#758072]">Payment: Cash on Delivery</p></div>
          <div><h5 className="text-sm font-bold">Your items</h5><div className="mt-2 divide-y divide-[#edf0e9]">{order.items.map((item) => <div key={item.id} className="flex justify-between gap-3 py-2 text-sm"><div><p className="font-semibold">{item.product_name}</p><p className="text-xs text-[#758072]">{item.product_type === "food" ? "Food" : "Grocery"} · {item.quantity} × ৳{money(item.unit_price)}{item.unit_label && ` / ${item.unit_label}`}</p></div><p className="shrink-0 font-bold">৳{money(item.line_total)}</p></div>)}</div><p className="mt-3 flex justify-between border-t border-[#edf0e9] pt-3 text-sm font-bold"><span>Your subtotal</span><span>৳{money(order.subtotal)}</span></p></div>
        </div>
        <div className="mt-5"><h5 className="text-sm font-bold">Status timeline</h5><ol className="mt-3 space-y-3 border-l-2 border-[#dce8d5] pl-4">{order.status_history.map((event, index) => <li key={`${event.created_at}-${index}`} className="relative text-sm"><span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-[#587c48]"/><p className="font-medium">{event.is_baseline ? `Tracking baseline: ${event.status}` : event.from_status ? `${event.from_status} → ${event.status}` : `Order placed: ${event.status}`}</p><p className="mt-0.5 text-xs text-[#758072]">{new Date(event.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" })}</p>{event.reason && <p className="mt-1 text-sm text-[#955444]">Reason: {event.reason}</p>}</li>)}</ol></div>
        <div className="mt-5 flex flex-wrap gap-2">{nextStatus[order.status] && <button data-voice-action={order.status === "New" ? "accept-order" : undefined} data-voice-context-id={String(order.id)} type="button" disabled={busyOrder === order.id} onClick={() => void updateStatus(order, nextStatus[order.status]!)} className="rounded-full bg-[#587c48] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{busyOrder === order.id ? "Saving…" : order.status === "New" ? "Accept order" : order.status === "Accepted" ? "Start preparing" : order.status === "Preparing" ? "Mark ready" : "Complete order"}</button>}{order.status === "New" && <button data-voice-action="reject-order" data-voice-context-id={String(order.id)} type="button" disabled={busyOrder === order.id} onClick={() => requestRejectionReason(order)} className="rounded-full border border-[#edd8d1] px-4 py-2.5 text-xs font-bold text-[#955444] disabled:opacity-50">Reject order</button>}{["New", "Accepted"].includes(order.status) && <button type="button" disabled={busyOrder === order.id} onClick={() => requestCancellation(order)} className="rounded-full border border-[#edd8d1] px-4 py-2.5 text-xs font-bold text-[#955444] disabled:opacity-50">Cancel order</button>}</div>
      </article>)}</div>
        : <div className="mt-4 rounded-2xl border border-dashed border-[#d9dfd4] bg-white p-7 text-center"><h4 className="font-bold">No customer checkout orders yet</h4><p className="mt-1 text-sm text-[#758072]">Orders containing your published food or grocery items will appear here.</p></div>}
    {rejectingOrder && <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#16251c]/45 p-4"><form ref={rejectionFormRef} onSubmit={submitRejection} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"><h4 className="text-lg font-bold">Reject order {rejectingOrder.order_number}</h4><p className="mt-1 text-sm text-[#758072]">Enter a reason that will be shown to the Customer.</p><VoiceFormControls formRef={rejectionFormRef}/><label className="mt-4 block text-sm font-semibold">Required rejection reason<textarea required minLength={2} maxLength={2000} value={rejectionReason} onChange={(event) => setRejectionReason(event.target.value)} className="mt-2 min-h-24 w-full rounded-xl border border-[#dfe3dc] p-3"/></label><div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setRejectingOrder(null)} className="rounded-full border px-4 py-2 text-sm">Cancel</button><button type="submit" className="rounded-full bg-[#a35b4b] px-4 py-2 text-sm font-bold text-white">Confirm rejection</button></div></form></div>}
  </section>;
}
