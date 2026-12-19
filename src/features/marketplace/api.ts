import { API_ROOT } from "@/shared/auth/auth-context";
import { apiFetch } from "@/shared/api/api-client";

export type MarketplaceFood = {
  id: number;
  name: string;
  description: string;
  price: string;
  category: string;
  chef_name: string;
  image_url: string | null;
  is_available: boolean;
  is_featured: boolean;
  ingredients: string;
  allergens: string;
  rating: number | null;
  review_count: number;
  nutrition_estimate: Record<string, string | number> | null;
  created_at: string;
};

export type FoodCategory = { name: string; food_count: number };
export type GroceryCategory = { name: string; product_count: number };
export type GroceryProduct = {
  id: number; name: string; description: string; category: string; price: string; unit: string;
  image_url: string | null; stock_quantity: number; is_available: boolean; is_featured: boolean;
  source_type: "central" | "chef"; source_label: string; chef_name: string | null; created_at: string;
  rating: number | null; review_count: number;
};

export async function marketplaceGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await apiFetch(`${API_ROOT}/v1/${path}`, { method: "GET", signal });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = body && typeof body === "object" && "detail" in body ? String(body.detail) : "Marketplace data could not be loaded.";
    throw new Error(message);
  }
  return body as T;
}
