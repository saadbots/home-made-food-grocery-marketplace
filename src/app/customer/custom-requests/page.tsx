"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { CustomerShell } from "../../components/customer-shell";
import { apiFetch } from "../../components/api-client";
import { API_ROOT } from "../../components/auth-context";
import { VoiceFormControls } from "../../components/voice-form-controls";
import { consumeVoiceConfirmation } from "../../components/voice-confirmation";

type ChefOption = { id: number; name: string };
type CustomRequest = {
  id: number;
  chef_name: string;
  food_name: string;
  details: string;
  portions: number;
  preferences: string;
  instructions: string;
  date: string | null;
  status: "New" | "Quoted" | "Accepted" | "Declined" | "Preparing" | "Ready" | "Completed";
  quote: string | null;
  message: string;
  preparation_details: string;
  created_at: string;
};

const statuses: Record<CustomRequest["status"], string> = {
  New: "bg-[#edf2e8] text-[#45633e]",
  Quoted: "bg-[#f8f0df] text-[#91713a]",
  Accepted: "bg-[#eaf1e5] text-[#496b3e]",
  Declined: "bg-[#fbefeb] text-[#a35b4b]",
  Preparing: "bg-[#f8f0df] text-[#91713a]",
  Ready: "bg-[#edf2e8] text-[#45633e]",
  Completed: "bg-[#edf1e8] text-[#4e6842]",
};

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(url, init);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data.detail ?? Object.values(data).flat().join(" ") ?? "The request could not be completed.";
    throw new Error(String(message));
  }
  return data as T;
}

