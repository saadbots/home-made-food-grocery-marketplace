"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { DashboardShell } from "../components/dashboard-shell";
import { apiRequest } from "../components/api-client";
import { usePersistedState } from "../components/use-persisted-state";

type RequestStatus = "New" | "Quoted" | "Accepted" | "Declined" | "Completed";
type CustomerRequest = { id: string; customer: string; details: string; date: string; status: RequestStatus; quote?: number; message?: string };
type ApiRequest = { id: number; customer: string; details: string; date: string | null; status: RequestStatus; quote: string | null; message: string };
const fromApi = (row: ApiRequest): CustomerRequest => ({ id: String(row.id), customer: row.customer, details: row.details, date: row.date ?? "", status: row.status, quote: row.quote ? Number(row.quote) : undefined, message: row.message });
const filters = ["All", "New", "Quoted", "Accepted", "Completed", "Declined"] as const;

export default function CustomRequestsPage() {
  const [requests, setRequests, storageReady] = usePersistedState<CustomerRequest[]>("home-food.custom-requests", []);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<(typeof filters)[number]>("All");
  const [creating, setCreating] = useState(false);
  const [quoting, setQuoting] = useState<CustomerRequest | null>(null);
  const syncedLocalRequests = useRef(false);
  const visible = useMemo(() => { const q = search.trim().toLowerCase(); return requests.filter((row) => (filter === "All" || row.status === filter) && `${row.customer} ${row.details}`.toLowerCase().includes(q)); }, [requests, filter, search]);
  const newCount = requests.filter((row) => row.status === "New").length;
  const waitingCount = requests.filter((row) => row.status === "New" || row.status === "Quoted").length;
  const acceptedCount = requests.filter((row) => row.status === "Accepted").length;

  useEffect(() => {
    if (!storageReady) return;
    let active = true;
    void apiRequest<ApiRequest[]>("/custom-requests/").then((remote) => {
      if (!active || remote === null) return;
      if (remote.length) {
        setRequests(remote.map(fromApi));
      } else if (requests.length && !syncedLocalRequests.current) {
        syncedLocalRequests.current = true;
        void Promise.all(requests.map((row) => apiRequest<ApiRequest>("/custom-requests/", { method: "POST", body: JSON.stringify({ customer: row.customer, details: row.details, date: row.date || null, status: row.status, quote: row.quote ?? null, message: row.message ?? "" }) }))).then((saved) => {
          if (active && saved.every((row): row is ApiRequest => row !== null)) setRequests(saved.map(fromApi));
        });
      }
    });
    return () => { active = false; };
  }, [storageReady, requests, setRequests]);

  function addRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    const request: CustomerRequest = { id: `request-${Date.now()}`, customer: String(form.get("customer") ?? "").trim(), details: String(form.get("details") ?? "").trim(), date: String(form.get("date") ?? ""), status: "New" };
    if (!request.customer || !request.details) return;
    setRequests((current) => [request, ...current]); setCreating(false);
    void apiRequest<ApiRequest>("/custom-requests/", { method: "POST", body: JSON.stringify({ customer: request.customer, details: request.details, date: request.date || null, status: request.status, quote: null, message: "" }) }).then((saved) => { if (saved) setRequests((current) => current.map((row) => row.id === request.id ? fromApi(saved) : row)); });
  }
  function sendQuote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!quoting) return; const form = new FormData(event.currentTarget); const quote = Number(form.get("quote"));
    if (!Number.isFinite(quote) || quote < 0) return;
    const message = String(form.get("message") ?? "").trim();
    setRequests((current) => current.map((row) => row.id === quoting.id ? { ...row, quote, message, status: "Quoted" } : row));
    if (/^\d+$/.test(quoting.id)) void apiRequest<ApiRequest>(`/custom-requests/${quoting.id}/`, { method: "PATCH", body: JSON.stringify({ quote, message, status: "Quoted" }) });
    setQuoting(null);
  }
  function updateStatus(id: string, status: RequestStatus) { setRequests((current) => current.map((row) => row.id === id ? { ...row, status } : row)); if (/^\d+$/.test(id)) void apiRequest<ApiRequest>(`/custom-requests/${id}/`, { method: "PATCH", body: JSON.stringify({ status }) }); }
  const statusClass: Record<RequestStatus, string> = { New: "bg-[#edf2e8] text-[#45633e]", Quoted: "bg-[#f8f0df] text-[#91713a]", Accepted: "bg-[#eaf1e5] text-[#496b3e]", Declined: "bg-[#fbefeb] text-[#a35b4b]", Completed: "bg-[#edf1e8] text-[#4e6842]" };

  return <DashboardShell active="requests" searchPlaceholder="Search custom requests..." searchValue={search} onSearch={setSearch} actionLabel="Add request" onAction={() => setCreating(true)}>
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="text-[34px] font-bold leading-tight tracking-tight text-[#252923]">Custom requests</h1><p className="mt-1 text-[14px] text-[#858981]">Review special orders and agree on the details with each customer.</p></div><p className="pt-1 text-[13px] text-[#858981]">Thursday, 16 May</p></div>
    <div className="mt-7 grid gap-4 sm:grid-cols-3">{[{ label: "New requests", count: newCount, icon: "◇", detail: "Need a first response" }, { label: "Waiting on you", count: waitingCount, icon: "◷", detail: "Quote or follow-up needed" }, { label: "Accepted", count: acceptedCount, icon: "✓", detail: "Ready to prepare" }].map((card) => <article key={card.label} className="flex items-center justify-between rounded-xl border border-[#e3e6df] bg-white p-5"><div><p className="text-[13px] text-[#777e71]">{card.label}</p><p className="mt-2 text-[28px] font-bold">{card.count}</p><p className="mt-1 text-[11px] text-[#92978d]">{card.detail}</p></div><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#edf2e8] text-lg font-bold text-[#58794a]">{card.icon}</span></article>)}</div>
    <section className="mt-6 rounded-[18px] border border-[#e3e6df] bg-white p-5 md:p-7"><div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-[20px] font-bold">Customer requests</h2><p className="mt-1 text-[12px] text-[#858981]">Respond with a quote, accept the request, or decline it.</p></div><span className="rounded-full bg-[#edf2e8] px-3 py-2 text-[11px] font-semibold text-[#45633e]">{requests.length} total</span></div>
      <div className="mt-5 flex gap-2 overflow-x-auto border-b border-[#e8eae5] pb-3">{filters.map((option) => <button key={option} type="button" onClick={() => setFilter(option)} className={`rounded-full px-3 py-2 text-[11px] font-semibold ${filter === option ? "bg-[#405840] text-white" : "bg-[#f3f4f0] text-[#62675f] hover:bg-[#e9ece5]"}`}>{option}{option === "New" && newCount > 0 ? ` · ${newCount}` : ""}</button>)}</div>
      <div className="divide-y divide-[#e8eae5]">{visible.map((row) => <article key={row.id} className="grid gap-4 py-5 md:grid-cols-[1fr_auto] md:items-center"><div className="min-w-0"><div className="flex flex-wrap items-center gap-3"><h3 className="font-semibold text-[#292e27]">{row.customer}</h3><span className={`rounded-full px-3 py-1.5 text-[11px] font-semibold ${statusClass[row.status]}`}>{row.status}</span></div><p className="mt-2 text-[13px] leading-5 text-[#60655d]">{row.details}</p><div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#858981]">{row.date && <span>Needed by {new Date(`${row.date}T00:00:00`).toLocaleDateString("en-BD", { day: "numeric", month: "short", year: "numeric" })}</span>}{row.quote !== undefined && <span>Quote: ৳{row.quote.toFixed(2)}</span>}{row.message && <span>{row.message}</span>}</div></div>
        <div className="flex flex-wrap gap-2">{row.status === "New" && <><button type="button" onClick={() => setQuoting(row)} className="rounded-lg bg-[#587c48] px-3.5 py-2.5 text-[12px] font-semibold text-white">Send quote</button><button type="button" onClick={() => updateStatus(row.id, "Declined")} className="rounded-lg border border-[#ead5cf] px-3.5 py-2.5 text-[12px] font-semibold text-[#a35b4b]">Decline</button></>}{row.status === "Quoted" && <><button type="button" onClick={() => updateStatus(row.id, "Accepted")} className="rounded-lg bg-[#587c48] px-3.5 py-2.5 text-[12px] font-semibold text-white">Accept</button><button type="button" onClick={() => setQuoting(row)} className="rounded-lg border border-[#dfe3dc] px-3.5 py-2.5 text-[12px] font-semibold text-[#526f45]">Edit quote</button></>}{row.status === "Accepted" && <button type="button" onClick={() => updateStatus(row.id, "Completed")} className="rounded-lg border border-[#dfe3dc] px-3.5 py-2.5 text-[12px] font-semibold text-[#526f45]">Mark complete</button>}</div>
      </article>)}
      {!visible.length && <div className="py-12 text-center"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#edf2e8] text-xl text-[#58794a]">◇</span><p className="mt-3 text-[15px] font-semibold text-[#384237]">No requests here yet</p><p className="mt-1 text-[12px] text-[#858981]">New custom orders will appear here. You can add one to try the workflow.</p><button type="button" onClick={() => setCreating(true)} className="mt-4 rounded-lg bg-[#587c48] px-4 py-2.5 text-[12px] font-semibold text-white">＋ Add request</button></div>}</div>
    </section>
    {(creating || quoting) && <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16251c]/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) { setCreating(false); setQuoting(null); } }}><form onSubmit={quoting ? sendQuote : addRequest} className="w-full max-w-[560px] rounded-2xl bg-white p-6 shadow-2xl md:p-8"><div className="flex justify-between"><div><h2 className="text-2xl font-bold">{quoting ? "Send a quote" : "Add a custom request"}</h2><p className="mt-1 text-sm text-[#858981]">{quoting ? `Prepare a price for ${quoting.customer}.` : "Record a special order to try the request workflow."}</p></div><button type="button" aria-label="Close" onClick={() => { setCreating(false); setQuoting(null); }} className="text-2xl text-[#858981]">×</button></div>{quoting ? <div className="mt-6 grid gap-4"><label className="text-sm font-medium">Proposed price (BDT)<input type="number" name="quote" min="0" step="0.01" required defaultValue={quoting.quote} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium">Message<textarea name="message" rows={3} defaultValue={quoting.message} placeholder="Add a short note for the customer" className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label></div> : <div className="mt-6 grid gap-4"><label className="text-sm font-medium">Customer name<input name="customer" required className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium">Request details<textarea name="details" required rows={3} placeholder="What would the customer like?" className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium">Needed by<input name="date" type="date" className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label></div>}<div className="mt-7 flex justify-end gap-3"><button type="button" onClick={() => { setCreating(false); setQuoting(null); }} className="rounded-lg border border-[#dfe3dc] px-4 py-2.5 text-sm font-semibold">Cancel</button><button type="submit" className="rounded-lg bg-[#587c48] px-5 py-2.5 text-sm font-semibold text-white">{quoting ? "Send quote" : "Save request"}</button></div></form></div>}
  </DashboardShell>;
}
