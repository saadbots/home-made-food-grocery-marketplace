"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { normalizeVoiceValue, parseVoiceCommand } from "./voice-commands";
import { grantVoiceConfirmation } from "./voice-confirmation";

type FormControl = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

function eligibleControls(form: HTMLFormElement): FormControl[] {
  return Array.from(form.elements).filter((element): element is FormControl => {
    if (element instanceof HTMLElement && element.closest('[data-testid="voice-form-controls"]')) return false;
    if (element instanceof HTMLTextAreaElement) return !element.disabled && !element.readOnly;
    if (element instanceof HTMLSelectElement) return !element.disabled;
    if (!(element instanceof HTMLInputElement)) return false;
    return !element.disabled && !element.readOnly && !["hidden", "password", "file", "button", "submit", "reset", "image", "radio"].includes(element.type);
  });
}

function fieldLabels(control: FormControl): string[] {
  const labels = Array.from(control.labels ?? []).map((label) => label.textContent ?? "");
  return [control.getAttribute("aria-label") ?? "", control.getAttribute("placeholder") ?? "", control.name, control.id, ...labels]
    .map((text) => text.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()).filter(Boolean);
}

function findControl(controls: FormControl[], target: string): FormControl | null {
  const wanted = target.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const exact = controls.filter((control) => fieldLabels(control).some((label) => label === wanted));
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return null;
  const partial = controls.filter((control) => fieldLabels(control).some((label) => label.includes(wanted) || wanted.includes(label)));
  return partial.length === 1 ? partial[0] : null;
}

function readableName(control: FormControl): string {
  return Array.from(control.labels ?? []).map((label) => label.textContent?.trim()).find(Boolean)
    ?? control.getAttribute("aria-label") ?? control.name ?? "the selected field";
}

function setControlValue(control: FormControl, rawValue: string): string | null {
  if (control instanceof HTMLInputElement && control.type === "checkbox") {
    const choice = rawValue.toLowerCase();
    if (["yes", "true", "on", "checked", "enable", "enabled"].includes(choice)) control.checked = true;
    else if (["no", "false", "off", "unchecked", "disable", "disabled"].includes(choice)) control.checked = false;
    else return "Say yes or no for this checkbox.";
    control.dispatchEvent(new Event("input", { bubbles: true }));
    control.dispatchEvent(new Event("change", { bubbles: true }));
    return `${readableName(control)} ${control.checked ? "checked" : "unchecked"}.`;
  }
  let nextValue = rawValue;
  if (control instanceof HTMLInputElement && control.type === "number") {
    const normalized = normalizeVoiceValue(rawValue, "number");
    if (normalized === null) return "I could not turn that into a number. Say the digits or a simple number in words.";
    nextValue = normalized;
  }
  if (control instanceof HTMLInputElement && control.type === "tel") {
    nextValue = normalizeVoiceValue(rawValue, "tel") ?? rawValue;
  }
  if (control instanceof HTMLInputElement && control.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(nextValue)) {
    return "Say dates in year-month-day format, for example 2026-08-24.";
  }
  if (control instanceof HTMLSelectElement) {
    const normalized = nextValue.toLowerCase().trim();
    const option = Array.from(control.options).find((candidate) => candidate.value.toLowerCase() === normalized || candidate.textContent?.toLowerCase().trim() === normalized)
      ?? Array.from(control.options).find((candidate) => candidate.textContent?.toLowerCase().trim().startsWith(normalized));
    if (!option) return `I couldn't match ${rawValue} to an option for ${readableName(control)}.`;
    nextValue = option.value;
  }
  if ((control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement)
    && control.maxLength >= 0 && nextValue.length > control.maxLength) {
    return `${readableName(control)} is limited to ${control.maxLength} characters; nothing was changed.`;
  }
  const setter = Object.getOwnPropertyDescriptor(control.constructor.prototype, "value")?.set;
  setter?.call(control, nextValue);
  control.dispatchEvent(new Event("input", { bubbles: true }));
  control.dispatchEvent(new Event("change", { bubbles: true }));
  return `${readableName(control)} set to ${nextValue}.`;
}

