"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";

export type AccountUser = { id: number; name: string; email: string; role: "customer" | "chef"; approval_status?: string };
type AuthResult = { access: string; user: AccountUser };
type AuthValue = {
  user: AccountUser | null;
  ready: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (role: "customer" | "chef", values: { name: string; email: string; password: string }) => Promise<void>;
  demoLogin: (role: "customer" | "chef") => Promise<void>;
  logout: () => Promise<void>;
};

const configuredApiRoot = process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/, "");
if (process.env.NODE_ENV === "production") {
  if (!configuredApiRoot) {
    throw new Error("Set NEXT_PUBLIC_API_URL to the deployed Django API URL before building for production.");
  }
  let apiUrl: URL;
  try {
    apiUrl = new URL(configuredApiRoot);
  } catch {
    throw new Error("NEXT_PUBLIC_API_URL must be an absolute HTTP(S) URL in production.");
  }
  if (!["https:", "http:"].includes(apiUrl.protocol) || ["localhost", "127.0.0.1", "::1"].includes(apiUrl.hostname)) {
    throw new Error("NEXT_PUBLIC_API_URL must point to the deployed API, not localhost.");
  }
  if (!apiUrl.pathname.replace(/\/+$/, "").endsWith("/api")) {
    throw new Error("NEXT_PUBLIC_API_URL must include the Django /api path.");
  }
}
const API_ROOT = configuredApiRoot || "http://localhost:8000/api";
let accessToken: string | null = null;
let refreshInFlight: Promise<AuthResult | null> | null = null;

export const currentAccessToken = () => accessToken;
export const updateAccessToken = (token: string | null) => { accessToken = token; };

async function postAuth<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${API_ROOT}/auth/${path}`, {
    method: "POST", credentials: "include",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail ?? data.non_field_errors?.[0] ?? Object.values(data).flat().join(" ") ?? "Authentication failed.");
  return data as T;
}

async function refreshSession(): Promise<AuthResult | null> {
  if (!refreshInFlight) {
    refreshInFlight = postAuth<AuthResult>("refresh/").catch(() => null).finally(() => { refreshInFlight = null; });
  }
  const result = await refreshInFlight;
  accessToken = result?.access ?? null;
  return result;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AccountUser | null>(null);
  const [ready, setReady] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const isCustomerRoute = pathname === "/customer" || pathname.startsWith("/customer/");

  useEffect(() => {
    let active = true;
    void refreshSession().then((session) => {
      if (!active) return;
      setUser(session?.user ?? null);
      setReady(true);
    });
    return () => { active = false; };
  }, []);

  const accept = useCallback((result: AuthResult) => {
    accessToken = result.access;
    setUser(result.user);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const result = await postAuth<AuthResult>("login/", { email, password });
    accept(result);
    router.replace(result.user.role === "customer" ? "/customer" : result.user.approval_status === "pending" ? "/chef/pending" : "/");
  }, [accept, router]);

  const register = useCallback(async (role: "customer" | "chef", values: { name: string; email: string; password: string }) => {
    const result = await postAuth<AuthResult>(`register/${role}/`, values);
    accept(result);
    router.replace(role === "customer" ? "/customer" : "/chef/pending");
  }, [accept, router]);

  const demoLogin = useCallback(async (role: "customer" | "chef") => {
    const result = await postAuth<AuthResult>("demo/login/", { role });
    accept(result);
    router.replace(role === "customer" ? "/customer" : "/");
  }, [accept, router]);

  const logout = useCallback(async () => {
    await postAuth("logout/").catch(() => undefined);
    accessToken = null;
    setUser(null);
    router.replace("/login");
  }, [router]);

  useEffect(() => {
    if (!ready) return;
    const publicRoute = pathname === "/login" || pathname === "/register";
    if (!user && !publicRoute) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
      return;
    }
    if (!user) return;
    if (pathname === "/login" || pathname === "/register") {
      router.replace(user.role === "customer" ? "/customer" : user.approval_status === "pending" ? "/chef/pending" : "/");
    } else if (user.role === "chef" && user.approval_status !== "approved" && pathname !== "/chef/pending") {
      router.replace("/chef/pending");
    } else if (user.role === "chef" && user.approval_status === "approved" && pathname === "/chef/pending") {
      router.replace("/");
    } else if (user.role === "chef" && user.approval_status === "approved" && isCustomerRoute) {
      router.replace("/");
    } else if (user.role === "customer" && !isCustomerRoute) {
      router.replace("/customer");
    }
  }, [isCustomerRoute, pathname, ready, router, user]);

  const value = useMemo(() => ({ user, ready, login, register, demoLogin, logout }), [user, ready, login, register, demoLogin, logout]);
  const publicRoute = pathname === "/login" || pathname === "/register";
  const contentAllowed = ready && (publicRoute ? !user : !!user && (user.role === "customer" ? isCustomerRoute : user.approval_status === "approved" ? !isCustomerRoute && pathname !== "/chef/pending" : pathname === "/chef/pending"));

  return <AuthContext.Provider value={value}>{contentAllowed ? children : <div className="min-h-screen bg-[#f5f6f1]" aria-label="Loading account" />}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used within AuthProvider");
  return value;
}

export { API_ROOT, refreshSession };
