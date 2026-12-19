"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { DashboardShell } from "@/shared/layouts/dashboard-shell";
import { apiFetch } from "@/shared/api/api-client";
import { VoiceFormControls } from "@/features/voice/voice-form-controls";
import { consumeVoiceConfirmation } from "@/features/voice/voice-confirmation";

type RequestStatus = "New" | "Quoted" | "Accepted" | "Declined" | "Preparing" | "Ready" | "Completed";
type CustomerRequest = {
  id: number;
  customer: string;
  food_name: string;
  details: string;
  portions: number;
  preferences: string;
  instructions: string;
  date: string | null;
  status: RequestStatus;
  quote: string | null;
  message: string;
  preparation_details: string;
  created_at: string;
};

const filters = ["All", "New", "Quoted", "Accepted", "Preparing", "Ready", "Completed", "Declined"] as const;
const money = (value: string | null) => value === null ? "—" : `৳${Number(value).toFixed(2)}`;
const statusClass: Record<RequestStatus, string> = {
  New: "bg-[#edf2e8] text-[#45633e]",
  Quoted: "bg-[#f8f0df] text-[#91713a]",
  Accepted: "bg-[#eaf1e5] text-[#496b3e]",
  Preparing: "bg-[#f8f0df] text-[#91713a]",
  Ready: "bg-[#edf2e8] text-[#45633e]",
  Declined: "bg-[#fbefeb] text-[#a35b4b]",
  Completed: "bg-[#edf1e8] text-[#4e6842]",
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(path, init);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data.detail ?? Object.values(data).flat().join(" ") ?? "The request could not be completed.";
    throw new Error(String(message));
  }
  return data as T;
}