function spokenAssignments(transcript: string, controls: FormControl[]): Array<{ control: FormControl; value: string }> {
  const source = transcript.toLowerCase().replace(/[^a-z0-9\s]/g, " ");
  const found: Array<{ control: FormControl; start: number; end: number }> = [];
  for (const control of controls) {
    const labels = [...new Set(fieldLabels(control))].sort((a, b) => b.length - a.length);
    for (const label of labels) {
      if (label.length < 3) continue;
      const pattern = label.split(" ").map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
      const match = new RegExp(`\\b${pattern}\\b`, "i").exec(source);
      if (match && match.index !== undefined) {
        found.push({ control, start: match.index, end: match.index + match[0].length });
        break;
      }
    }
  }
  found.sort((a, b) => a.start - b.start);
  return found.flatMap((entry, index) => {
    const next = found[index + 1];
    let value = transcript.slice(entry.end, next?.start ?? transcript.length)
      .replace(/^\s*(?:(?:is|to|at|as|with|equals?|should be|will be)\s+)+/i, "")
      .replace(/\s+(?:and|then|also)\s*$/i, "")
      .replace(/^[\s,;:.-]+|[\s,;:.-]+$/g, "").trim();
    value = value.replace(/^(?:please|set|fill|change|update)\s+/i, "");
    return value ? [{ control: entry.control, value }] : [];
  });
}

