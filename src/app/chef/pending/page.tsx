"use client";

import { useAuth } from "../../components/auth-context";

export default function ChefPendingPage() {
  const { user, logout } = useAuth();
  return <main className="flex min-h-screen items-center justify-center bg-[#f5f6f1] px-5 py-10 text-[#292e27]"><section className="w-full max-w-lg rounded-2xl bg-white p-8 text-center shadow-sm"><span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#f8f0df] text-2xl text-[#91713a]">…</span><h1 className="mt-5 text-2xl font-bold">Chef application pending</h1><p className="mt-3 text-sm leading-6 text-[#73796f]">{user?.name}, your account has been created. The Chef panel will be available after an administrator approves your account.</p><button onClick={() => void logout()} className="mt-7 rounded-lg border border-[#dfe3dc] px-4 py-2 text-sm font-semibold">Sign out</button></section></main>;
}
