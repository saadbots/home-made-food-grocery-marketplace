import { API_ROOT } from "@/shared/auth/auth-context";
import { apiFetch } from "@/shared/api/api-client";

export type CustomerCartItem = {
  id: number;
  product_type: "food" | "grocery";
  product_id: number;
  name: string;
  image_url: string | null;
  seller_name: string;
  unit: string | null;
  unit_price: string;
  quantity: number;
  subtotal: string;
  available: boolean;
  availability_message: string | null;
  stock_quantity: number | null;
};

export type CustomerCart = {
  id: number;
  items: CustomerCartItem[];
  item_count: number;
  subtotal: string;
  updated_at: string;
};

export const CART_UPDATED_EVENT = "customer-cart-updated";

export function notifyCartUpdated() {
  window.dispatchEvent(new Event(CART_UPDATED_EVENT));
}

async function cartRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(`${API_ROOT}/customer/cart/${path}`, init);
  if (response.status === 204) return undefined as T;
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = payload && typeof payload === "object"
      ? Object.values(payload as Record<string, unknown>).flat().join(" ")
      : "Cart request failed.";
    throw new Error(String(message || "Cart request failed."));
  }
  return payload as T;
}

export const getCustomerCart = (signal?: AbortSignal) =>
  cartRequest<CustomerCart>("", { method: "GET", signal });

export const addCustomerCartItem = (productType: "food" | "grocery", productId: number, quantity = 1) =>
  cartRequest<CustomerCart>("items/", {
    method: "POST",
    body: JSON.stringify({ product_type: productType, product_id: productId, quantity }),
  });

export const updateCustomerCartItem = (itemId: number, quantity: number) =>
  cartRequest<CustomerCart>(`items/${itemId}/`, {
    method: "PATCH",
    body: JSON.stringify({ quantity }),
  });

export const removeCustomerCartItem = (itemId: number) =>
  cartRequest<void>(`items/${itemId}/`, { method: "DELETE" });
