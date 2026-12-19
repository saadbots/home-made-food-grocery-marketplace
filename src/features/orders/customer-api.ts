import { API_ROOT } from "@/shared/auth/auth-context";
import { apiFetch } from "@/shared/api/api-client";

export type OrderStatus = "New" | "Accepted" | "Preparing" | "Ready for pickup" | "Completed" | "Rejected" | "Cancelled" | "Partially completed";

export type ChefOrderStatusEvent = {
  from_status: OrderStatus | "";
  status: OrderStatus;
  reason: string;
  is_baseline: boolean;
  created_at: string;
};

export type CheckoutOrderItem = {
  id: number;
  product_type: "food" | "grocery";
  product_name: string;
  seller_name: string;
  unit_label: string;
  unit_price: string;
  quantity: number;
  line_total: string;
  can_review: boolean;
  review: { id: number; rating: number; comment: string; created_at: string } | null;
};

export type CustomerOrderSummary = {
  order_number: string;
  created_at: string;
  status: OrderStatus;
  payment_method: "cash_on_delivery";
  total_amount: string;
  item_count: number;
};

export type CustomerOrder = CustomerOrderSummary & {
  delivery_name: string;
  delivery_phone: string;
  delivery_address: string;
  items: CheckoutOrderItem[];
  chef_orders: { id: number; chef_name: string; status: OrderStatus; subtotal: string; status_history: ChefOrderStatusEvent[] }[];
  central_fulfillments: { product_name: string; quantity: number; status: "pending" | "processing" | "fulfilled" }[];
  central_fulfillment_pending: boolean;
};

async function orderRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(`${API_ROOT}${path}`, init);
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = payload && typeof payload === "object"
      ? Object.values(payload as Record<string, unknown>).flat().join(" ")
      : "Order request failed.";
    throw new Error(String(message || "Order request failed."));
  }
  return payload as T;
}

export const getCustomerOrders = (signal?: AbortSignal) =>
  orderRequest<CustomerOrderSummary[]>("/customer/orders/", { method: "GET", signal });

export const getCustomerOrder = (orderNumber: string, signal?: AbortSignal) =>
  orderRequest<CustomerOrder>(`/customer/orders/${encodeURIComponent(orderNumber)}/`, { method: "GET", signal });

export const placeCustomerOrder = (values: {
  delivery_name: string;
  delivery_phone: string;
  delivery_address: string;
}, idempotencyKey: string) => orderRequest<CustomerOrder>("/customer/checkout/", {
  method: "POST",
  headers: { "Idempotency-Key": idempotencyKey },
  body: JSON.stringify(values),
});