export default function CustomerCustomRequestsPage() {
  const [chefs, setChefs] = useState<ChefOption[]>([]);
  const [requests, setRequests] = useState<CustomRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const formRef = useRef<HTMLFormElement>(null);

  const refreshRequests = useCallback(async () => {
    try {
      setRequests(await request<CustomRequest[]>(`${API_ROOT}/customer/custom-requests/`));
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your custom requests could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.all([
      request<ChefOption[]>(`${API_ROOT}/v1/chefs/`),
      request<CustomRequest[]>(`${API_ROOT}/customer/custom-requests/`),
    ]).then(([availableChefs, customerRequests]) => {
      if (!active) return;
      setChefs(availableChefs);
      setRequests(customerRequests);
      setError("");
    }).catch((cause) => {
      if (active) setError(cause instanceof Error ? cause.message : "Custom ordering is unavailable.");
    }).finally(() => { if (active) setLoading(false); });
    const interval = window.setInterval(() => { void refreshRequests(); }, 15000);
    window.addEventListener("focus", refreshRequests);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshRequests);
    };
  }, [refreshRequests]);

  async function submitRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!consumeVoiceConfirmation(event.currentTarget) && !window.confirm("Send this custom food request to the selected Chef?")) return;
    const formElement = event.currentTarget;
    setSubmitting(true);
    setError("");
    setNotice("");
    const form = new FormData(formElement);
    const payload = {
      chef_id: Number(form.get("chef_id")),
      food_name: String(form.get("food_name") ?? "").trim(),
      details: String(form.get("details") ?? "").trim(),
      portions: Number(form.get("portions")),
      preferences: String(form.get("preferences") ?? "").trim(),
      instructions: String(form.get("instructions") ?? "").trim(),
      date: String(form.get("date") ?? "") || null,
    };
    try {
      await request<CustomRequest>(`${API_ROOT}/customer/custom-requests/`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      formElement.reset();
      setNotice("Your custom food request was sent to the Chef.");
      await refreshRequests();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your request could not be submitted.");
    } finally {
      setSubmitting(false);
    }
  }

  return <CustomerShell active="requests"><div className="mx-auto max-w-7xl px-4 pb-16 pt-7 sm:px-6 sm:pt-10 lg:px-8">
    <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-[#7b8b73]">Made to order</p><h1 className="mt-2 text-3xl font-bold sm:text-4xl">Custom food requests</h1><p className="mt-2 text-sm text-[#758072]">Tell an approved Chef what you would like, then follow their response here.</p></div>
    {error && <p role="alert" className="mt-5 rounded-xl border border-[#edd8d1] bg-[#fff8f5] p-4 text-sm text-[#955444]">{error}</p>}
    {notice && <p role="status" className="mt-5 rounded-xl border border-[#dce8d5] bg-[#f2f7ee] p-4 text-sm text-[#45633e]">{notice}</p>}
    <div className="mt-7 grid gap-6 lg:grid-cols-[0.85fr_1.15fr]">
      <form ref={formRef} onSubmit={submitRequest} className="h-fit rounded-2xl border border-[#e7ebe3] bg-white p-5 sm:p-6"><VoiceFormControls formRef={formRef}/><h2 className="text-xl font-bold">Request a dish</h2><p className="mt-1 text-sm text-[#758072]">Your account name and identity are attached automatically.</p>
        <div className="mt-5 grid gap-4"><label className="text-sm font-semibold">Choose a Chef<select name="chef_id" required defaultValue="" className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] bg-white px-3 py-2.5"><option value="" disabled>Select an approved Chef</option>{chefs.map((chef) => <option key={chef.id} value={chef.id}>{chef.name}</option>)}</select></label><label className="text-sm font-semibold">Food name<input name="food_name" required maxLength={150} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5" placeholder="e.g. vegetable biryani"/></label><label className="text-sm font-semibold">Description<textarea name="details" required maxLength={5000} rows={3} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5" placeholder="Describe what you would like"></textarea></label><label className="text-sm font-semibold">Portions<input name="portions" type="number" required min={1} max={1000} step={1} defaultValue={2} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-semibold">Preferences<textarea name="preferences" maxLength={3000} rows={2} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5" placeholder="Dietary preferences or ingredients to avoid"></textarea></label><label className="text-sm font-semibold">Instructions<textarea name="instructions" maxLength={3000} rows={2} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5" placeholder="Serving or packaging instructions"></textarea></label><label className="text-sm font-semibold">Needed by (optional)<input name="date" type="date" className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label></div>
        <button data-voice-action="save-form" type="submit" disabled={submitting || !chefs.length} className="mt-5 w-full rounded-full bg-[#587c48] px-5 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">{submitting ? "Sending…" : "Send request"}</button>{!loading && !chefs.length && <p className="mt-3 text-xs text-[#758072]">There are no approved Chefs available yet.</p>}
      </form>

      <section className="rounded-2xl border border-[#e7ebe3] bg-white p-5 sm:p-6"><div className="flex items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Your requests</h2><p className="mt-1 text-sm text-[#758072]">Chef responses and fulfillment status appear here.</p></div><button type="button" onClick={() => void refreshRequests()} className="rounded-full border border-[#dfe3dc] px-3 py-2 text-xs font-semibold">Refresh</button></div>
        {loading ? <p className="mt-6 animate-pulse rounded-xl bg-[#f4f5f1] p-5 text-sm text-[#758072]">Loading your requests…</p> : requests.length ? <div className="mt-5 space-y-4">{requests.map((row) => <article key={row.id} className="rounded-xl border border-[#edf0e9] p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-bold">{row.food_name || "Custom food request"}</h3><p className="mt-1 text-xs text-[#758072]">For {row.chef_name} · {row.portions} portions · {new Date(row.created_at).toLocaleDateString("en-BD", { dateStyle: "medium", timeZone: "Asia/Dhaka" })}</p></div><span className={`rounded-full px-3 py-1.5 text-xs font-bold ${statuses[row.status]}`}>{row.status}</span></div><p className="mt-3 whitespace-pre-line text-sm text-[#606a5e]">{row.details}</p>{row.preferences && <p className="mt-2 text-xs text-[#758072]">Preferences: {row.preferences}</p>}{row.instructions && <p className="mt-1 text-xs text-[#758072]">Instructions: {row.instructions}</p>}{row.date && <p className="mt-2 text-xs text-[#758072]">Needed by {new Date(`${row.date}T00:00:00`).toLocaleDateString("en-BD", { dateStyle: "medium" })}</p>}{row.quote !== null && <p className="mt-3 font-semibold">Proposed price: ৳{Number(row.quote).toFixed(2)}</p>}{row.preparation_details && <div className="mt-3 rounded-lg bg-[#f7f8f4] p-3"><p className="text-xs font-bold">Preparation details</p><p className="mt-1 whitespace-pre-line text-sm text-[#606a5e]">{row.preparation_details}</p></div>}{row.message && <p className={`mt-3 text-sm ${row.status === "Declined" ? "text-[#a35b4b]" : "text-[#606a5e]"}`}>{row.status === "Declined" ? "Chef's response:" : "Chef's message:"} {row.message}</p>}</article>)}</div> : <div className="mt-6 rounded-xl border border-dashed border-[#d9e0d5] px-5 py-10 text-center"><h3 className="font-semibold">No custom requests yet</h3><p className="mt-1 text-sm text-[#798276]">Choose an approved Chef and send your first request.</p></div>}
      </section>
    </div>
  </div></CustomerShell>;
}
