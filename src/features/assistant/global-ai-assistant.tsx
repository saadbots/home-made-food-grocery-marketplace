"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/shared/auth/auth-context";

type Message = { role: "user" | "assistant"; text: string; provider?: string };

export function GlobalAiAssistant() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [aiEnabled, setAiEnabled] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [disclosure, setDisclosure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [micStatus, setMicStatus] = useState<"stopped" | "listening" | "processing" | "speaking" | "unsupported">("stopped");
  const [interim] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const sendingRef = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const onStart = () => setMicStatus("listening");
    const onStop = () => setMicStatus("stopped");
    const onVoiceState = (event: Event) => {
      const state = (event as CustomEvent<{ state?: string }>).detail?.state;
      if (state === "stopped" || state === "listening" || state === "processing" || state === "speaking" || state === "unsupported") setMicStatus(state);
    };
    const onConversation = (event: Event) => {
      const entry = (event as CustomEvent<Message>).detail;
      if (entry && (entry.role === "user" || entry.role === "assistant") && typeof entry.text === "string") {
        setMessages((current) => [...current, entry]);
      }
    };
    const onSpeech = (event: Event) => setSpeaking(Boolean((event as CustomEvent<{ speaking: boolean }>).detail?.speaking));
    const onCommandFinished = () => { sendingRef.current = false; setBusy(false); };
    window.addEventListener("marketplace-global-voice-started", onStart);
    window.addEventListener("marketplace-global-voice-stopped", onStop);
    window.addEventListener("marketplace-global-voice-state", onVoiceState);
    window.addEventListener("marketplace-ai-conversation", onConversation);
    window.addEventListener("marketplace-assistant-speech-state", onSpeech);
    window.addEventListener("marketplace-ai-command-finished", onCommandFinished);
    return () => {
      window.removeEventListener("marketplace-global-voice-started", onStart);
      window.removeEventListener("marketplace-global-voice-stopped", onStop);
      window.removeEventListener("marketplace-global-voice-state", onVoiceState);
      window.removeEventListener("marketplace-ai-conversation", onConversation);
      window.removeEventListener("marketplace-assistant-speech-state", onSpeech);
      window.removeEventListener("marketplace-ai-command-finished", onCommandFinished);
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    const timer = window.setTimeout(() => {
      const saved = window.localStorage.getItem(`marketplace-ai-enabled:${user.id}`);
      if (saved !== null) setAiEnabled(saved === "true");
      setDisclosure(!window.localStorage.getItem(`marketplace-ai-disclosure:${user.id}`));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [user]);

  function startListening() {
    setError("");
    window.dispatchEvent(new CustomEvent("marketplace-unified-voice-toggle", { detail: { enabled: aiEnabled } }));
  }

  function stopListening() {
    window.dispatchEvent(new CustomEvent("marketplace-unified-voice-toggle", { detail: { enabled: aiEnabled } }));
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = message.trim();
    if (!question || sendingRef.current) return;
    if (!user) return;
    if (micStatus === "listening") stopListening();
    sendingRef.current = true;
    setBusy(true); setError(""); setMessage("");
    if (disclosure) {
      window.localStorage.setItem(`marketplace-ai-disclosure:${user.id}`, "seen");
      setDisclosure(false);
    }
    const history = messages.slice(-8).map((entry) => ({ role: entry.role, text: entry.text }));
    window.dispatchEvent(new CustomEvent("marketplace-unified-command", {
      detail: { text: question, enabled: aiEnabled, conversation_history: history },
    }));
  }

  if (!user) return null;

  function toggleAi(enabled: boolean) {
    setAiEnabled(enabled);
    if (user) window.localStorage.setItem(`marketplace-ai-enabled:${user.id}`, String(enabled));
  }

  return <div className="fixed bottom-4 right-4 z-50 sm:bottom-6 sm:right-6">
    {open && <section aria-label="AI marketplace assistant" className="mb-3 flex h-[min(72vh,620px)] w-[min(94vw,390px)] flex-col overflow-hidden rounded-2xl border border-[#dfe6da] bg-white shadow-2xl">
      <header className="flex items-center justify-between bg-[#294332] px-4 py-3 text-white"><div><h2 className="font-bold">Marketplace assistant</h2><p className="text-xs text-[#dce8d8]">{busy ? "Thinking…" : aiEnabled ? "AI help · voice and chat" : "Local help · voice and chat"}</p></div><div className="flex items-center gap-2"><button type="button" onClick={() => setSettingsOpen((value) => !value)} aria-expanded={settingsOpen} aria-label="Assistant settings" className="rounded-full px-2 py-1 text-sm hover:bg-white/10">⚙</button><button type="button" onClick={() => setOpen(false)} aria-label="Close assistant" className="rounded-full px-2 py-1 text-xl hover:bg-white/10">×</button></div></header>
      {settingsOpen && <div className="border-b border-[#e8ece4] bg-white px-4 py-3"><label className="flex items-start gap-2 text-xs leading-5 text-[#626e60]"><input type="checkbox" checked={aiEnabled} onChange={(event) => toggleAi(event.target.checked)} className="mt-1 accent-[#587c48]"/><span>Allow ordinary assistant messages to be processed by Google Gemini. Turn off for local-only help.</span></label></div>}
      <div aria-live="polite" className="flex-1 space-y-3 overflow-y-auto bg-[#f8f9f6] p-3">
        {!messages.length && <div className="rounded-xl bg-white p-3 text-sm leading-6 text-[#52604f]">{disclosure && <p className="mb-2 rounded-lg bg-[#f4f6ef] p-2 text-xs">Ordinary assistant messages may be processed by Google Gemini. You can disable this in assistant settings. Medical and private health information remains protected.</p>}Ask about food, groceries, marketplace actions, or using your Customer and Chef panel. Don’t enter passwords, uploaded report contents, or private contact details.</div>}
        {messages.map((entry, index) => <div key={`${index}-${entry.role}`} className={`max-w-[92%] rounded-xl px-3 py-2.5 text-sm leading-6 ${entry.role === "user" ? "ml-auto bg-[#e7f0e2] text-[#263c2b]" : "bg-white text-[#343d34] shadow-sm"}`}><p className="whitespace-pre-wrap">{entry.text}</p>{entry.provider && <p className="mt-1 text-[10px] uppercase tracking-wide text-[#859080]">{entry.provider.replaceAll("_", " ")}</p>}</div>)}
        {busy && <p className="rounded-xl bg-white p-3 text-sm text-[#758072]">Preparing a response…</p>}
      </div>
      <form onSubmit={send} className="border-t border-[#e8ece4] bg-white p-3">
        {error && <p role="status" className="mb-2 text-xs text-[#7c5834]">{error}</p>}
        <div className="mb-2 flex flex-wrap items-center gap-2"><button type="button" disabled={micStatus === "unsupported"} onClick={micStatus === "stopped" || micStatus === "unsupported" ? startListening : stopListening} aria-pressed={micStatus !== "stopped" && micStatus !== "unsupported"} className="rounded-full border border-[#dfe5da] px-3 py-1.5 text-xs font-semibold text-[#416039] disabled:opacity-50">{micStatus === "stopped" ? "🎙 Speak" : micStatus === "unsupported" ? "Voice unavailable" : "Stop voice"}</button><button type="button" onClick={() => { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); setSpeaking(false); }} className="rounded-full border border-[#dfe5da] px-3 py-1.5 text-xs font-semibold">Stop speech{speaking ? " · speaking" : ""}</button><span role="status" className="text-[11px] text-[#758072]">{micStatus === "listening" ? "Listening…" : micStatus === "processing" ? "Processing your request…" : micStatus === "speaking" ? "Assistant speaking…" : interim ? `Hearing: ${interim}` : "Type or speak in English."}</span></div>
        <div className="flex gap-2"><textarea ref={textareaRef} value={message} onChange={(event) => setMessage(event.target.value)} maxLength={2000} rows={2} placeholder="Ask a marketplace question…" className="min-h-12 min-w-0 flex-1 resize-none rounded-xl border border-[#e0e5dc] bg-white px-3 py-2 text-sm text-[#26342a] caret-[#26342a] outline-none placeholder:text-[#8a9387] focus:border-[#8ba27e]"/><button type="submit" disabled={busy || message.trim().length < 2} className="self-end rounded-xl bg-[#587c48] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">Send</button></div>
      </form>
    </section>}
    <button type="button" aria-label={open ? "Close AI assistant" : "Open AI assistant"} aria-expanded={open} onClick={() => setOpen((value) => !value)} className="ml-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#587c48] text-2xl text-white shadow-lg ring-4 ring-white">✦</button>
  </div>;
}
