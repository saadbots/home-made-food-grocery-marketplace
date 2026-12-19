"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/shared/auth/auth-context";
import { parseVoiceCommand } from "./voice-commands";
import { resolveVoiceIntent, resolveVoiceTarget, type VoiceRole } from "./voice-control";
import { grantVoiceConfirmation } from "./voice-confirmation";
import { API_ROOT } from "@/shared/auth/auth-context";
import { apiFetch } from "@/shared/api/api-client";
import { resolveStructuredVoiceIntent } from "./voice-control";
import { canAcceptRecognition, canRestartRecognition, isDuplicateTranscript } from "./voice-session";

type SpeechResult = ArrayLike<{ transcript: string }> & { isFinal: boolean };
type Recognition = { lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number; onresult: ((event: Event) => void) | null; onerror: ((event: Event) => void) | null; onend: (() => void) | null; start(): void; stop(): void };
type RecognitionConstructor = new () => Recognition;
type SpeechWindow = Window & { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor };
type Pending = { element: HTMLElement; description: string };
type PendingView = { description: string; pathname: string };
type VoiceNode = HTMLElement & { disabled?: boolean };

function isVisible(node: VoiceNode): boolean {
  return node.isConnected && !node.disabled && node.getAttribute("aria-hidden") !== "true" && node.getClientRects().length > 0;
}

function getCurrentVoiceForm(): HTMLFormElement | null {
  const marker = Array.from(document.querySelectorAll<HTMLElement>('[data-testid="voice-form-controls"]')).find((node) => isVisible(node as VoiceNode));
  return marker?.closest("form") ?? null;
}

const SPEECH_COOLDOWN_MS = 650;

function announceVoiceState(state: "stopped" | "listening" | "processing" | "speaking" | "unsupported") {
  window.dispatchEvent(new CustomEvent("marketplace-global-voice-state", { detail: { state } }));
}

function safePageContext(pathname: string): string {
  if (pathname === "/customer") return "customer_home";
  if (pathname.startsWith("/customer/food/")) return "food_detail";
  if (pathname.startsWith("/customer/explore")) return pathname.includes("/food/") ? "food_detail" : "food_marketplace";
  if (pathname.startsWith("/customer/grocery/")) return pathname.split("/").length > 3 ? "grocery_detail" : "grocery_marketplace";
  if (pathname.startsWith("/customer/cart")) return "cart";
  if (pathname.startsWith("/customer/checkout")) return "checkout";
  if (pathname.startsWith("/customer/orders")) return "customer_orders";
  if (pathname.startsWith("/customer/profile")) return "customer_profile";
  if (pathname.includes("custom-requests")) return "custom_requests";
  if (pathname === "/") return "chef_dashboard";
  if (pathname.startsWith("/chef/checkout-orders") || pathname.startsWith("/orders")) return "chef_orders";
  if (pathname.startsWith("/food-menus")) return "chef_food_listings";
  if (pathname.startsWith("/grocery-management")) return "chef_grocery_listings";
  if (pathname.startsWith("/inventory")) return "inventory";
  return "other";
}

const backendAction: Record<string, string> = {
  "add-to-cart": "add_to_cart", "increase-quantity": "change_quantity", "decrease-quantity": "change_quantity",
  "remove-item": "remove_item", "accept-order": "accept_order", "reject-order": "reject_order",
  "edit-listing": "edit_listing", "publish-listing": "publish_listing", "pause-listing": "pause_listing",
  "delete-listing": "delete_listing", "save-form": "save_form", "upload-report": "fill_form", "place-order": "save_form",
};

