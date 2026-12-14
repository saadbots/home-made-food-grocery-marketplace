"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { CustomerShell } from "../../components/customer-shell";
import { apiFetch } from "../../components/api-client";
import { API_ROOT } from "../../components/auth-context";
import { HealthReportsAndInsights } from "./health-reports";
import { VoiceFormControls } from "../../components/voice-form-controls";
import { consumeVoiceConfirmation } from "../../components/voice-confirmation";

type CustomerProfile = {
  id: number;
  name: string;
  email: string;
  phone: string;
  dietary_preferences: string;
  dietary_restrictions: string;
  allergies: string;
  health_conditions: string;
  health_goals: string;
};
type EditableProfile = Pick<CustomerProfile, "phone" | "dietary_preferences" | "dietary_restrictions" | "allergies" | "health_conditions" | "health_goals">;
const emptyEditableProfile: EditableProfile = { phone: "", dietary_preferences: "", dietary_restrictions: "", allergies: "", health_conditions: "", health_goals: "" };

async function readResponse<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = body.detail ?? Object.values(body).flat().join(" ") ?? "Profile could not be loaded.";
    throw new Error(String(message));
  }
  return body as T;
}

export default function CustomerProfilePage() {
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [draft, setDraft] = useState<EditableProfile>(emptyEditableProfile);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    let active = true;
    void apiFetch(`${API_ROOT}/customer/profile/`).then(readResponse<CustomerProfile>).then((data) => {
      if (active) { setProfile(data); setDraft({ phone: data.phone, dietary_preferences: data.dietary_preferences, dietary_restrictions: data.dietary_restrictions, allergies: data.allergies, health_conditions: data.health_conditions, health_goals: data.health_goals }); }
    }).catch((cause) => {
      if (active) setError(cause instanceof Error ? cause.message : "Your profile could not be loaded.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile) return;
    if (!consumeVoiceConfirmation(event.currentTarget) && !window.confirm("Save these private contact, dietary, and health profile changes?")) return;
    setSaving(true);
    setError("");
    setNotice("");
    const payload = {
      phone: draft.phone.trim(),
      dietary_preferences: draft.dietary_preferences.trim(),
      dietary_restrictions: draft.dietary_restrictions.trim(),
      allergies: draft.allergies.trim(),
      health_conditions: draft.health_conditions.trim(),
      health_goals: draft.health_goals.trim(),
    };
    try {
      const response = await apiFetch(`${API_ROOT}/customer/profile/`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      const saved = await readResponse<CustomerProfile>(response);
      setProfile(saved);
      setDraft({ phone: saved.phone, dietary_preferences: saved.dietary_preferences, dietary_restrictions: saved.dietary_restrictions, allergies: saved.allergies, health_conditions: saved.health_conditions, health_goals: saved.health_goals });
      setNotice("Your profile was saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your profile could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  function prefillHealthFields(candidates: Partial<Record<"dietary_preferences" | "dietary_restrictions" | "allergies" | "health_conditions" | "health_goals", string[]>>) {
    setDraft((current) => {
      const next = { ...current };
      for (const [name, values] of Object.entries(candidates)) {
        if (!values?.length) continue;
        const fieldName = name as keyof EditableProfile;
        const existing = next[fieldName].split("\n").map((item) => item.trim()).filter(Boolean);
        next[fieldName] = [...new Set([...existing, ...values.map((value) => value.trim()).filter(Boolean)])].join("\n");
      }
      return next;
    });
    setNotice("AI extraction candidates have been added to the profile form above but are not saved. Review each field, correct anything inaccurate, then choose Save profile if you want to keep them.");
  }

  return <CustomerShell active="profile"><div className="mx-auto max-w-4xl px-4 pb-16 pt-7 sm:px-6 sm:pt-10 lg:px-8">
    <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-[#7b8b73]">Your account</p><h1 className="mt-2 text-3xl font-bold sm:text-4xl">Customer profile</h1><p className="mt-2 text-sm text-[#758072]">Manage your contact details and food preferences.</p></div>
    {error && <p role="alert" className="mt-5 rounded-xl border border-[#edd8d1] bg-[#fff8f5] p-4 text-sm text-[#955444]">{error}</p>}
    {notice && <p role="status" className="mt-5 rounded-xl border border-[#dce8d5] bg-[#f2f7ee] p-4 text-sm text-[#45633e]">{notice}</p>}
    {loading ? <div className="mt-7 animate-pulse rounded-2xl bg-white p-8 text-sm text-[#758072]">Loading profile…</div> : profile && <form ref={formRef} onSubmit={saveProfile} className="mt-7 space-y-6 rounded-2xl border border-[#e7ebe3] bg-white p-5 sm:p-7">
      <VoiceFormControls formRef={formRef}/>
      <section><h2 className="text-lg font-bold">Contact details</h2><p className="mt-1 text-sm text-[#758072]">Your name and email are attached to your account.</p><div className="mt-4 grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold">Name<input readOnly value={profile.name} className="mt-1.5 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2.5 font-normal"/></label><label className="text-sm font-semibold">Email<input readOnly value={profile.email} className="mt-1.5 w-full rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2.5 font-normal"/></label><label className="text-sm font-semibold sm:col-span-2">Phone number<input name="phone" type="tel" maxLength={30} value={draft.phone} onChange={(event) => setDraft((current) => ({ ...current, phone: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5 font-normal"/></label></div></section>
      <section className="border-t border-[#edf0e9] pt-6"><h2 className="text-lg font-bold">Food preferences</h2><p className="mt-1 text-sm text-[#758072]">These notes are private to your Customer account and are not shown on marketplace listings.</p><div className="mt-4 grid gap-4"><label className="text-sm font-semibold">Dietary preferences<textarea name="dietary_preferences" maxLength={2000} rows={3} value={draft.dietary_preferences} onChange={(event) => setDraft((current) => ({ ...current, dietary_preferences: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5 font-normal" placeholder="For example: vegetarian, halal, low spice"/></label><label className="text-sm font-semibold">Dietary restrictions<textarea name="dietary_restrictions" maxLength={2000} rows={3} value={draft.dietary_restrictions} onChange={(event) => setDraft((current) => ({ ...current, dietary_restrictions: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5 font-normal" placeholder="Foods or ingredients you avoid"/></label><label className="text-sm font-semibold">Allergies<textarea name="allergies" maxLength={2000} rows={3} value={draft.allergies} onChange={(event) => setDraft((current) => ({ ...current, allergies: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5 font-normal" placeholder="List known food allergies"/></label><label className="text-sm font-semibold">Health conditions (optional)<textarea name="health_conditions" maxLength={2000} rows={3} value={draft.health_conditions} onChange={(event) => setDraft((current) => ({ ...current, health_conditions: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5 font-normal" placeholder="Only share information you want stored in this private profile"/></label><label className="text-sm font-semibold">Health goals (optional)<textarea name="health_goals" maxLength={2000} rows={3} value={draft.health_goals} onChange={(event) => setDraft((current) => ({ ...current, health_goals: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5 font-normal" placeholder="For example: balanced meals or lower-sodium options"/></label></div><p className="mt-3 text-xs leading-5 text-[#858981]">Please confirm ingredient and allergen details with the Chef before ordering. This profile does not replace product-specific allergen information.</p></section>
      <div className="flex justify-end border-t border-[#edf0e9] pt-5"><button data-voice-action="save-form" type="submit" disabled={saving} className="rounded-full bg-[#587c48] px-6 py-3 text-sm font-bold text-white disabled:opacity-50">{saving ? "Saving…" : "Save profile"}</button></div>
    </form>}
    {!loading && profile && <HealthReportsAndInsights onPrefillProfile={prefillHealthFields}/>}
  </div></CustomerShell>;
}
