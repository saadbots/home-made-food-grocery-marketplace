
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { API_ROOT, useAuth } from "./components/auth-context";
import { apiFetch } from "./components/api-client";
import { ChefCheckoutOrdersSection } from "./components/chef-checkout-orders-section";

type ApiOrder = {
  id: number;
  order_number: string;
  customer_name: string;
  food_name: string;
  created_at: string;
};

const API_URL = `${API_ROOT}/chef/orders/`;

export default function OrdersPage() {
  const { logout, user } = useAuth();
  
type OrderNotification = {
  id: number;
  orderNumber: string;
  customer: string;
  food: string;
  createdAt: string;
  read: boolean;
};

const [notifications, setNotifications] = useState<OrderNotification[]>([]);
const [showNotifications, setShowNotifications] = useState(false);
const [search, setSearch] = useState("");
const [notice, setNotice] = useState("");
const [showAddFood, setShowAddFood] = useState(false);
const [showRole, setShowRole] = useState(false);

const unreadCount = notifications.filter(
  (notification) => !notification.read
).length;

useEffect(() => {
  let knownOrderIds: Set<number> | null = null;
  let isActive = true;

  async function loadOrders() {
    try {
      const response = await apiFetch(API_URL);

      if (!response.ok) {
        throw new Error("Could not load orders.");
      }

      const data: ApiOrder[] = await response.json();

      if (!isActive) return;

      // The first fetch establishes a baseline.
      // Existing orders will not trigger notifications.
      if (knownOrderIds === null) {
        knownOrderIds = new Set(data.map((order) => order.id));
      } else {
        const newOrders = data.filter(
          (order) => !knownOrderIds!.has(order.id)
        );

        if (newOrders.length > 0) {
          setNotifications((current) => [
            ...newOrders.map((order) => ({
              id: order.id,
              orderNumber: order.order_number,
              customer: order.customer_name,
              food: order.food_name,
              createdAt: order.created_at,
              read: false,
            })),
            ...current,
          ]);
        }

        data.forEach((order) => knownOrderIds!.add(order.id));
      }

    } catch (error) {
      console.error("Loading orders failed:", error);

      if (isActive) {
        setNotice("Could not load orders. Check that Django is running.");
      }
    }
  }

  loadOrders();

  const intervalId = window.setInterval(loadOrders, 5000);

  return () => {
    isActive = false;
    window.clearInterval(intervalId);
  };
}, []);

  const today = new Date().toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <main className="min-h-screen bg-[#f5f6f1] text-[#292e27]">
      <div className="flex min-h-screen">
        {/* Green navigation sidebar */}
        <aside className="hidden w-[254px] shrink-0 flex-col bg-[#253c2b] px-4 py-6 text-[#dce4d8] lg:flex">
          <div className="flex items-center gap-3 px-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#668653] text-xl font-bold text-white">
              H
            </div>
            <div>
              <h1 className="text-[15px] font-bold tracking-tight text-white">
                Home Made Food
              </h1>
              <p className="mt-0.5 text-[11px] text-[#aebca9]">
                Chef Portal
              </p>
            </div>
          </div>

          <p className="mb-4 mt-9 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-[#9caf97]">
            Chef Portal
          </p>

          <nav className="space-y-1 text-[13px]">
            <SidebarItem icon="▦" label="Overview" />
            <SidebarItem icon="▤" label="Orders" active />

            <SidebarItem icon="▧" label="Food & menus" />

            <button
              onClick={() =>
                window.location.assign("/custom-requests")
              }
              className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-[#d0dbcc] transition hover:bg-white/10"
            >
              <span className="w-4 text-center">◇</span>
              <span className="flex-1">Custom requests</span>
              <span className="rounded-full bg-[#d98168] px-2 py-0.5 text-[10px] font-bold text-white">
                2
              </span>
            </button>

            <SidebarItem icon="▤" label="Inventory" />
            <SidebarItem icon="☆" label="Reviews & insights" />
            <SidebarItem icon="◇" label="Category requests" />
          </nav>

          <div className="mt-6 border-t border-white/15 pt-5">
            <div className="flex items-center gap-3 px-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#e9eee4] text-xs font-bold text-[#38503a]">
                AK
              </div>
              <div>
                <p className="text-sm font-semibold text-white">
                  {user?.name ?? "Chef"}
                </p>
                <p className="mt-0.5 text-[10px] text-[#aebca9]">
                  Approved home chef
                </p>
              </div>
            </div>

            <button
              onClick={() => setShowRole(!showRole)}
              className="mt-4 w-full rounded-lg border border-white/20 px-3 py-2 text-xs font-semibold hover:bg-white/10"
            >
              Switch role
            </button>

            {showRole && (
              <p className="mt-2 rounded-lg bg-white/10 p-3 text-xs leading-5">
                Role switching will be connected to account authentication later.
              </p>
            )}

            <button
              onClick={() => void logout()}
              className="mt-2 w-full rounded-lg bg-[#3b523b] px-3 py-2.5 text-xs font-semibold text-white hover:bg-[#496349]"
            >
              Sign out
            </button>

          </div>
        </aside>

        {/* Main page */}
        <section className="min-w-0 flex-1">
          {/* Top toolbar */}
          <header className="sticky top-0 z-10 flex min-h-[76px] flex-wrap items-center gap-3 border-b border-[#e6e8df] bg-white px-5 py-4 sm:px-7">
            <div className="flex min-w-[180px] flex-1 items-center gap-3 rounded-xl border border-[#e5e7df] px-3.5 py-2.5 sm:max-w-[340px]">
              <span className="text-xl text-[#667064]">⌕</span>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search orders..."
                aria-label="Search orders"
                className="w-full bg-transparent text-sm outline-none placeholder:text-[#a3a69f]"
              />
              {search && (
                <button
                  onClick={() => setSearch("")}
                  className="text-sm text-[#747b70]"
                  aria-label="Clear search"
                >
                  ×
                </button>
              )}
            </div>

            <div className="ml-auto flex items-center gap-3">
              
<div className="relative">
  <button
    onClick={() => {
      const opening = !showNotifications;
      setShowNotifications(opening);

      if (opening) {
        setNotifications((current) =>
          current.map((notification) => ({
            ...notification,
            read: true,
          }))
        );
      }
    }}
    aria-label={`Notifications, ${unreadCount} unread`}
    aria-expanded={showNotifications}
    className="relative flex h-10 w-10 items-center justify-center rounded-full border border-[#e8e9e2] text-xl hover:bg-[#f7f8f4]"
  >
    ♧

    {unreadCount > 0 && (
      <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white ring-2 ring-white">
        {unreadCount > 99 ? "99+" : unreadCount}
      </span>
    )}
  </button>

  {showNotifications && (
    <div className="absolute right-0 top-12 z-50 w-[320px] max-w-[85vw] overflow-hidden rounded-xl border border-[#e6e8df] bg-white shadow-xl">
      <div className="flex items-center justify-between border-b border-[#edeee8] px-4 py-3">
        <p className="text-sm font-bold">Notifications</p>
        <button
          onClick={() => setShowNotifications(false)}
          aria-label="Close notifications"
          className="text-lg text-[#81867b] hover:text-[#292e27]"
        >
          ×
        </button>
      </div>

      {notifications.length === 0 ? (
        <p className="px-4 py-8 text-center text-xs text-[#81867b]">
          No new orders yet. We&apos;ll let you know when one arrives.
        </p>
      ) : (
        <div className="max-h-[320px] overflow-y-auto">
          {notifications.map((notification) => (
            <button
              key={notification.id}
              onClick={() => {
                setSearch(notification.orderNumber);
                setShowNotifications(false);
              }}
              className="flex w-full gap-3 border-b border-[#edeee8] px-4 py-3 text-left transition hover:bg-[#f7f8f4]"
            >
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-red-500" />

              <span className="min-w-0 flex-1">
                <span className="block text-xs font-bold text-[#292e27]">
                  New order {notification.orderNumber}
                </span>
                <span className="mt-1 block text-xs text-[#62695e]">
                  {notification.customer} · {notification.food}
                </span>
                <span className="mt-1 block text-[10px] text-[#92978d]">
                  {new Date(notification.createdAt).toLocaleString("en-BD", {
                    timeZone: "Asia/Dhaka",
                    dateStyle: "short",
                    timeStyle: "short",
                  })}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )}
</div>


              <button
                onClick={() => setShowAddFood(!showAddFood)}
                className="whitespace-nowrap rounded-lg bg-[#58794a] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#49673d]"
              >
                + Add food
              </button>

              <button
                onClick={() => setShowRole(!showRole)}
                className="hidden whitespace-nowrap px-1 py-2 text-[11px] font-semibold text-[#687064] sm:block"
              >
                Switch role
              </button>
            </div>
          </header>

          <div className="mx-auto max-w-[1180px] px-5 py-7 sm:px-7 sm:py-8">
                        {/* Heading and date */}
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-[29px] font-bold tracking-tight text-[#292e27]">
                  Orders
                </h2>
                <p className="mt-1.5 text-[13px] text-[#81867b]">
                  Accept orders and update preparation status through handoff.
                </p>
              </div>

              <p className="pt-2 text-[11px] text-[#747b70]">
                {today}
              </p>
            </div>
            
            {showAddFood && (
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dfe5d7] bg-white p-4">
                <div>
                  <p className="text-sm font-semibold">Add a food item</p>
                  <p className="mt-1 text-xs text-[#81867b]">
                    Food menu management will be connected as a separate module.
                  </p>
                </div>
                <button
                  onClick={() => setShowAddFood(false)}
                  className="rounded-full border border-[#dfe3d8] px-4 py-2 text-xs font-semibold"
                >
                  Close
                </button>
              </div>
            )}

            {/* Success notification */}
            {notice && (
              <div
                role="status"
                className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-[#dfe7d6] bg-[#edf3e8] px-4 py-3 text-xs text-[#526a46]"
              >
                <span>
                  <span className="mr-2">✓</span>
                  {notice}
                </span>
                <button
                  onClick={() => setNotice("")}
                  className="shrink-0 font-semibold"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Orders panel */}
            <ChefCheckoutOrdersSection search={search} />
          </div>
        </section>
      </div>
    </main>
  );
}

function SidebarItem({
  icon,
  label,
  active = false,
}: {
  icon: string;
  label: string;
  active?: boolean;
}) {
  const href = label === "Orders" ? "/" : label === "Food & menus" ? "/food-menus" : label === "Inventory" ? "/inventory" : undefined;
  if (href) {
    return (
      <Link
        href={href}
        className={`flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-[13px] transition ${
          active
            ? "bg-[#405840] font-semibold text-white"
            : "text-[#d0dbcc] hover:bg-white/10"
        }`}
      >
        <span className="w-4 text-center">{icon}</span>
        <span>{label}</span>
      </Link>
    );
  }

  return (
    <button
      onClick={() => {
        if (!active) {
          alert(`${label} is a separate module and is not implemented on this page yet.`);
        }
      }}
      className={`flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-[13px] transition ${
        active
          ? "bg-[#405840] font-semibold text-white"
          : "text-[#d0dbcc] hover:bg-white/10"
      }`}
    >
      <span className="w-4 text-center">{icon}</span>
      <span>{label}</span>
    </button>
  );
}

/* 
cd "E:\vs code workplace\home-food-orders"
npm.cmd run dev

 http://localhost:3000


cd "E:\vs code workplace\home-food-orders\backend"
.\.venv\Scripts\python.exe manage.py runserver

python manage.py runserver

http://127.0.0.1:8000/api/chef/orders/

http://127.0.0.1:8000/api/chef/foods/

http://127.0.0.1:8000/api/chef/custom-requests

http://127.0.0.1:8000/api/chef/inventory/
*/
