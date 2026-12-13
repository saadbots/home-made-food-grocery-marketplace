
"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { API_ROOT, useAuth } from "./components/auth-context";
import { apiFetch } from "./components/api-client";
import { ChefCheckoutOrdersSection } from "./components/chef-checkout-orders-section";

type Status =
  | "New"
  | "Accepted"
  | "Preparing"
  | "Ready for pickup"
  | "Completed"
  | "Cancelled";

type ApiOrder = {
  id: number;
  order_number: string;
  customer_name: string;
  food_name: string;
  quantity: number;
  pickup_time: string;
  total_amount: string;
  status: Status;
  created_at: string;
};

type Order = {
  backendId: number;
  id: string;
  customer: string;
  food: string;
  quantity: number;
  pickup: string;
  total: number;
  status: Status;
};

const API_URL = `${API_ROOT}/chef/orders/`;

function convertOrder(order: ApiOrder): Order {
  return {
    backendId: order.id,
    id: order.order_number,
    customer: order.customer_name,
    food: order.food_name,
    quantity: order.quantity,
    pickup: new Date(order.pickup_time).toLocaleTimeString("en-BD", {
      hour: "numeric",
      minute: "2-digit",
      timeZone: "Asia/Dhaka",
    }),
    total: Number(order.total_amount),
    status: order.status,
  };
}


const filters = [
  "All",
  "New",
  "Accepted",
  "Preparing",
  "Ready for pickup",
  "Completed",
  "Cancelled",
] as const;

type Filter = (typeof filters)[number];

function nextStatus(status: Status): Status | null {
  const transitions: Partial<Record<Status, Status>> = {
    New: "Accepted",
    Accepted: "Preparing",
    Preparing: "Ready for pickup",
    "Ready for pickup": "Completed",
  };

  return transitions[status] ?? null;
}

function actionLabel(status: Status) {
  const labels: Partial<Record<Status, string>> = {
    New: "Accept order",
    Accepted: "Start preparing",
    Preparing: "Mark ready",
    "Ready for pickup": "Complete",
  };

  return labels[status] ?? "Completed";
}

function statusClasses(status: Status) {
  const classes: Record<Status, string> = {
    New: "bg-[#f1f5ed] text-[#526d43]",
    Accepted: "bg-[#edf1e8] text-[#4e6842]",
    Preparing: "bg-[#f8f0df] text-[#91713a]",
    "Ready for pickup": "bg-[#eaf1e5] text-[#496b3e]",
    Completed: "bg-[#e9eee6] text-[#58704d]",
    Cancelled: "bg-[#f7e9e5] text-[#a65c4d]",
  };

  return classes[status];
}

