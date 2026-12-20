"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { API_ROOT, useAuth } from "@/shared/auth/auth-context";

const ADMIN_URL = new URL("/admin/", API_ROOT).toString();

export default function LoginPage() {
  const { login, demoLogin } = useAuth();
  const [demoAvailable, setDemoAvailable] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { void fetch(`${API_ROOT}/auth/demo/availability/`).then((response) => setDemoAvailable(response.ok)).catch(() => setDemoAvailable(false)); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      await login(String(form.get("email")), String(form.get("password")));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to sign in."); }
    finally { setBusy(false); }
  }

  async function runDemo(role: "customer" | "chef") {
    setError(""); setBusy(true);
    try { await demoLogin(role); } catch (cause) { setError(cause instanceof Error ? cause.message : "Demo login is unavailable."); }
    finally { setBusy(false); }
  }

  return <main className="flex min-h-screen items-center justify-center bg-[#f5f6f1] px-4 py-10 text-[#292e27]"><section className="w-full max-w-md rounded-2xl bg-white p-8 shadow-sm"><Link href="/" className="text-sm font-semibold text-[#587c48]">Home Made Food</Link><h1 className="mt-6 text-3xl font-bold">Welcome back</h1><p className="mt-2 text-sm text-[#73796f]">Sign in to your Customer or Chef account.</p>
    <form onSubmit={submit} className="mt-7 space-y-4"><label className="block text-sm font-medium">Email<input name="email" type="email" autoComplete="email" required className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-3" /></label><label className="block text-sm font-medium">Password<input name="password" type="password" autoComplete="current-password" required className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-3" /></label>{error && <p role="alert" className="text-sm text-red-700">{error}</p>}<button disabled={busy} className="w-full rounded-lg bg-[#587c48] px-4 py-3 font-semibold text-white disabled:opacity-60">{busy ? "Please wait…" : "Sign in"}</button></form>
    {demoAvailable && <div className="mt-6 border-t border-[#ebede8] pt-5"><p className="text-xs font-semibold uppercase tracking-wide text-[#777d73]">University demo access</p><div className="mt-3 grid grid-cols-2 gap-3"><button disabled={busy} onClick={() => void runDemo("customer")} className="rounded-lg border border-[#dfe3dc] px-3 py-3 text-sm font-semibold">Demo Customer</button><button disabled={busy} onClick={() => void runDemo("chef")} className="rounded-lg border border-[#dfe3dc] px-3 py-3 text-sm font-semibold">Demo Chef</button></div></div>}
    <p className="mt-6 text-center text-sm text-[#73796f]">New here? <Link className="font-semibold text-[#587c48]" href="/register">Create an account</Link></p>
    <div className="mt-4 text-center"><a href={ADMIN_URL} className="inline-flex items-center gap-1.5 text-xs font-medium text-[#587c48] hover:text-[#416039] hover:underline"><svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 3 19 6v5c0 4.5-2.8 7.6-7 10-4.2-2.4-7-5.5-7-10V6l7-3Z"/><path d="m9 12 2 2 4-4"/></svg>Open Administrator Panel</a></div>
  </section></main>;
}
