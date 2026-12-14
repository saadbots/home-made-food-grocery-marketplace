"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import Image from "next/image";
import { API_ROOT } from "../../components/auth-context";
import { consumeVoiceConfirmation, grantVoiceConfirmation } from "../../components/voice-confirmation";
import { apiFetch } from "../../components/api-client";

type Report = { id: number; original_name: string; content_type: string; byte_size: number; uploaded_at: string };
type Insights = {
  message: string;
  ai_status: string;
  recommendations: Array<{ id: number; name: string; category: string; price: string; chef_name: string; allergen_status: string }>;
  allergen_information_unknown: Array<{ id: number; name: string; category: string; price: string; chef_name: string; allergen_status: string }>;
  excluded_matches: Array<{ id: number; name: string; matched_allergens: string[] }>;
};
type DemoCandidates = { health_condition_candidates: string[]; dietary_restriction_candidates: string[]; allergy_candidates: string[]; review_note: string };
type ReportCandidates = Record<"dietary_preferences" | "dietary_restrictions" | "allergies" | "health_conditions" | "health_goals", string[]>;

async function responseData<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(body.detail ?? Object.values(body).flat().join(" ") ?? "Request failed."));
  return body as T;
}

export function HealthReportsAndInsights({ onPrefillProfile }: { onPrefillProfile: (values: Partial<Record<keyof ReportCandidates, string[]>>) => void }) {
  const [reports, setReports] = useState<Report[]>([]);
  const [insights, setInsights] = useState<Insights | null>(null);
  const [preview, setPreview] = useState<{ url: string; type: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [demoConsent, setDemoConsent] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [demoAnalysis, setDemoAnalysis] = useState<DemoCandidates | null>(null);
  const [selectedCandidates, setSelectedCandidates] = useState<Set<string>>(new Set());
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const [profileNotice, setProfileNotice] = useState("");
  const [reportConsent, setReportConsent] = useState(false);
  const [analysisBusyId, setAnalysisBusyId] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const replaceId = useRef<number | null>(null);

  async function reload() {
    const [reportResponse, insightsResponse] = await Promise.all([
      apiFetch(`${API_ROOT}/customer/health/reports/`),
      apiFetch(`${API_ROOT}/customer/health/insights/`),
    ]);
    const [reportResult, insightResult] = await Promise.allSettled([
      responseData<Report[]>(reportResponse), responseData<Insights>(insightsResponse),
    ]);
    if (reportResult.status === "fulfilled") setReports(reportResult.value);
    if (insightResult.status === "fulfilled") setInsights(insightResult.value);
    const failures = [reportResult, insightResult].filter((result): result is PromiseRejectedResult => result.status === "rejected");
    if (failures.length) throw failures[0].reason;
  }

  useEffect(() => {
    let active = true;
    // The refresh is asynchronous; state updates happen after its network responses resolve.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload().catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "Health information could not be loaded."); });
    return () => { active = false; if (preview) URL.revokeObjectURL(preview.url); };
    // Load once; profile updates are separate and explicit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    if (!consumeVoiceConfirmation(event.currentTarget) && !window.confirm("Upload this private medical report to your health profile?")) return;
    if (!window.confirm("Upload this private medical report to your health profile?")) return;
    if (file.size > 10 * 1024 * 1024 || !["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Choose a PDF, JPEG, PNG, or WebP file no larger than 10 MB.");
      return;
    }
    setBusy(true); setError("");
    const form = new FormData(); form.set("file", file);
    try {
      const target = replaceId.current === null
        ? `${API_ROOT}/customer/health/reports/`
        : `${API_ROOT}/customer/health/reports/${replaceId.current}/`;
      await responseData(await apiFetch(target, { method: replaceId.current === null ? "POST" : "PATCH", body: form }));
      replaceId.current = null;
      await reload();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The report could not be saved."); }
    finally { setBusy(false); }
  }

  async function openReport(report: Report) {
    setError("");
    try {
      const response = await apiFetch(`${API_ROOT}/customer/health/reports/${report.id}/download/`);
      if (!response.ok) throw new Error("The private report could not be opened.");
      const url = URL.createObjectURL(await response.blob());
      setPreview((current) => { if (current) URL.revokeObjectURL(current.url); return { url, type: report.content_type, name: report.original_name }; });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The private report could not be opened."); }
  }

  async function remove(report: Report) {
    if (!window.confirm(`Delete ${report.original_name} from your private health profile?`)) return;
    setBusy(true); setError("");
    try {
      const response = await apiFetch(`${API_ROOT}/customer/health/reports/${report.id}/`, { method: "DELETE" });
      if (!response.ok) await responseData(response);
      if (preview?.name === report.original_name) { URL.revokeObjectURL(preview.url); setPreview(null); }
      await reload();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The report could not be deleted."); }
    finally { setBusy(false); }
  }

  async function analyzeSyntheticReport() {
    setDemoBusy(true); setError(""); setProfileNotice(""); setReviewConfirmed(false);
    try {
      const response = await apiFetch(`${API_ROOT}/customer/health/reports/demo-analysis/`, {
        method: "POST", body: JSON.stringify({ external_ai_consent: demoConsent }),
      });
      const result = await responseData<{ candidates: DemoCandidates }>(response);
      setDemoAnalysis(result.candidates);
      setSelectedCandidates(new Set());
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The synthetic sample could not be analyzed."); }
    finally { setDemoBusy(false); }
  }

  async function analyzeReport(report: Report) {
    if (!reportConsent) return;
    if (!window.confirm("This sends the selected private report file to Google Gemini for text extraction. Continue only if you consent to Google processing this health information.")) return;
    setAnalysisBusyId(report.id); setError(""); setProfileNotice(""); setDemoAnalysis(null);
    try {
      const response = await apiFetch(`${API_ROOT}/customer/health/reports/${report.id}/analyze/`, {
        method: "POST", body: JSON.stringify({ external_ai_consent: true }),
      });
      const result = await responseData<{ candidates: ReportCandidates; disclaimer: string }>(response);
      onPrefillProfile(result.candidates);
      setProfileNotice(`${result.disclaimer} Candidate values have been added to the profile form above but are not saved yet. Review them and click Save profile if you choose.`);
      document.querySelector("form")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The report could not be analyzed."); }
    finally { setAnalysisBusyId(null); }
  }

  async function applyCandidates() {
    if (!demoAnalysis || !reviewConfirmed) return;
    const chosen: Record<string, string[]> = { health_conditions: [], dietary_restrictions: [], allergies: [] };
    for (const [key, values] of [
      ["health_conditions", demoAnalysis.health_condition_candidates],
      ["dietary_restrictions", demoAnalysis.dietary_restriction_candidates],
      ["allergies", demoAnalysis.allergy_candidates],
    ] as const) chosen[key] = values.filter((value) => selectedCandidates.has(`${key}:${value}`));
    if (!Object.values(chosen).some((items) => items.length)) return;
    if (!window.confirm("Save the selected synthetic demo candidates to your private profile? They are not verified medical information.")) return;
    setDemoBusy(true); setError(""); setProfileNotice("");
    try {
      const profileResponse = await apiFetch(`${API_ROOT}/customer/profile/`);
      const profile = await responseData<{ health_conditions: string; dietary_restrictions: string; allergies: string }>(profileResponse);
      const append = (existing: string, additions: string[]) => [...new Set([existing.trim(), ...additions].filter(Boolean))].join("\n");
      const saveResponse = await apiFetch(`${API_ROOT}/customer/profile/`, {
        method: "PATCH",
        body: JSON.stringify({
          health_conditions: append(profile.health_conditions, chosen.health_conditions),
          dietary_restrictions: append(profile.dietary_restrictions, chosen.dietary_restrictions),
          allergies: append(profile.allergies, chosen.allergies),
        }),
      });
      await responseData(saveResponse);
      setProfileNotice("Selected synthetic candidates were saved. Review and edit them in your profile; they are not verified findings.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The selected candidates could not be saved."); }
    finally { setDemoBusy(false); }
  }

  const candidateCheckbox = (field: keyof DemoCandidates, profileField: string, label: string) => {
    const values = demoAnalysis?.[field];
    if (!Array.isArray(values) || !values.length) return null;
    return <fieldset key={field} className="mt-3"><legend className="text-sm font-semibold">{label}</legend><div className="mt-1 space-y-2">{values.map((value) => { const key = `${profileField}:${value}`; return <label key={key} className="flex gap-2 text-sm leading-5"><input type="checkbox" checked={selectedCandidates.has(key)} onChange={(event) => setSelectedCandidates((current) => { const next = new Set(current); if (event.target.checked) next.add(key); else next.delete(key); return next; })} className="mt-1 accent-[#587c48]"/><span>{value}</span></label>; })}</div></fieldset>;
  };

  const pick = (id: number | null, button?: HTMLButtonElement) => { replaceId.current = id; if (button && consumeVoiceConfirmation(button)) grantVoiceConfirmation(input.current); input.current?.click(); };
  return <div className="mt-6 space-y-6">
    {error && <p role="alert" className="rounded-xl border border-[#edd8d1] bg-[#fff8f5] p-4 text-sm text-[#955444]">{error}</p>}
    <section className="rounded-2xl border border-[#e7ebe3] bg-white p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-lg font-bold">Private medical reports</h2><p className="mt-1 max-w-2xl text-sm leading-6 text-[#758072]">Reports are stored privately in the project database and visible only to your Customer account. They are never sent to AI unless you explicitly opt in for an individual analysis below.</p></div>
        <button data-voice-action="upload-report" type="button" disabled={busy} onClick={(event) => pick(null, event.currentTarget)} className="rounded-full bg-[#587c48] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">Upload report</button></div>
      <input ref={input} hidden type="file" accept="application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp" onChange={upload}/>
      <p className="mt-2 text-xs text-[#858981]">PDF, JPEG, PNG, or WebP · up to 10 MB. Uploading a replacement preserves the current file if validation fails.</p>
      <div className="mt-4 rounded-xl border border-[#eadfce] bg-[#fffaf2] p-4"><label className="flex items-start gap-2 text-sm leading-6"><input type="checkbox" checked={reportConsent} onChange={(event) => setReportConsent(event.target.checked)} className="mt-1 accent-[#587c48]"/><span><strong>Allow external AI analysis:</strong> I understand that clicking Analyze will send the selected report file, which may contain sensitive health information, to Google Gemini. Google’s data handling terms apply. I can leave this unchecked and keep the report private.</span></label></div>
      {reports.length ? <ul className="mt-5 divide-y divide-[#edf0e9]">{reports.map((report) => <li key={report.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="truncate text-sm font-semibold">{report.original_name}</p><p className="text-xs text-[#758072]">{(report.byte_size / 1024).toFixed(0)} KB · {new Date(report.uploaded_at).toLocaleDateString()}</p></div><div className="flex flex-wrap gap-2"><button type="button" disabled={!reportConsent || analysisBusyId !== null} onClick={() => void analyzeReport(report)} className="rounded-full bg-[#587c48] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">{analysisBusyId === report.id ? "Analyzing…" : "Analyze & prefill profile"}</button><button type="button" onClick={() => void openReport(report)} className="rounded-full border border-[#dfe5da] px-3 py-1.5 text-xs font-semibold">Preview / download</button><button type="button" disabled={busy} onClick={() => pick(report.id)} className="rounded-full border border-[#dfe5da] px-3 py-1.5 text-xs font-semibold">Replace</button><button type="button" disabled={busy} onClick={() => void remove(report)} className="rounded-full border border-[#f0d4ca] px-3 py-1.5 text-xs font-semibold text-[#955444]">Delete</button></div></li>)}</ul> : <p className="mt-5 rounded-xl bg-[#f7f8f5] p-4 text-sm text-[#758072]">No reports uploaded.</p>}
      {preview && <div className="mt-5 rounded-xl border border-[#e7ebe3] p-3"><div className="mb-2 flex justify-between gap-3"><p className="truncate text-sm font-semibold">{preview.name}</p><button type="button" onClick={() => { URL.revokeObjectURL(preview.url); setPreview(null); }} className="text-sm font-semibold">Close</button></div>{preview.type === "application/pdf" ? <iframe title="Private medical report preview" src={preview.url} className="h-[min(70vh,700px)] w-full rounded-lg"/> : <Image src={preview.url} alt="Private medical report preview" width={1200} height={900} unoptimized className="max-h-[70vh] max-w-full rounded-lg object-contain"/>}</div>}
    </section>
    <section className="rounded-2xl border border-[#e7ebe3] bg-white p-5 sm:p-7"><div><h2 className="text-lg font-bold">Synthetic medical-report demo</h2><p className="mt-1 max-w-3xl text-sm leading-6 text-[#758072]">This demo analyzes a fabricated sample written into the backend. It never reads or sends your uploaded reports or saved health profile. With the consent box checked and Gemini configured, only this synthetic text is sent to Google. Otherwise, a local sample result is shown.</p></div>
      <label className="mt-4 flex items-start gap-2 text-xs leading-5 text-[#626e60]"><input type="checkbox" checked={demoConsent} onChange={(event) => setDemoConsent(event.target.checked)} className="mt-1 accent-[#587c48]"/><span>I consent to send this synthetic demo text to Google Gemini. On Google’s free tier, submitted content may be used to improve Google products. No real report or profile information is included.</span></label>
      <button type="button" disabled={demoBusy} onClick={() => void analyzeSyntheticReport()} className="mt-4 rounded-full bg-[#587c48] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">{demoBusy ? "Analyzing sample…" : "Analyze synthetic sample"}</button>
      {demoAnalysis && <div className="mt-5 rounded-xl border border-[#e7ebe3] bg-[#fafbf9] p-4"><p className="font-semibold">Review candidate information</p><p className="mt-1 text-xs leading-5 text-[#758072]">{demoAnalysis.review_note} Select only what you want to save.</p>{candidateCheckbox("health_condition_candidates", "health_conditions", "Possible health-condition notes")}{candidateCheckbox("dietary_restriction_candidates", "dietary_restrictions", "Dietary restrictions")}{candidateCheckbox("allergy_candidates", "allergies", "Allergy candidates")}
        <label className="mt-4 flex items-start gap-2 border-t border-[#e7ebe3] pt-3 text-xs leading-5"><input type="checkbox" checked={reviewConfirmed} onChange={(event) => setReviewConfirmed(event.target.checked)} className="mt-1 accent-[#587c48]"/><span>I reviewed the selected entries and understand these synthetic AI candidates are unverified, not medical advice, and will be saved only after I choose the button below.</span></label>
        <button type="button" disabled={demoBusy || !reviewConfirmed || !selectedCandidates.size} onClick={() => void applyCandidates()} className="mt-3 rounded-full border border-[#587c48] px-4 py-2 text-sm font-semibold text-[#416039] disabled:opacity-50">Save selected candidates to my profile</button>
      </div>}
      {profileNotice && <p role="status" className="mt-3 rounded-lg bg-[#f2f7ee] p-3 text-sm text-[#45633e]">{profileNotice}</p>}
    </section>
    <section className="rounded-2xl border border-[#e7ebe3] bg-white p-5 sm:p-7"><div><h2 className="text-lg font-bold">Dietary insights & food suggestions</h2><p className="mt-1 text-sm leading-6 text-[#758072]">{insights?.message ?? "Checking your saved dietary profile and available food."}</p></div>
      {insights?.ai_status && <p className="mt-3 rounded-lg bg-[#f7f8f5] p-3 text-xs leading-5 text-[#697364]">{insights.ai_status}</p>}
      {insights && <div className="mt-5 grid gap-5 lg:grid-cols-2"><div><h3 className="font-bold">Listed ingredients and allergens with no detected profile conflict</h3>{insights.recommendations.length ? <ul className="mt-2 space-y-2">{insights.recommendations.map((food) => <li key={food.id} className="rounded-lg bg-[#f4f7f1] p-3 text-sm"><span className="font-semibold">{food.name}</span><span className="text-[#758072]"> · {food.chef_name} · ৳{food.price}</span></li>)}</ul> : <p className="mt-2 text-sm text-[#758072]">No foods currently meet this information check.</p>}</div>
        <div><h3 className="font-bold">Ingredient or allergen information incomplete</h3>{insights.allergen_information_unknown.length ? <ul className="mt-2 space-y-2">{insights.allergen_information_unknown.map((food) => <li key={food.id} className="rounded-lg bg-[#fff8f1] p-3 text-sm"><span className="font-semibold">{food.name}</span><span className="text-[#758072]"> · Ask the Chef to confirm ingredients and allergens.</span></li>)}</ul> : <p className="mt-2 text-sm text-[#758072]">No listings with incomplete information found.</p>}</div>
      </div>}
      {insights?.excluded_matches.length ? <div className="mt-5"><h3 className="font-bold text-[#955444]">Not suggested due to listed allergy matches</h3><p className="mt-1 text-xs text-[#758072]">{insights.excluded_matches.map((food) => `${food.name} (${food.matched_allergens.join(", ")})`).join(" · ")}</p></div> : null}
      <p className="mt-5 text-xs leading-5 text-[#858981]">These database-driven suggestions are not an AI diagnosis or medical advice. Allergen matching uses text entered in your profile and the Chef’s listed food allergens; it cannot guarantee safety. Confirm every order directly with the Chef.</p>
    </section>
  </div>;
}