function formatMoney(amount: number) {
  return `৳${amount.toLocaleString("en-BD", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function OrdersPage() {
  const { logout, user } = useAuth();
  
const [orders, setOrders] = useState<Order[]>([]);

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
const [filter, setFilter] = useState<Filter>("All");
const [search, setSearch] = useState("");
const [notice, setNotice] = useState("");
const [showAddFood, setShowAddFood] = useState(false);
const [showRole, setShowRole] = useState(false);

const unreadCount = notifications.filter(
  (notification) => !notification.read
).length;

const [loading, setLoading] = useState(true);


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

      setOrders(data.map(convertOrder));
    } catch (error) {
      console.error("Loading orders failed:", error);

      if (isActive) {
        setNotice("Could not load orders. Check that Django is running.");
      }
    } finally {
      if (isActive) setLoading(false);
    }
  }

  loadOrders();

  const intervalId = window.setInterval(loadOrders, 5000);

  return () => {
    isActive = false;
    window.clearInterval(intervalId);
  };
}, []);


  const visibleOrders = useMemo(() => {
    const query = search.trim().toLowerCase();

    return orders.filter((order) => {
      const matchesFilter =
        filter === "All" || order.status === filter;

      const matchesSearch =
        !query ||
        order.id.toLowerCase().includes(query) ||
        order.customer.toLowerCase().includes(query) ||
        order.food.toLowerCase().includes(query);

      return matchesFilter && matchesSearch;
    });
  }, [orders, filter, search]);
  const newCount = orders.filter(
  (order) => order.status === "New"
).length;

const activeCount = orders.filter((order) =>
  ["Accepted", "Preparing", "Ready for pickup"].includes(
    order.status
  )
).length;

const completedRevenue = orders
  .filter((order) => order.status === "Completed")
  .reduce((sum, order) => sum + order.total, 0);

 
async function updateStatus(id: string) {
  const order = orders.find((item) => item.id === id);
  if (!order) return;

  const next = nextStatus(order.status);
  if (!next) return;

  try {
    const response = await apiFetch(
      `${API_URL}${order.backendId}/status/`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status: next }),
      }
    );

    if (!response.ok) {
      throw new Error("Failed to update order status.");
    }

    const updatedOrder: ApiOrder = await response.json();

    setOrders((current) =>
      current.map((item) =>
        item.backendId === order.backendId
          ? convertOrder(updatedOrder)
          : item
      )
    );

    setNotice(`${id} saved as ${next}.`);
  } catch (error) {
    console.error("Updating order failed:", error);
    setNotice("Status update failed. Please try again.");
  }
}


async function cancelOrder(id: string) {
  const order = orders.find((item) => item.id === id);
  if (!order) return;

  if (order.status !== "New" && order.status !== "Accepted") {
    return;
  }

  const confirmed = window.confirm(
    `Are you sure you want to cancel order ${id}?`
  );

  if (!confirmed) return;

  try {
    const response = await apiFetch(
      `${API_URL}${order.backendId}/status/`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status: "Cancelled" }),
      }
    );

    if (!response.ok) {
      throw new Error("Failed to cancel order.");
    }

    const updatedOrder: ApiOrder = await response.json();

    setOrders((current) =>
      current.map((item) =>
        item.backendId === order.backendId
          ? convertOrder(updatedOrder)
          : item
      )
    );

    setNotice(`${id} has been cancelled.`);
  } catch (error) {
    console.error("Cancelling order failed:", error);
    setNotice("Could not cancel the order. Please try again.");
  }
}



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
                setFilter("All");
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
            
{/* Kitchen summary cards */}
<div className="mt-5 grid grid-cols-4 gap-3">
  <SummaryCard
    label="Total orders"
    value={String(orders.length)}
    detail="All orders"
    icon="▤"
  />
  <SummaryCard
    label="New orders"
    value={String(newCount)}
    detail="Awaiting your response"
    icon="✳"
  />
  <SummaryCard
    label="In progress"
    value={String(activeCount)}
    detail="Accepted, preparing or ready"
    icon="◷"
  />
  <SummaryCard
    label="Completed revenue"
    value={formatMoney(completedRevenue)}
    detail="Completed orders only"
    icon="৳"
  />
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

            <section className="mt-7 overflow-hidden rounded-2xl border border-[#e7e8e0] bg-white">
              <div className="flex flex-wrap items-center justify-between gap-4 px-5 pb-5 pt-6 sm:px-6">
                <div className="flex flex-wrap items-center gap-2">
                  {filters.map((item) => (
                    <button
                      key={item}
                      onClick={() => setFilter(item)}
                      className={`rounded-full border px-4 py-2 text-[12px] font-medium transition ${
                        filter === item
                          ? "border-[#5b7c4c] bg-[#5b7c4c] text-white"
                          : "border-[#e5e7df] bg-white text-[#51564e] hover:border-[#b7c6ad] hover:bg-[#f6f8f2]"
                      }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>

                <span className="rounded-full bg-[#edf2e8] px-3 py-2 text-[11px] font-semibold text-[#526a46]">
                  ● {visibleOrders.length} orders
                </span>
              </div>

              {/* Orders table */}
              <div className="overflow-x-auto px-4 pb-3 sm:px-5">
                <table className="w-full min-w-[760px] border-collapse text-left">
                  <thead>
                    <tr className="bg-[#f5f6f0] text-[10px] uppercase tracking-[0.07em] text-[#858a7f]">
                      <th className="rounded-l-lg px-3 py-3 font-semibold">
                        Order
                      </th>
                      <th className="px-3 py-3 font-semibold">
                        Customer &amp; items
                      </th>
                      <th className="px-3 py-3 font-semibold">
                        Pickup
                      </th>
                      <th className="px-3 py-3 font-semibold">
                        Total
                      </th>
                      <th className="px-3 py-3 font-semibold">
                        Status &amp; action
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    {visibleOrders.map((order) => {
                      const next = nextStatus(order.status);

                      return (
                        <tr
                          key={order.id}
                          className="border-b border-[#edeee8] last:border-0 hover:bg-[#fbfcf9]"
                        >
                          <td className="whitespace-nowrap px-3 py-5 text-[12px] font-semibold">
                            {order.id}
                          </td>

                          <td className="px-3 py-5">
                            <p className="whitespace-nowrap text-[12px] font-semibold">
                              {order.customer}
                            </p>
                            <p className="mt-1 whitespace-nowrap text-[11px] text-[#858a7f]">
                              {order.food} · {order.quantity} serving
                              {order.quantity > 1 ? "s" : ""}
                            </p>
                          </td>

                          <td className="whitespace-nowrap px-3 py-5 text-[12px]">
                            {order.pickup}
                          </td>

                          <td className="whitespace-nowrap px-3 py-5 text-[12px] font-semibold">
                            {formatMoney(order.total)}
                          </td>

                          <td className="px-3 py-4">
                            <div className="flex min-w-[240px] items-center gap-2">
                              <span
                                className={`inline-flex whitespace-nowrap items-center gap-1.5 rounded-full px-3 py-2 text-[10px] font-semibold ${statusClasses(order.status)}`}
                              >
                                <span>●</span>
                                {order.status}
                              </span>

                              <button
                                disabled={!next}
                                onClick={() => updateStatus(order.id)}
                                className={`ml-auto whitespace-nowrap rounded-lg border px-3 py-2.5 text-[10px] font-semibold transition ${
                                  next
                                    ? "border-[#dfe2d8] bg-white text-[#4d5948] hover:border-[#92a587] hover:bg-[#f4f7ef]"
                                    : "cursor-default border-[#eceee7] bg-white text-[#b1b5ab]"
                                }`}
                              >
                                {actionLabel(order.status)}
                              </button>
                              
{(order.status === "New" || order.status === "Accepted") && (
  <button
    onClick={() => cancelOrder(order.id)}
    className="whitespace-nowrap rounded-lg border border-[#ead5cf] bg-white px-3 py-2.5 text-[10px] font-semibold text-[#a65c4d] transition hover:bg-[#fbefec]"
  >
    Cancel
  </button>
)}

                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                {visibleOrders.length === 0 && (
                  <div className="py-14 text-center">
                    <p className="text-lg">🍽️</p>
                    <p className="mt-2 text-sm font-semibold">
                      No orders found
                    </p>
                    <p className="mt-1 text-xs text-[#858a7f]">
                      Try another search or filter.
                    </p>
                    <button
                      onClick={() => {
                        setSearch("");
                        setFilter("All");
                      }}
                      className="mt-3 text-xs font-semibold text-[#58794a]"
                    >
                      Clear filters
                    </button>
                  </div>
                )}
              </div>
            </section>

            <p className="mt-5 text-center text-[10px] text-[#a0a49b]">
              Home Made Food · Chef Portal
            </p>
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

function SummaryCard({
  label,
  value,
  detail,
  icon,
}: {
  label: string;
  value: string;
  detail: string;
  icon: string;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-[#e7e8e0] bg-white p-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-[#777e71]">{label}</p>
       <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#edf2e8] text-sm font-bold text-[#58794a]">
          {icon}
        </div>
      </div>
      <p className="mt-2 break-words text-xl font-bold tracking-tight text-[#292e27]">
        {value}
      </p>
      <p className="mt-1 text-xs text-[#92978d]">{detail}</p>
    </div>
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
