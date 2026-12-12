import { API_ROOT, currentAccessToken, refreshSession } from "./auth-context";

const CHEF_ROOT = `${API_ROOT}/chef`;

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const root = path.startsWith("http") ? "" : CHEF_ROOT;
  const send = () => fetch(`${root}${path}`, {
    ...init, credentials: "include",
    headers: { "Content-Type": "application/json", ...(currentAccessToken() ? { Authorization: `Bearer ${currentAccessToken()}` } : {}), ...init.headers },
  });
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
