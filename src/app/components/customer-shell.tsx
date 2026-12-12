"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useAuth } from "./auth-context";

const links = [
  { label: "Home", href: "/customer" },
  { label: "Explore food", href: "/customer/explore" },
  { label: "Grocery", href: "/customer/grocery" },
] as const;

export function CustomerShell({ children, active }: { children: ReactNode; active: "home" | "explore" | "grocery" }) {
  const { user, logout } = useAuth();
  return <main className="min-h-screen bg-[#f7f7f2] text-[#26342a]">
    <header className="sticky top-0 z-30 border-b border-[#e8ebe3] bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center gap-5 px-4 py-4 sm:px-6 lg:px-8">
        <Link href="/customer" className="flex shrink-0 items-center gap-2.5"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#527647] text-lg font-bold text-white">H</span><span className="hidden text-base font-bold sm:block">Home Made Food</span></Link>
        <nav aria-label="Customer navigation" className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto sm:gap-2">
          {links.map((link) => { const selected = (active === "home" && link.href === "/customer") || (active === "explore" && link.href === "/customer/explore") || (active === "grocery" && link.href === "/customer/grocery"); return <Link key={link.href} href={link.href} aria-current={selected ? "page" : undefined} className={`whitespace-nowrap rounded-full px-3 py-2 text-xs font-semibold transition sm:px-4 sm:text-sm ${selected ? "bg-[#edf2e8] text-[#416039]" : "text-[#626c62] hover:bg-[#f1f3ed]"}`}>{link.label}</Link>; })}
          {["My orders", "Profile"].map((label) => <span key={label} aria-disabled="true" title="Coming in a later mission" className="cursor-not-allowed whitespace-nowrap rounded-full px-3 py-2 text-xs font-medium text-[#a2a79f]">{label}</span>)}
        </nav>
        <div className="flex shrink-0 items-center gap-3"><div className="hidden text-right sm:block"><p className="max-w-36 truncate text-sm font-semibold">{user?.name}</p><p className="max-w-36 truncate text-xs text-[#828a80]">{user?.email}</p></div><button type="button" onClick={() => void logout()} className="rounded-full border border-[#e0e5dc] px-3 py-2 text-xs font-semibold text-[#475546] hover:bg-[#f5f7f2] sm:px-4 sm:text-sm">Sign out</button></div>
      </div>
    </header>
    {children}
  </main>;
}
