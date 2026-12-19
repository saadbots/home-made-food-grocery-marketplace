"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/shared/auth/auth-context";
import { CART_UPDATED_EVENT, getCustomerCart } from "@/features/cart/api";

const links = [
  { label: "Home", href: "/customer" },
  { label: "Explore food", href: "/customer/explore" },
  { label: "Grocery", href: "/customer/grocery" },
  { label: "Cart", href: "/customer/cart" },
  { label: "My orders", href: "/customer/orders" },
  { label: "Custom requests", href: "/customer/custom-requests" },
  { label: "Profile", href: "/customer/profile" },
] as const;

export function CustomerShell({ children, active }: { children: ReactNode; active: "home" | "explore" | "grocery" | "cart" | "orders" | "requests" | "profile" }) {
  const { user, logout } = useAuth();
  const [cartCount, setCartCount] = useState(0);
  const refreshCartCount = useCallback(async () => {
    try {
      const cart = await getCustomerCart();
      setCartCount(cart.item_count);
    } catch {
      setCartCount(0);
    }
  }, []);
  useEffect(() => {
    const initialRefresh = window.setTimeout(() => { void refreshCartCount(); }, 0);
    window.addEventListener(CART_UPDATED_EVENT, refreshCartCount);
    window.addEventListener("focus", refreshCartCount);
    return () => {
      window.clearTimeout(initialRefresh);
      window.removeEventListener(CART_UPDATED_EVENT, refreshCartCount);
      window.removeEventListener("focus", refreshCartCount);
    };
  }, [refreshCartCount]);
  return <main className="min-h-screen bg-[#f7f7f2] text-[#26342a]">
    <header className="sticky top-0 z-30 border-b border-[#e8ebe3] bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center gap-5 px-4 py-4 sm:px-6 lg:px-8">
        <Link href="/customer" className="flex shrink-0 items-center gap-2.5"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#527647] text-lg font-bold text-white">H</span><span className="hidden text-base font-bold sm:block">Home Made Food</span></Link>
        <nav aria-label="Customer navigation" className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto sm:gap-2">
          {links.map((link) => { const selected = (active === "home" && link.href === "/customer") || (active === "explore" && link.href === "/customer/explore") || (active === "grocery" && link.href === "/customer/grocery") || (active === "cart" && link.href === "/customer/cart") || (active === "orders" && link.href === "/customer/orders") || (active === "requests" && link.href === "/customer/custom-requests") || (active === "profile" && link.href === "/customer/profile"); return <Link key={link.href} href={link.href} aria-current={selected ? "page" : undefined} className={`whitespace-nowrap rounded-full px-3 py-2 text-xs font-semibold transition sm:px-4 sm:text-sm ${selected ? "bg-[#edf2e8] text-[#416039]" : "text-[#626c62] hover:bg-[#f1f3ed]"}`}>{link.label}{link.href === "/customer/cart" && cartCount > 0 && <span className="ml-1.5 rounded-full bg-[#587c48] px-1.5 py-0.5 text-[10px] text-white">{cartCount}</span>}</Link>; })}
        </nav>
        <div className="flex shrink-0 items-center gap-3"><div className="hidden text-right sm:block"><p className="max-w-36 truncate text-sm font-semibold">{user?.name}</p><p className="max-w-36 truncate text-xs text-[#828a80]">{user?.email}</p></div><button type="button" onClick={() => void logout()} className="rounded-full border border-[#e0e5dc] px-3 py-2 text-xs font-semibold text-[#475546] hover:bg-[#f5f7f2] sm:px-4 sm:text-sm">Sign out</button></div>
      </div>
    </header>
    {children}
  </main>;
}