export default function CustomRequestsPage() {
  const [requests, setRequests] = useState<CustomerRequest[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<(typeof filters)[number]>("All");
  const [responding, setResponding] = useState<CustomerRequest | null>(null);
  const [responseMode, setResponseMode] = useState<"accept" | "decline">("accept");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const responseFormRef = useRef<HTMLFormElement>(null);

  const refresh = useCallback(async () => {
    try {
      const rows = await request<CustomerRequest[]>("/custom-requests/");
      setRequests(rows);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Custom requests could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initialRefresh = window.setTimeout(() => { void refresh(); }, 0);
    const interval = window.setInterval(() => { void refresh(); }, 15000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearTimeout(initialRefresh);
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
  }, [refresh]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return requests.filter((row) => (filter === "All" || row.status === filter)
      && `${row.customer} ${row.food_name} ${row.details}`.toLowerCase().includes(query));
  }, [filter, requests, search]);

  async function changeStatus(row: CustomerRequest, status: RequestStatus, values: Record<string, string> = {}, confirmed = false) {
    if (!confirmed && !window.confirm(`Change ${row.food_name || "this request"} to ${status}?`)) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await request<CustomerRequest>(`/custom-requests/${row.id}/`, {
        method: "PATCH",
        body: JSON.stringify({ status, ...values }),
      });
      setResponding(null);
      setNotice(`${row.food_name} request updated to ${status}.`);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The status could not be updated.");
    } finally {
      setSaving(false);
    }
  }

  function submitResponse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!responding) return;
    const voiceConfirmed = consumeVoiceConfirmation(event.currentTarget);
    if (!voiceConfirmed && !window.confirm("Send this response to the Customer?")) return;
    const values = new FormData(event.currentTarget);
    const mode = String(values.get("mode"));
    if (mode === "accept") {
      void changeStatus(responding, "Accepted", {
        quote: String(values.get("quote") ?? ""),
        preparation_details: String(values.get("preparation_details") ?? "").trim(),
        message: String(values.get("message") ?? "").trim(),
      }, true);
    } else {
      void changeStatus(responding, "Declined", { message: String(values.get("message") ?? "").trim() }, true);
    }
  }

  const newCount = requests.filter((row) => row.status === "New" || row.status === "Quoted").length;
  const activeCount = requests.filter((row) => ["Accepted", "Preparing", "Ready"].includes(row.status)).length;

  return <DashboardShell active="requests" searchPlaceholder="Search custom requests..." searchValue={search} onSearch={setSearch} actionLabel="Refresh requests" onAction={() => void refresh()}>
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="text-[34px] font-bold leading-tight tracking-tight text-[#252923]">Custom requests</h1><p className="mt-1 text-[14px] text-[#858981]">Review requests sent to your Chef account and respond with a price and preparation plan.</p></div></div>
    {error && <p role="alert" className="mt-5 rounded-xl border border-[#ead5cf] bg-[#fff8f5] p-4 text-sm text-[#a35b4b]">{error}</p>}
    {notice && <p role="status" className="mt-5 rounded-xl border border-[#dce8d5] bg-[#f2f7ee] p-4 text-sm text-[#45633e]">{notice}</p>}
    <div className="mt-7 grid gap-4 sm:grid-cols-3">{[{ label: "New requests", count: newCount, detail: "Need a response" }, { label: "In progress", count: activeCount, detail: "Accepted for preparation" }, { label: "All requests", count: requests.length, detail: "Addressed to your Chef account" }].map((card) => <article key={card.label} className="rounded-xl border border-[#e3e6df] bg-white p-5"><p className="text-[13px] text-[#777e71]">{card.label}</p><p className="mt-2 text-[28px] font-bold">{card.count}</p><p className="mt-1 text-[11px] text-[#92978d]">{card.detail}</p></article>)}</div>
    <section className="mt-6 rounded-[18px] border border-[#e3e6df] bg-white p-5 md:p-7"><div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-[20px] font-bold">Requests for your kitchen</h2><p className="mt-1 text-[12px] text-[#858981]">Accept with a proposed price and preparation details, or decline with a reason.</p></div><span className="rounded-full bg-[#edf2e8] px-3 py-2 text-[11px] font-semibold text-[#45633e]">{requests.length} total</span></div>
      <div className="mt-5 flex gap-2 overflow-x-auto border-b border-[#e8eae5] pb-3">{filters.map((option) => <button key={option} type="button" onClick={() => setFilter(option)} className={`rounded-full px-3 py-2 text-[11px] font-semibold ${filter === option ? "bg-[#405840] text-white" : "bg-[#f3f4f0] text-[#62675f] hover:bg-[#e9ece5]"}`}>{option}</button>)}</div>
      <div className="divide-y divide-[#e8eae5]">{loading ? <p className="py-10 text-center text-sm text-[#858981]">Loading requests…</p> : visible.map((row) => <article key={row.id} className="grid gap-4 py-5 md:grid-cols-[1fr_auto] md:items-center"><div className="min-w-0"><div className="flex flex-wrap items-center gap-3"><h3 className="font-semibold text-[#292e27]">{row.food_name || "Custom food request"}</h3><span className={`rounded-full px-3 py-1.5 text-[11px] font-semibold ${statusClass[row.status]}`}>{row.status}</span></div><p className="mt-2 text-[13px] text-[#60655d]">From {row.customer} · {row.portions} portions</p><p className="mt-2 text-[13px] leading-5 text-[#60655d]">{row.details}</p>{row.preferences && <p className="mt-2 text-xs text-[#858981]">Preferences: {row.preferences}</p>}{row.instructions && <p className="mt-1 text-xs text-[#858981]">Instructions: {row.instructions}</p>}<div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#858981]">{row.date && <span>Needed by {new Date(`${row.date}T00:00:00`).toLocaleDateString("en-BD", { day: "numeric", month: "short", year: "numeric" })}</span>}{row.quote !== null && <span>Proposed price: {money(row.quote)}</span>}</div>{row.preparation_details && <p className="mt-3 rounded-lg bg-[#f7f8f4] p-3 text-xs leading-5 text-[#60655d]">Preparation: {row.preparation_details}</p>}{row.message && <p className="mt-2 text-xs text-[#a35b4b]">Response: {row.message}</p>}</div>
        <div className="flex flex-wrap gap-2">{(row.status === "New" || row.status === "Quoted") && <><button type="button" onClick={() => { setResponseMode("accept"); setResponding(row); }} className="rounded-lg bg-[#587c48] px-3.5 py-2.5 text-[12px] font-semibold text-white">Accept and respond</button><button type="button" onClick={() => { setResponseMode("decline"); setResponding(row); }} className="rounded-lg border border-[#ead5cf] px-3.5 py-2.5 text-[12px] font-semibold text-[#a35b4b]">Decline</button></>}{row.status === "Accepted" && <button type="button" disabled={saving} onClick={() => void changeStatus(row, "Preparing")} className="rounded-lg bg-[#587c48] px-3.5 py-2.5 text-[12px] font-semibold text-white disabled:opacity-50">Start preparation</button>}{row.status === "Preparing" && <button type="button" disabled={saving} onClick={() => void changeStatus(row, "Ready")} className="rounded-lg bg-[#587c48] px-3.5 py-2.5 text-[12px] font-semibold text-white disabled:opacity-50">Mark ready</button>}{row.status === "Ready" && <button type="button" disabled={saving} onClick={() => void changeStatus(row, "Completed")} className="rounded-lg bg-[#587c48] px-3.5 py-2.5 text-[12px] font-semibold text-white disabled:opacity-50">Complete request</button>}</div>
      </article>)}{!loading && !visible.length && <div className="py-12 text-center"><p className="text-[15px] font-semibold text-[#384237]">No requests here yet</p><p className="mt-1 text-[12px] text-[#858981]">Requests sent to your approved Chef account will appear here.</p></div>}</div>
    </section>
    {responding && <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16251c]/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setResponding(null); }}><form ref={responseFormRef} onSubmit={submitResponse} className="w-full max-w-[560px] rounded-2xl bg-white p-6 shadow-2xl md:p-8"><VoiceFormControls formRef={responseFormRef}/><div className="flex justify-between gap-4"><div><h2 className="text-2xl font-bold">Respond to {responding.food_name || "request"}</h2><p className="mt-1 text-sm text-[#858981]">Choose whether to accept or decline this request.</p></div><button type="button" aria-label="Close" onClick={() => setResponding(null)} className="text-2xl text-[#858981]">×</button></div><div className="mt-6 grid gap-4"><label className="text-sm font-medium">Response type<select name="mode" defaultValue={responseMode} onChange={(event) => setResponseMode(event.target.value as "accept" | "decline")} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"><option value="accept">Accept with a proposed price</option><option value="decline">Decline with a reason</option></select></label><label className="text-sm font-medium">Proposed price (BDT)<input type="number" name="quote" min="0.01" step="0.01" defaultValue={responding.quote ?? ""} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/><span className="mt-1 block text-xs text-[#858981]">Required when accepting.</span></label><label className="text-sm font-medium">Preparation details<textarea name="preparation_details" rows={3} defaultValue={responding.preparation_details} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/><span className="mt-1 block text-xs text-[#858981]">Required when accepting.</span></label><label className="text-sm font-medium">Message or decline reason<textarea name="message" rows={2} defaultValue={responding.message} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/><span className="mt-1 block text-xs text-[#858981]">Required when declining.</span></label></div><div className="mt-7 flex justify-end gap-3"><button type="button" disabled={saving} onClick={() => setResponding(null)} className="rounded-lg border border-[#dfe3dc] px-4 py-2.5 text-sm font-semibold">Cancel</button><button data-voice-action="save-form" type="submit" disabled={saving} className="rounded-lg bg-[#587c48] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Saving…" : "Send response"}</button></div></form></div>}
  </DashboardShell>;
}