export function VoiceFormControls({
  formRef,
  onRequestFilePicker,
}: {
  formRef: RefObject<HTMLFormElement | null>;
  onRequestFilePicker?: () => void;
}) {
  const pendingSubmitRef = useRef(false);
  const lastSpokenRef = useRef("");
  const [status, setStatus] = useState<"ready" | "processing">("ready");
  const [feedback, setFeedback] = useState("");
  const [pendingSubmit, setPendingSubmit] = useState(false);

  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    form.dataset.voiceForm = "true";
    const onTranscript = (event: Event) => {
      const transcript = (event as CustomEvent<{ transcript?: string }>).detail?.transcript;
      if (transcript) void handleTranscript(transcript);
    };
    window.addEventListener("marketplace-voice-transcript", onTranscript);
    return () => { window.removeEventListener("marketplace-voice-transcript", onTranscript); delete form.dataset.voiceForm; };
  });
  function speak(text: string) {
    lastSpokenRef.current = text;
    setFeedback(text);
    window.dispatchEvent(new CustomEvent("marketplace-ai-conversation", { detail: { role: "assistant", text } }));
    window.dispatchEvent(new CustomEvent("marketplace-assistant-say", { detail: { text } }));
  }

  function confirmSubmit() {
    if (!pendingSubmitRef.current) {
      speak("First say submit. I will wait for a separate confirmation.");
      return;
    }
    pendingSubmitRef.current = false;
    setPendingSubmit(false);
    grantVoiceConfirmation(formRef.current);
    formRef.current?.requestSubmit();
  }

  async function handleTranscript(transcript: string) {
    setStatus("processing");
    const command = parseVoiceCommand(transcript);
    const controls = formRef.current ? eligibleControls(formRef.current) : [];
    const assignments = spokenAssignments(transcript, controls);
    if (assignments.length > 1 || (command.kind === "dictate" && assignments.length === 1)) {
      const updates: string[] = [];
      for (const { control, value } of assignments) {
        const update = setControlValue(control, value);
        if (update) updates.push(update);
        await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      }
      setStatus("ready");
      speak(updates.length ? updates.join(" ") : "I couldn't identify field values in that request. Nothing was changed.");
      return;
    }
    if (command.kind === "next") {
      const current = document.activeElement;
      const index = controls.findIndex((control) => control === current);
      const next = controls[(index + 1) % controls.length];
      if (next) { next.focus(); speak(`${readableName(next)}. Go ahead.`); }
      else speak("There are no editable fields in this form.");
    } else if (command.kind === "previous") {
      const current = document.activeElement;
      const index = controls.findIndex((control) => control === current);
      const previous = controls[index < 0 ? controls.length - 1 : (index - 1 + controls.length) % controls.length];
      if (previous) { previous.focus(); speak(`${readableName(previous)}. Go ahead.`); }
      else speak("There are no editable fields in this form.");
    } else if (command.kind === "read-form") {
      const summary = controls.map((control) => `${readableName(control)}: ${control instanceof HTMLInputElement && control.type === "checkbox" ? (control.checked ? "yes" : "no") : control.value || "blank"}`).join(". ");
      speak(summary || "There are no readable fields in this form.");
    } else if (command.kind === "repeat") {
      speak(lastSpokenRef.current || "There is nothing to repeat yet.");
    } else if (command.kind === "submit") {
      pendingSubmitRef.current = true;
      setPendingSubmit(true);
      speak("Submit requested. Say confirm submit, or press the confirmation button. Nothing has been submitted yet.");
    } else if (command.kind === "confirm-submit") {
      confirmSubmit();
    } else if (command.kind === "cancel") {
      cancelPendingSubmit();
    } else if (command.kind === "file") {
      if (onRequestFilePicker) {
        speak(`Opening the normal file picker for ${command.target}. Choose the file yourself; voice cannot create or select its contents.`);
        onRequestFilePicker();
      } else {
        speak("Choose the file with the form's normal file picker. Voice cannot create or select a file.");
      }
    } else if (command.kind === "clear") {
      const target = command.target ? findControl(controls, command.target) : controls.find((control) => control === document.activeElement) ?? null;
      if (!target) speak(command.target ? `I couldn't identify one field called ${command.target}. Nothing was changed.` : "Focus a field or say clear followed by its label.");
      else speak(setControlValue(target, target instanceof HTMLInputElement && target.type === "checkbox" ? "no" : "") ?? "Nothing was changed.");
    } else if (command.kind === "set") {
      const target = findControl(controls, command.target);
      if (!target) speak(`I couldn't identify one field called ${command.target}. Click the field or say its full label. Nothing was changed.`);
      else speak(setControlValue(target, command.value) ?? "Nothing was changed.");
    } else if (command.kind === "dictate") {
      const target = controls.find((control) => control === document.activeElement);
      if (!target) {
        const fieldNames = controls.map(readableName).filter((name, index, all) => all.indexOf(name) === index);
        speak(fieldNames.length
          ? `Yes, I can see this form. Its fields are ${fieldNames.join(", ")}. Say a field label and value, for example “Name is Hot Chocolate, price is three hundred, category is Drinks”.`
          : "I can see this page, but there is no editable form open.");
      }
      else speak(setControlValue(target, command.value) ?? "Nothing was changed.");
    } else {
      speak("I didn't understand. Say a field label followed by its value, next, clear, repeat, or submit.");
    }
    window.setTimeout(() => setStatus((current) => current === "processing" ? "ready" : current), 500);
  }

  function cancelPendingSubmit() {
    pendingSubmitRef.current = false;
    setPendingSubmit(false);
    speak("Submission cancelled. Your form values are unchanged.");
  }

  return <div className="my-4 rounded-xl border border-[#e5e9e1] bg-[#f8faf6] p-3" data-testid="voice-form-controls">
    <div className="flex flex-wrap items-center gap-2"><span className="rounded-full border border-[#ced9c7] bg-white px-3 py-2 text-xs font-semibold text-[#416039]">{status === "processing" ? "Filling form…" : "Use the assistant microphone to fill this form"}</span>
      {pendingSubmit && <><button type="button" onClick={confirmSubmit} className="rounded-full bg-[#587c48] px-3 py-2 text-xs font-bold text-white">Confirm submit</button><button type="button" onClick={cancelPendingSubmit} className="rounded-full border border-[#dfe3dc] px-3 py-2 text-xs font-semibold">Cancel</button></>}
      {onRequestFilePicker && <button type="button" onClick={onRequestFilePicker} className="rounded-full border border-[#dfe3dc] bg-white px-3 py-2 text-xs font-semibold">Choose file…</button>}</div>
    <p role="status" aria-live="polite" className="mt-2 text-xs text-[#596754]">{feedback || "Say ‘name is Hot Chocolate, price is 300, category is Drinks’ or ‘fill name with Hot Chocolate’. Use the file picker for images."}</p>
    <p className="mt-1 text-[10px] leading-4 text-[#858d82]">Commands: “fill [field] with [value]”, “next field”, “clear [field]”, “read my form”, “repeat”, “submit”, then “confirm submit”. Password and file fields are not dictated. Choose images with the normal file picker.</p>
  </div>;
}