export function GlobalVoiceControl() {
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [, setActive] = useState(false);
  const [, setPaused] = useState(false);
  const [, setSpeaking] = useState(false);
  const aiConsentRef = useRef(true);
  const [, setStatus] = useState<"stopped" | "listening" | "processing" | "success" | "error" | "unsupported">("stopped");
  const [, setFeedback] = useState("Voice control is stopped.");
  const [, setInterim] = useState("");
  const [, setPending] = useState<PendingView | null>(null);
  const recognitionRef = useRef<Recognition | null>(null);
  const activeRef = useRef(false);
  const pausedRef = useRef(false);
  const retryTimerRef = useRef<number | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  const pendingSearchRef = useRef<string | null>(null);
  const pendingRef = useRef<Pending | null>(null);
  const restartCountRef = useRef(0);
  const speakingRef = useRef(false);
  const commandInFlightRef = useRef(false);
  const lastTranscriptRef = useRef({ text: "", at: 0 });
  const previousActionRef = useRef("unknown");
  const chatHistoryRef = useRef<Array<{ role: string; text: string }>>([]);
  const sessionVersionRef = useRef(0);
  const speechVersionRef = useRef(0);
  const transcriptHandlerRef = useRef<((transcript: string) => void) | null>(null);
  const restartRecognitionRef = useRef<() => void>(() => undefined);
  const activateRef = useRef<() => void>(() => undefined);

  const speakSafely = useCallback((text: string, onDone?: () => void) => {
    const speechVersion = ++speechVersionRef.current;
    if (retryTimerRef.current !== null) window.clearTimeout(retryTimerRef.current);
    retryTimerRef.current = null;
    const current = recognitionRef.current;
    recognitionRef.current = null;
    if (current) { current.onresult = null; current.onend = null; try { current.stop(); } catch { /* already stopped */ } }
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      speakingRef.current = false;
      commandInFlightRef.current = false;
      onDone?.();
      if (!pausedRef.current && canRestartRecognition({ active: activeRef.current, speaking: speakingRef.current, processing: commandInFlightRef.current })) window.setTimeout(() => restartRecognitionRef.current(), SPEECH_COOLDOWN_MS);
      return;
    }
    speakingRef.current = true;
    setSpeaking(true);
    announceVoiceState("speaking");
    window.dispatchEvent(new CustomEvent("marketplace-assistant-speech-state", { detail: { speaking: true } }));
    if (activeRef.current && !pausedRef.current) setStatus("processing");
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    let completed = false;
    const finish = () => {
      if (completed) return;
      completed = true;
      window.setTimeout(() => {
        if (speechVersion !== speechVersionRef.current) return;
        speakingRef.current = false;
        announceVoiceState(activeRef.current ? "processing" : "stopped");
        setSpeaking(false);
        window.dispatchEvent(new CustomEvent("marketplace-assistant-speech-state", { detail: { speaking: false } }));
        commandInFlightRef.current = false;
        onDone?.();
        if (!pausedRef.current && canRestartRecognition({ active: activeRef.current, speaking: speakingRef.current, processing: commandInFlightRef.current })) restartRecognitionRef.current();
      }, SPEECH_COOLDOWN_MS);
    };
    utterance.onend = finish;
    utterance.onerror = finish;
    try { window.speechSynthesis.speak(utterance); } catch { finish(); }
  }, []);

  const stop = useCallback((message = "Voice control stopped.") => {
    sessionVersionRef.current += 1;
    activeRef.current = false;
    setActive(false);
    if (retryTimerRef.current !== null) window.clearTimeout(retryTimerRef.current);
    retryTimerRef.current = null;
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    pendingRef.current = null;
    setPending(null);
    setInterim(""); setStatus("stopped"); setFeedback(message);
    announceVoiceState("stopped");
    window.dispatchEvent(new Event("marketplace-global-voice-stopped"));
    speakSafely(message);
  }, [speakSafely]);

  const applySearch = useCallback((query: string): boolean => {
    const fields = Array.from(document.querySelectorAll<VoiceNode>("[data-voice-search]")).filter(isVisible);
    if (fields.length !== 1) return false;
    const field = fields[0] as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(field, query);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }, []);

  const startRecognition = useCallback(() => {
    if (!activeRef.current || pausedRef.current || !user) return;
    const speechWindow = window as SpeechWindow;
    const RecognitionCtor = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!RecognitionCtor) {
      activeRef.current = false; setActive(false); setStatus("unsupported");
      announceVoiceState("unsupported");
      setFeedback("English speech recognition is not supported in this browser. You can keep using the site normally.");
      return;
    }
    if (recognitionRef.current) return;
    try {
      const recognition = new RecognitionCtor();
      recognition.lang = "en-US"; recognition.continuous = false; recognition.interimResults = true; recognition.maxAlternatives = 1;
      recognition.onresult = (event) => {
        if (!canAcceptRecognition({ active: activeRef.current, speaking: speakingRef.current, processing: commandInFlightRef.current })) return;
        const resultEvent = event as Event & { results: ArrayLike<SpeechResult>; resultIndex: number };
        let finalTranscript = ""; let interimTranscript = "";
        for (let index = resultEvent.resultIndex; index < resultEvent.results.length; index += 1) {
          const result = resultEvent.results[index];
          if (result.isFinal) finalTranscript += result[0]?.transcript ?? "";
          else interimTranscript += result[0]?.transcript ?? "";
        }
        setInterim(interimTranscript.trim());
        if (finalTranscript.trim()) {
          const now = Date.now();
          if (isDuplicateTranscript(lastTranscriptRef.current, finalTranscript, now)) return;
          lastTranscriptRef.current = { text: finalTranscript.trim().toLowerCase().replace(/\s+/g, " "), at: now };
          commandInFlightRef.current = true;
          announceVoiceState("processing");
          setStatus("processing"); setInterim("");
          transcriptHandlerRef.current?.(finalTranscript.trim());
        }
      };
      recognition.onerror = (event) => {
        const error = (event as Event & { error?: string }).error ?? "unknown";
        recognitionRef.current = null;
        if (["not-allowed", "service-not-allowed", "audio-capture"].includes(error)) {
          activeRef.current = false; setActive(false); setStatus("error");
          announceVoiceState("stopped");
          window.dispatchEvent(new Event("marketplace-global-voice-stopped"));
          const message = error === "audio-capture" ? "No microphone was found. Voice control stopped." : "Microphone permission was denied. Voice control stopped.";
          setFeedback(message); speakSafely(message);
        } else {
          setStatus("error"); setFeedback(`Voice recognition error: ${error.replaceAll("-", " ")}. Retrying.`);
        }
      };
      recognition.onend = () => {
        if (recognitionRef.current === recognition) recognitionRef.current = null;
        if (pausedRef.current || !canRestartRecognition({ active: activeRef.current, speaking: speakingRef.current, processing: commandInFlightRef.current })) return;
        const delay = Math.min(350 + restartCountRef.current * 150, 1500);
        restartCountRef.current += 1;
        retryTimerRef.current = window.setTimeout(() => {
          retryTimerRef.current = null;
          if ("speechSynthesis" in window && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) {
            retryTimerRef.current = window.setTimeout(() => { retryTimerRef.current = null; restartRecognitionRef.current(); }, 400);
            return;
          }
          restartRecognitionRef.current();
        }, delay);
      };
      recognitionRef.current = recognition;
      setStatus("listening");
      announceVoiceState("listening");
      recognition.start();
    } catch {
      recognitionRef.current = null;
      activeRef.current = false; setActive(false); setStatus("error"); setFeedback("The microphone could not start. Check browser permissions.");
      announceVoiceState("stopped");
      window.dispatchEvent(new Event("marketplace-global-voice-stopped"));
    }
  }, [speakSafely, user]);

  const handleTranscript = useCallback(async (transcript: string) => {
    if (!user) return;
    const sessionVersion = sessionVersionRef.current;
    const role: VoiceRole = user.role;
    const localIntent = resolveVoiceIntent(transcript, role, parseVoiceCommand(transcript));
    let intent = localIntent;
    let modelClarification: string | null = null;
    const voiceForm = getCurrentVoiceForm();
    const formInquiry = Boolean(voiceForm) && /\b(?:my grocery|this form|the form|fill out (?:this|the) form|can (?:you|u) (?:see|fill|complete)|could you (?:see|fill|complete))\b/i.test(transcript);
    const conversationalDictation = localIntent.kind === "form" && localIntent.command.kind === "dictate" && Boolean(voiceForm) && !formInquiry;
    if (aiConsentRef.current && (localIntent.kind === "unknown" || conversationalDictation)) {
      const available = new Set<string>(["navigate", "back", "confirm", "cancel"]);
      if (Array.from(document.querySelectorAll<VoiceNode>("[data-voice-search]")).some(isVisible)) available.add("search");
      if (Array.from(document.querySelectorAll<VoiceNode>('[data-voice-kind="listing"]')).some(isVisible)) available.add("open_listing");
      if (Array.from(document.querySelectorAll<VoiceNode>("[data-voice-open-order]")).some(isVisible)) available.add("open_order");
      if (voiceForm) { available.add("fill_form"); available.add("save_form"); }
      for (const node of Array.from(document.querySelectorAll<HTMLElement>("[data-voice-action]")).filter((candidate) => isVisible(candidate as VoiceNode))) {
        const mapped = backendAction[node.dataset.voiceAction ?? ""];
        if (mapped) available.add(mapped);
      }
      try {
        const response = await apiFetch(`${API_ROOT}/assistant/chat/`, {
          method: "POST",
          body: JSON.stringify({
            message: transcript,
            mode: "voice_intent",
            external_ai_consent: true,
            page_context: safePageContext(pathname),
            available_actions: Array.from(available),
            previous_action: previousActionRef.current,
            conversation_history: chatHistoryRef.current.slice(-8),
          }),
        });
        const result = await response.json().catch(() => null) as { provider?: string; intent?: unknown; notice?: string } | null;
        if (response.ok && result?.provider === "gemini" && result.intent && typeof result.intent === "object") {
          const raw = result.intent as Record<string, unknown>;
          modelClarification = typeof raw.clarification === "string" ? raw.clarification.slice(0, 240) : null;
          intent = resolveStructuredVoiceIntent(raw, role, Array.from(available));
        } else if (result?.notice && !conversationalDictation) {
          modelClarification = result.notice.slice(0, 240);
        }
      } catch {
        // Local deterministic commands remain available if the AI endpoint cannot be reached.
      }
    }
    if (!activeRef.current || sessionVersion !== sessionVersionRef.current) return;
    if (intent.kind !== "unknown") {
      previousActionRef.current = intent.kind === "navigate" ? "navigate"
        : intent.kind === "search" ? "search"
        : intent.kind === "first-listing" ? "open_listing"
        : intent.kind === "first-order" ? "open_order"
        : intent.kind === "form" ? "fill_form"
        : intent.kind === "action" ? (backendAction[intent.action] ?? "unknown")
        : intent.kind === "back" ? "back" : previousActionRef.current;
    }
    const respond = (message: string, result: "success" | "error" = "success") => {
      setStatus(result); setFeedback(message); window.dispatchEvent(new CustomEvent("marketplace-ai-conversation", { detail: { role: "assistant", text: message } })); speakSafely(message);
    };
    window.dispatchEvent(new CustomEvent("marketplace-ai-conversation", { detail: { role: "user", text: transcript } }));

    if (modelClarification && intent.kind !== "unknown") { respond(modelClarification, "error"); return; }
    if (intent.kind === "unknown" && modelClarification) { respond(modelClarification, "error"); return; }
    if (intent.kind === "unknown") {
      try {
        const response = await apiFetch(`${API_ROOT}/assistant/chat/`, {
          method: "POST", body: JSON.stringify({ message: transcript, external_ai_consent: aiConsentRef.current, conversation_history: chatHistoryRef.current.slice(-8) }),
        });
        const result = await response.json().catch(() => null) as { response_text?: string; notice?: string } | null;
        if (response.ok && result?.response_text) { respond(result.response_text); return; }
        if (result?.notice) { respond(result.notice, "error"); return; }
      } catch { /* short local fallback below */ }
      respond("I could not reach the assistant. Try a simple page name or action.", "error"); return;
    }

    if (intent.kind === "stop") { stop(); return; }
    if (intent.kind === "stop-speech") { window.speechSynthesis?.cancel(); speakingRef.current = false; respond("Speech stopped."); return; }
    if (intent.kind === "cancel") {
      if (pendingRef.current) { pendingRef.current = null; setPending(null); respond("Pending action cancelled. Nothing was changed."); return; }
      if (getCurrentVoiceForm()) {
        window.dispatchEvent(new CustomEvent("marketplace-voice-transcript", { detail: { transcript } }));
        return;
      }
      respond("There is no pending action to cancel."); return;
    }
    if (intent.kind === "confirm") {
      const pendingAction = pendingRef.current;
      if (!pendingAction) {
        if (getCurrentVoiceForm()) { window.dispatchEvent(new CustomEvent("marketplace-voice-transcript", { detail: { transcript: "confirm submit" } })); return; }
        respond("There is no pending action to confirm.", "error"); return;
      }
      pendingRef.current = null; setPending(null);
      if (!isVisible(pendingAction.element as VoiceNode)) { respond("That action is no longer available on this page.", "error"); return; }
      const form = pendingAction.element instanceof HTMLFormElement ? pendingAction.element : pendingAction.element.closest("form");
      if (form && !form.checkValidity()) {
        const invalid = form.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(":invalid");
        invalid?.focus();
        form.reportValidity();
        const label = invalid ? Array.from(invalid.labels ?? []).map((item) => item.textContent?.trim()).find(Boolean) ?? invalid.getAttribute("aria-label") ?? invalid.getAttribute("name") ?? "A required field" : "A required field";
        const detail = invalid?.validationMessage;
        respond(`I couldn't submit yet. ${label}${detail ? `: ${detail}` : " needs attention"}. Nothing was submitted.`, "error");
        return;
      }
      grantVoiceConfirmation(pendingAction.element);
      respond(`${pendingAction.description}. Confirming now.`);
      pendingAction.element.click(); return;
    }
    if (intent.kind === "navigate") { setStatus("success"); setFeedback(`Opening ${intent.route}.`); speakSafely(`Opening ${intent.route === "/" ? "Chef dashboard" : intent.route.split("/").filter(Boolean).at(-1)?.replaceAll("-", " ")}.`); router.push(intent.route); return; }
    if (intent.kind === "restricted") { respond("That page is not available for your account role.", "error"); return; }
    if (intent.kind === "back") { respond("Going back."); router.back(); return; }

    if (intent.kind === "form") {
      if (!getCurrentVoiceForm()) { respond("There is no supported form on this page.", "error"); return; }
      const command = intent.command;
      const formTranscript = command.kind === "set" ? `fill ${command.target} with ${command.value}`
        : command.kind === "clear" && command.target ? `clear ${command.target}`
        : command.kind === "dictate" ? transcript : command.kind.replaceAll("-", " ");
      window.dispatchEvent(new CustomEvent("marketplace-voice-transcript", { detail: { transcript: formTranscript } }));
      announceVoiceState("processing"); setStatus("success"); setFeedback(`Filling the current form: ${formTranscript}`); return;
    }
    if (intent.kind === "search") {
      if (!applySearch(intent.query)) {
        if (user.role === "customer") {
          pendingSearchRef.current = intent.query;
          router.push("/customer/explore");
          respond(`Opening Explore Food to search for ${intent.query}.`);
          return;
        }
        respond("There is no search box on this page.", "error"); return;
      }
      respond(`Searching for ${intent.query}. Open the matching result to review it and add it to your cart. Checkout is where you place the order.`); return;
    }
    if (intent.kind === "add-product") {
      const detailPage = pathname.startsWith("/customer/food/") || (pathname.startsWith("/customer/grocery/") && pathname.split("/").length > 3);
      const title = Array.from(document.querySelectorAll<HTMLElement>("h1")).find((node) => isVisible(node as VoiceNode))?.innerText.trim() ?? "";
      const addButtons = Array.from(document.querySelectorAll<VoiceNode>('[data-voice-action="add-to-cart"]')).filter(isVisible);
      if (detailPage && title.toLowerCase().includes(intent.query.toLowerCase()) && addButtons.length === 1) {
        addButtons[0].click();
        respond(`Adding ${title} to your cart. Review it in your cart and place the order at checkout.`);
        return;
      }
      if (applySearch(intent.query)) {
        respond(`Searching for ${intent.query}. Open the matching result, then say “add to cart” to add it. Checkout is where you place the order.`);
        return;
      }
      pendingSearchRef.current = intent.query;
      router.push("/customer/explore");
      respond(`Opening Explore Food to find ${intent.query}. Open the matching result, then say “add to cart”.`);
      return;
    }
    if (intent.kind === "first-listing" || intent.kind === "first-order") {
      const selector = intent.kind === "first-listing" ? '[data-voice-kind="listing"][data-voice-open], [data-voice-kind="listing"] a[data-voice-open]' : '[data-voice-open-order]';
      const candidates = Array.from(document.querySelectorAll<VoiceNode>(selector)).filter(isVisible);
      if (!candidates.length) { respond(intent.kind === "first-listing" ? "There is no visible listing to open." : "There is no visible order to open.", "error"); return; }
      candidates[0].click(); respond(intent.kind === "first-listing" ? "Opening the first visible listing." : "Opening the latest visible order."); return;
    }
    if (intent.kind === "select-first" || intent.kind === "select") {
      const candidates = Array.from(document.querySelectorAll<HTMLElement>(`[data-voice-kind="${intent.target}"]`)).filter((node) => isVisible(node as VoiceNode));
      const named = intent.kind === "select" ? intent.value : undefined;
      const result = intent.kind === "select-first"
        ? { target: candidates[0] ? { id: candidates[0].dataset.voiceContextId ?? "" } : null, ambiguous: false }
        : resolveVoiceTarget(candidates.map((node) => ({ id: node.dataset.voiceContextId ?? "", label: node.dataset.voiceLabel ?? node.innerText })), null, named);
      const target = candidates.find((node) => node.dataset.voiceContextId === result.target?.id) ?? null;
      if (!target) { respond(result.ambiguous ? `That matches several ${intent.target}s. Say the full visible order number or listing name.` : `I could not identify a visible ${intent.target}.`, "error"); return; }
      selectedIdRef.current = target.dataset.voiceContextId ?? null;
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      respond(`Selected ${target.dataset.voiceLabel || intent.target}.`); return;
    }
    if (intent.kind === "action") {
      const candidates = Array.from(document.querySelectorAll<VoiceNode>(`[data-voice-action="${intent.action}"]`)).filter(isVisible);
      let candidate: VoiceNode | undefined;
      if (selectedIdRef.current) candidate = candidates.find((node) => node.dataset.voiceContextId === selectedIdRef.current);
      if (!candidate && intent.action === "add-to-cart" && candidates.length === 1) candidate = candidates[0];
      if (!candidate) {
        const labels = intent.action === "increase-quantity" || intent.action === "decrease-quantity" || intent.action === "remove-item"
          ? Array.from(document.querySelectorAll<HTMLElement>("[data-voice-kind='item']")).filter((node) => isVisible(node as VoiceNode))
          : [];
        const selected = resolveVoiceTarget(labels.map((node) => ({ id: node.dataset.voiceContextId ?? "", label: node.dataset.voiceLabel ?? node.innerText })), selectedIdRef.current);
        if (selected.target) candidate = candidates.find((node) => node.dataset.voiceContextId === selected.target?.id);
      }
      if (!candidate && candidates.length === 1) candidate = candidates[0];
      if (!candidate) { respond(candidates.length > 1 ? `There are multiple ${intent.label.toLowerCase()} actions. Select the relevant item or order first.` : `I cannot find an available ${intent.label.toLowerCase()} action on this page.`, "error"); return; }
      if (intent.quantity !== undefined) {
        const quantityField = document.querySelector<HTMLInputElement>("[data-voice-quantity]");
        if (!quantityField) { respond("This listing does not accept a spoken quantity. Nothing was added.", "error"); return; }
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
        setter?.call(quantityField, String(intent.quantity)); quantityField.dispatchEvent(new Event("input", { bubbles: true })); quantityField.dispatchEvent(new Event("change", { bubbles: true }));
        window.setTimeout(() => { if (isVisible(candidate as VoiceNode)) candidate?.click(); }, 0);
        respond(`Adding ${intent.quantity} to the cart.`); return;
      }
      if (intent.confirm) {
        pendingRef.current = { element: candidate, description: intent.label };
        setPending({ description: intent.label, pathname }); respond(`${intent.label} is ready. Say confirm to continue, or cancel to stop.`); return;
      }
      candidate.click(); respond(`${intent.label}.`); return;
    }
    respond("I did not understand that command. Try a page name, search, or an action available on this page.", "error");
  }, [applySearch, pathname, router, speakSafely, stop, user]);


  useEffect(() => { transcriptHandlerRef.current = (transcript) => {
    void handleTranscript(transcript).catch(() => {
      setStatus("error"); setFeedback("I could not complete that command. Nothing was confirmed."); speakSafely("I could not complete that command.");
    }).finally(() => {
      commandInFlightRef.current = false;
      if (activeRef.current && !speakingRef.current && !recognitionRef.current) restartRecognitionRef.current();
    });
  }; }, [handleTranscript, speakSafely]);
  useEffect(() => { restartRecognitionRef.current = () => startRecognition(); }, [startRecognition]);
  useEffect(() => {
    sessionVersionRef.current += 1;
    selectedIdRef.current = null;
    pendingRef.current = null;
    const timer = window.setTimeout(() => setPending(null), 0);
    return () => window.clearTimeout(timer);
  }, [pathname]);
  useEffect(() => {
    if (pathname !== "/customer/explore" || !pendingSearchRef.current) return;
    const query = pendingSearchRef.current;
    pendingSearchRef.current = null;
    const frame = window.requestAnimationFrame(() => { applySearch(query); });
    return () => window.cancelAnimationFrame(frame);
  }, [applySearch, pathname]);
  useEffect(() => {
    if (activeRef.current) startRecognition();
  }, [startRecognition]);
  useEffect(() => {
    if (!user && activeRef.current) stop("Voice control stopped after sign-out.");
  }, [stop, user]);
  useEffect(() => () => {
    activeRef.current = false;
    pausedRef.current = false;
    setPaused(false);
    if (retryTimerRef.current !== null) window.clearTimeout(retryTimerRef.current);
    recognitionRef.current?.stop();
  }, []);

  const activate = useCallback(() => {
    const speechWindow = window as SpeechWindow;
    if (!(speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition)) { setStatus("unsupported"); setFeedback("This browser does not support English voice recognition. Typing and clicking still work."); return; }
    sessionVersionRef.current += 1; pausedRef.current = false; setPaused(false); activeRef.current = true; restartCountRef.current = 0; setActive(true); setStatus("processing"); setFeedback("Voice control activated. Say a command or ‘stop voice control’."); window.dispatchEvent(new Event("marketplace-global-voice-started")); speakSafely("Voice control activated. Say a command or stop voice control.", startRecognition);
  }, [speakSafely, startRecognition]);

  useEffect(() => {
    const toggle = (event: Event) => {
      const detail = (event as CustomEvent<{ enabled?: boolean }>).detail;
      if (typeof detail?.enabled === "boolean") aiConsentRef.current = detail.enabled;
      if (activeRef.current) stop("Voice control stopped.");
      else activateRef.current();
    };
    const typedCommand = (event: Event) => {
      const text = (event as CustomEvent<{ text?: string; enabled?: boolean }>).detail?.text;
      const history = (event as CustomEvent<{ conversation_history?: Array<{ role: string; text: string }> }>).detail?.conversation_history;
      const enabled = (event as CustomEvent<{ enabled?: boolean }>).detail?.enabled;
      if (Array.isArray(history)) chatHistoryRef.current = history.slice(-8);
      if (typeof enabled === "boolean") aiConsentRef.current = enabled;
      if (!text?.trim() || !user) return;
      const wasActive = activeRef.current;
      if (!wasActive) { sessionVersionRef.current += 1; activeRef.current = true; }
      commandInFlightRef.current = true;
      void handleTranscript(text.trim()).catch(() => {
        window.dispatchEvent(new CustomEvent("marketplace-ai-conversation", { detail: { role: "assistant", text: "I could not complete that request." } }));
      }).finally(() => {
        commandInFlightRef.current = false;
        if (!wasActive) activeRef.current = false;
        window.dispatchEvent(new Event("marketplace-ai-command-finished"));
      });
    };
    const say = (event: Event) => {
      const text = (event as CustomEvent<{ text?: string }>).detail?.text;
      if (typeof text === "string" && text.trim()) speakSafely(text.slice(0, 1800));
    };
    const conversation = (event: Event) => {
      const entry = (event as CustomEvent<{ role?: string; text?: string }>).detail;
      if (entry && (entry.role === "user" || entry.role === "assistant") && typeof entry.text === "string") {
        chatHistoryRef.current = [...chatHistoryRef.current, { role: entry.role, text: entry.text }].slice(-8);
      }
    };
    window.addEventListener("marketplace-unified-voice-toggle", toggle);
    window.addEventListener("marketplace-unified-command", typedCommand);
    window.addEventListener("marketplace-assistant-say", say);
    window.addEventListener("marketplace-ai-conversation", conversation);
    return () => { window.removeEventListener("marketplace-unified-voice-toggle", toggle); window.removeEventListener("marketplace-unified-command", typedCommand); window.removeEventListener("marketplace-assistant-say", say); window.removeEventListener("marketplace-ai-conversation", conversation); };
  }, [handleTranscript, speakSafely, stop, user]);

  useEffect(() => { activateRef.current = activate; }, [activate]);

  if (!user) return null;
  return null;
}
