export type VoiceCommand =
  | { kind: "next" | "previous" | "repeat" | "read-form" | "submit" | "confirm-submit" | "cancel" }
  | { kind: "clear"; target?: string }
  | { kind: "set"; target: string; value: string }
  | { kind: "file"; target: string }
  | { kind: "dictate"; value: string }
  | { kind: "unknown"; value: string };

export function parseVoiceCommand(transcript: string): VoiceCommand {
  const value = transcript.trim().replace(/[.!?]+$/, "");
  const normalized = value.toLowerCase();
  if (normalized === "next" || normalized === "next field") return { kind: "next" };
  if (["previous", "previous field", "go back a field"].includes(normalized)) return { kind: "previous" };
  if (["read my form", "read the form", "read form"].includes(normalized)) return { kind: "read-form" };
  if (["cancel", "cancel that", "never mind"].includes(normalized)) return { kind: "cancel" };
  if (normalized === "repeat" || normalized === "say that again") return { kind: "repeat" };
  if (["submit", "save", "place order", "send request"].includes(normalized)) return { kind: "submit" };
  if (["confirm submit", "confirm and submit", "yes submit", "confirm save"].includes(normalized)) return { kind: "confirm-submit" };
  if (normalized === "clear" || normalized === "clear this") return { kind: "clear" };
  const file = value.match(/^upload\s+(.+)$/i)
    ?? value.match(/^choose\s+(?:(?:a|an|the)\s+)?(.+\s+file)$/i)
    ?? value.match(/^(?:choose|select)\s+(?:(?:a|an|the)\s+)?(image|photo|picture|product image|product photo)$/i);
  if (file) return { kind: "file", target: file[1].trim() };
  const clear = value.match(/^clear\s+(?:the\s+)?(.+)$/i);
  if (clear) return { kind: "clear", target: clear[1].trim() };
  const set = value.match(/^(?:change|set|enter|fill|update)\s+(?:the\s+)?(.+?)\s+(?:to|as|with)\s+(.+)$/i)
    ?? value.match(/^(.+?)\s+is\s+(.+)$/i)
    ?? value.match(/^(.+?)\s+to\s+(.+)$/i)
    ?? value.match(/^(.+?)\s*:\s*(.+)$/i);
  if (set) return { kind: "set", target: set[1].trim(), value: set[2].trim() };
  if (value) return { kind: "dictate", value };
  return { kind: "unknown", value };
}

const numberWords: Record<string, number> = {
  zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40,
  fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

export function normalizeVoiceValue(value: string, inputType: string): string | null {
  const text = value.trim();
  if (inputType !== "number" && inputType !== "tel") return text;
  const cleaned = text.replace(/[,\s]+/g, " ").trim();
  if (/^\d+(?:\.\d+)?$/.test(cleaned)) return cleaned;
  if (inputType === "tel" && /^[\d\s+()-]+$/.test(text)) return text.replace(/[^\d+]/g, "");
  if (inputType === "tel" && cleaned.split(" ").every((part) => Object.hasOwn(numberWords, part.toLowerCase()))) {
    return cleaned.split(" ").map((part) => numberWords[part.toLowerCase()]).join("");
  }
  const decimalParts = cleaned.toLowerCase().split(/\s+point\s+/);
  if (decimalParts.length <= 2) {
    const integerWords = decimalParts[0].split(" ");
    let total = 0;
    let current = 0;
    let valid = true;
    for (const word of integerWords) {
      const number = numberWords[word];
      if (number !== undefined) current += number;
      else if (word === "hundred") current = Math.max(1, current) * 100;
      else if (word === "thousand") { total += Math.max(1, current) * 1000; current = 0; }
      else { valid = false; break; }
    }
    const integer = valid ? total + current : null;
    if (integer !== null) {
      const fraction = decimalParts[1];
      if (!fraction) return String(integer);
      if (fraction.split(" ").every((word) => Object.hasOwn(numberWords, word) && numberWords[word] < 10)) {
        return `${integer}.${fraction.split(" ").map((word) => numberWords[word]).join("")}`;
      }
    }
  }
  return null;
}
