import { API_ROOT, currentAccessToken, refreshSession } from "@/shared/auth/auth-context";

const CHEF_ROOT = `${API_ROOT}/chef`;

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const root = path.startsWith("http") ? "" : CHEF_ROOT;
  const send = () => {
    const headers = new Headers(init.headers);
    if (init.body instanceof FormData) headers.delete("Content-Type");
    else if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    if (currentAccessToken()) headers.set("Authorization", `Bearer ${currentAccessToken()}`);
    return fetch(`${root}${path}`, { ...init, credentials: "include", headers });
  };
  let response = await send();
  if (response.status === 401) {
    const session = await refreshSession();
    if (session) response = await send();
  }
  return response;
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T | null> {
  try {
    const response = await apiFetch(path, init);
    if (!response.ok || response.status === 204) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}
