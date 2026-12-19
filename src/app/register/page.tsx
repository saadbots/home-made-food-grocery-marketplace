"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/shared/auth/auth-context";
import { VoiceFormControls } from "@/features/voice/voice-form-controls";
import { consumeVoiceConfirmation } from "@/features/voice/voice-confirmation";

export default function RegisterPage() {
  const { register } = useAuth();
  const [role, setRole] = useState<"customer" | "chef">("customer");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!consumeVoiceConfirmation(event.currentTarget) && !window.confirm("Create this account with the details currently shown? Passwords must be typed into the password field.")) return;
    setError(""); setBusy(true);
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    try { await register(role, { name: String(values.name), email: String(values.email), password: String(values.password) }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to create account."); }
    finally { setBusy(false); }
  }
  return <main className="flex min-h-screen items-center justify-center bg-[#f5f6f1] px-4 py-10 text-[#292e27]"><section className="w-full max-w-md rounded-2xl bg-white p-8 shadow-sm"><Link href="/login" className="text-sm font-semibold text-[#587c48]">Home Made Food</Link><h1 className="mt-6 text-3xl font-bold">Create account</h1><p className="mt-2 text-sm text-[#73796f]">Chef accounts need approval before the Chef panel opens.</p>
    <form ref={formRef} onSubmit={submit} className="mt-7 space-y-4"><VoiceFormControls formRef={formRef}/><label className="block text-sm font-medium">I am joining as<select name="role" value={role} onChange={(event) => setRole(event.target.value as "customer" | "chef")} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] bg-white px-3 py-3"><option value="customer">Customer</option><option value="chef">Chef</option></select></label><label className="block text-sm font-medium">Full name<input name="name" autoComplete="name" required maxLength={150} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-3" /></label><label className="block text-sm font-medium">Email<input name="email" type="email" autoComplete="email" required className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-3" /></label><label className="block text-sm font-medium">Password<input name="password" type="password" autoComplete="new-password" required minLength={8} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-3" /><span className="mt-1 block text-xs text-[#73796f]">Django’s configured password validators are enforced.</span></label>{error && <p role="alert" className="text-sm text-red-700">{error}</p>}<button data-voice-action="save-form" type="submit" disabled={busy} className="w-full rounded-lg bg-[#587c48] px-4 py-3 font-semibold text-white disabled:opacity-60">{busy ? "Creating account…" : "Create account"}</button></form><p className="mt-6 text-center text-sm text-[#73796f]">Already registered? <Link className="font-semibold text-[#587c48]" href="/login">Sign in</Link></p>
  </section></main>;
}
