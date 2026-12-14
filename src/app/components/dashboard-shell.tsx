"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useAuth } from "./auth-context";

type Props = {
  active: "food" | "requests" | "inventory" | "grocery" | "grocery-marketplace" | "reviews";
  searchPlaceholder: string;
  searchValue: string;
  onSearch: (value: string) => void;
  actionLabel: string;
  onAction: () => void;
  children: ReactNode;
};

const navItems = [
  { label: "Overview", icon: "▦", href: null },
  { label: "Orders", icon: "▤", href: "/" },
  { label: "Food & menus", icon: "▧", href: "/food-menus", key: "food" },
  { label: "Custom requests", icon: "◇", href: "/custom-requests", key: "requests" },
  { label: "Inventory", icon: "▤", href: "/inventory", key: "inventory" },
  { label: "Grocery Marketplace", icon: "▧", href: "/grocery-marketplace", key: "grocery-marketplace" },
  { label: "My Grocery Listings", icon: "▧", href: "/grocery-management", key: "grocery" },
  { label: "Reviews & insights", icon: "☆", href: "/reviews-insights", key: "reviews" },
  { label: "Category requests", icon: "◇", href: null },
] as const;

export function DashboardShell({ active, searchPlaceholder, searchValue, onSearch, actionLabel, onAction, children }: Props) {
  const { user, logout } = useAuth();
  return (
    <main className="min-h-screen bg-[#f5f6f1] text-[#292e27]">
      <div className="flex min-h-screen">
        <aside className="hidden w-[304px] shrink-0 flex-col bg-[#253c2b] px-6 py-8 text-[#dce4d8] lg:flex">
          <Link href="/" className="flex items-center gap-3 px-1">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#668653] text-xl font-bold text-white">H</span>
            <span className="text-[19px] font-bold tracking-tight text-white">Home Made Food</span>
          </Link>
          <p className="mb-4 mt-9 px-2 text-[10px] font-bold uppercase tracking-[0.18em] text-[#9caf97]">Chef Portal</p>
          <nav className="space-y-1 text-[14px]">
            {navItems.map((item) => {
              const selected = "key" in item && item.key === active;
              const classes = `flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left transition ${selected ? "bg-[#405840] font-semibold text-white" : "text-[#d0dbcc] hover:bg-white/10"}`;
              const content = <><span className="w-4 text-center">{item.icon}</span><span className="flex-1">{item.label}</span>{"key" in item && item.key === "requests" && <span className="rounded-full bg-[#d98168] px-2 py-0.5 text-[10px] font-bold text-white">2</span>}</>;
              return item.href ? <Link key={item.label} href={item.href} className={classes}>{content}</Link> : <span key={item.label} className={`${classes} cursor-default`}>{content}</span>;
            })}
          </nav>
          <div className="mt-auto border-t border-white/15 pt-5">
            <div className="flex items-center gap-3 px-1"><span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#e9eee4] text-xs font-bold text-[#38503a]">{(user?.name ?? "Chef").split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase()}</span><span><span className="block text-[16px] font-semibold text-white">{user?.name ?? "Chef"}</span><span className="mt-0.5 block text-[12px] text-[#aebca9]">Approved home chef</span></span></div>
            <button type="button" onClick={() => void logout()} className="mt-5 w-full rounded-lg bg-[#405840] px-3 py-3 text-[12px] font-semibold text-white">Sign out</button>
          </div>
        </aside>
        <div className="min-w-0 flex-1">
          <header className="flex min-h-[92px] items-center gap-4 border-b border-[#ebede8] bg-white px-5 md:px-9">
            <label className="flex h-12 w-full max-w-[398px] items-center gap-3 rounded-xl border border-[#e6e8e3] px-4 text-[#879087] shadow-[0_1px_2px_rgba(24,38,27,0.03)]">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
              <input data-voice-search value={searchValue} onChange={(event) => onSearch(event.target.value)} placeholder={searchPlaceholder} className="min-w-0 flex-1 bg-transparent text-[14px] text-[#343a33] outline-none placeholder:text-[#a0a39e]" />
            </label>
            <div className="ml-auto flex shrink-0 items-center gap-3 md:gap-5">
              <button type="button" aria-label="Notifications" className="flex h-12 w-12 items-center justify-center rounded-full border border-[#e7e8e3] text-[#394239]"><svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg></button>
              <button type="button" onClick={onAction} className="rounded-xl bg-[#587c48] px-5 py-3.5 text-[14px] font-semibold text-white transition hover:bg-[#486a3d]">＋ {actionLabel}</button>
              <span className="hidden text-[12px] font-semibold text-[#343a33] sm:block">Chef panel</span>
            </div>
          </header>
          <nav aria-label="Grocery tools" className="flex items-center gap-2 overflow-x-auto border-b border-[#ebede8] bg-[#fbfcfa] px-4 py-2 md:px-9">
            <span className="mr-1 shrink-0 text-[11px] font-bold uppercase tracking-wide text-[#879087]">Grocery</span>
            <Link href="/grocery-marketplace" aria-current={active === "grocery-marketplace" ? "page" : undefined} className={`shrink-0 rounded-lg px-3 py-2 text-xs font-semibold sm:text-sm ${active === "grocery-marketplace" ? "bg-[#e9f0e5] text-[#416039]" : "text-[#465346] hover:bg-[#eef1eb]"}`}>Grocery Marketplace</Link>
            <Link href="/grocery-management" aria-current={active === "grocery" ? "page" : undefined} className={`shrink-0 rounded-lg px-3 py-2 text-xs font-semibold sm:text-sm ${active === "grocery" ? "bg-[#e9f0e5] text-[#416039]" : "text-[#465346] hover:bg-[#eef1eb]"}`}>My Grocery Listings</Link>
          </nav>
          <nav className="flex gap-2 overflow-x-auto border-b border-[#ebede8] bg-white px-4 py-2 lg:hidden">
            {navItems.filter((item) => item.href).map((item) => <Link key={item.label} href={item.href!} className={`whitespace-nowrap rounded-lg px-3 py-2 text-xs ${"key" in item && item.key === active ? "bg-[#405840] font-semibold text-white" : "text-[#465346]"}`}>{item.label}</Link>)}
          </nav>
          <section className="px-5 pb-10 pt-8 md:px-9 md:pt-9">{children}</section>
        </div>
      </div>
    </main>
  );
}
