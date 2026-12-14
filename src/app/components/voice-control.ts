import { normalizeVoiceValue, type VoiceCommand } from "./voice-commands.ts";

export type VoiceRole = "customer" | "chef";
export type VoiceIntent =
  | { kind: "navigate"; route: string }
  | { kind: "back" | "stop" | "stop-speech" | "confirm" | "cancel" | "first-listing" | "first-order" }
  | { kind: "select-first"; target: "order" | "listing" | "item" }
  | { kind: "restricted" }
  | { kind: "search"; query: string }
  | { kind: "add-product"; query: string }
  | { kind: "select"; target: "order" | "listing" | "item"; value: string }
  | { kind: "action"; action: string; label: string; quantity?: number; confirm: boolean }
  | { kind: "form"; command: VoiceCommand }
  | { kind: "unknown" };

const routes: Record<VoiceRole, Array<{ names: string[]; route: string }>> = {
  customer: [
    { names: ["home", "customer home"], route: "/customer" },
    { names: ["explore food", "food", "food marketplace"], route: "/customer/explore" },
    { names: ["grocery", "groceries", "grocery marketplace"], route: "/customer/grocery" },
    { names: ["cart", "shopping cart", "shopping basket", "basket", "my cart"], route: "/customer/cart" },
    { names: ["checkout"], route: "/customer/checkout" },
    { names: ["my orders", "orders", "customer orders"], route: "/customer/orders" },
    { names: ["custom requests", "custom food requests"], route: "/customer/custom-requests" },
    { names: ["profile", "my profile", "health profile"], route: "/customer/profile" },
  ],
  chef: [
    { names: ["chef dashboard", "dashboard", "home", "chef orders", "orders"], route: "/" },
    { names: ["my food listings", "food listings", "food menus", "my food", "food"], route: "/food-menus" },
    { names: ["my grocery listings", "grocery listings", "my groceries"], route: "/grocery-management" },
    { names: ["grocery marketplace", "browse grocery catalog"], route: "/grocery-marketplace" },
    { names: ["custom requests", "chef custom requests"], route: "/custom-requests" },
    { names: ["inventory", "food inventory"], route: "/inventory" },
    { names: ["reviews", "reviews and insights"], route: "/reviews-insights" },
  ],
};

export function resolveVoiceIntent(transcript: string, role: VoiceRole, formCommand: VoiceCommand): VoiceIntent {
  const value = transcript.trim().toLowerCase().replace(/[.!?]+$/, "").replace(/\s+/g, " ");
  if (["stop voice control", "stop voice", "turn off voice control", "deactivate voice"].includes(value)) return { kind: "stop" };
  if (["stop speech", "stop speaking"].includes(value)) return { kind: "stop-speech" };
  if (["confirm", "confirm action", "yes confirm", "do it"].includes(value)) return { kind: "confirm" };
  if (["cancel", "cancel action", "cancel that", "never mind"].includes(value)) return { kind: "cancel" };
  if (["go back", "back", "previous page"].includes(value)) return { kind: "back" };
  if (role === "customer" && /\b(?:what i added|what's in my basket|what is in my basket|shopping basket)\b/.test(value)) return { kind: "navigate", route: "/customer/cart" };
  const nav = value.match(/^(?:open|go to|navigate to|show me|take me to|i want to see|can you open|could you open|please open)\s+(.+)$/);
  if (nav) {
    const target = nav[1].replace(/^the\s+/, "").replace(/\s+(?:page|screen|panel)$/, "");
    const item = routes[role].find((entry) => entry.names.includes(target));
    if (item) return { kind: "navigate", route: item.route };
    const otherRole = routes[role === "customer" ? "chef" : "customer"].some((entry) => entry.names.includes(target));
    if (otherRole) return { kind: "restricted" };
  }
  const search = value.match(/^(?:search(?: for)?|find)\s+(.+)$/);
  if (search) return { kind: "search", query: search[1].trim() };
  if (role === "customer") {
    const orderProduct = value.match(/^(?:let'?s\s+)?(?:i\s+(?:want|would\s+like)\s+to\s+)?(?:can\s+we\s+)?(?:order|buy|get)\s+(.+?)(?:\s+please)?$/);
    if (orderProduct && !/^(?:an?\s+)?order$/i.test(orderProduct[1])) {
      const query = orderProduct[1].replace(/^(?:the|a|an)\s+/i, "").replace(/[,.!?\s]+$/g, "").trim();
      if (query) return { kind: "search", query };
    }
  }
  if (/^open (?:the )?first (?:listing|food|grocery|product)$/.test(value)) return { kind: "first-listing" };
  if (/^open (?:the )?(?:latest|most recent) order$/.test(value)) return { kind: "first-order" };
  const first = value.match(/^select (?:the )?first (order|listing|item)$/);
  if (first) return { kind: "select-first", target: first[1] as "order" | "listing" | "item" };
  const select = value.match(/^select (?:the )?(order|listing|item) (.+)$/);
  if (select) return { kind: "select", target: select[1] as "order" | "listing" | "item", value: select[2] };

  const quantityAction = value.match(/^add (.+) to cart$/);
  if (quantityAction) {
    const quantity = normalizeVoiceValue(quantityAction[1], "number");
    if (quantity && Number.isInteger(Number(quantity)) && Number(quantity) > 0 && Number(quantity) <= 1000) return { kind: "action", action: "add-to-cart", label: "Add to cart", quantity: Number(quantity), confirm: false };
  }
  if (role === "customer") {
    const namedAdd = value.match(/^(?:please\s+)?(?:let'?s\s+)?add\s+(.+?)\s+to\s+(?:the\s+)?cart$/);
    if (namedAdd) {
      const query = namedAdd[1].replace(/^(?:the|a|an)\s+/i, "").replace(/[,.!?\s]+$/g, "").trim();
      if (query) return { kind: "add-product", query };
    }
  }
  const actions: Array<{ phrases: string[]; action: string; label: string; confirm?: boolean }> = [
    { phrases: ["increase quantity", "increase this quantity"], action: "increase-quantity", label: "Increase quantity" },
    { phrases: ["decrease quantity", "decrease this quantity"], action: "decrease-quantity", label: "Decrease quantity" },
    { phrases: ["remove this item", "remove item"], action: "remove-item", label: "Remove", confirm: true },
    { phrases: ["accept this order", "accept order"], action: "accept-order", label: "Accept order", confirm: true },
    { phrases: ["reject this order", "reject order"], action: "reject-order", label: "Reject order", confirm: true },
    { phrases: ["edit this listing", "edit listing"], action: "edit-listing", label: "Edit" },
    { phrases: ["publish this listing", "publish listing"], action: "publish-listing", label: "Publish", confirm: true },
    { phrases: ["pause this listing", "pause listing"], action: "pause-listing", label: "Pause", confirm: true },
    { phrases: ["delete this listing", "delete listing"], action: "delete-listing", label: "Delete", confirm: true },
    { phrases: ["upload medical report", "upload report"], action: "upload-report", label: "Upload medical report", confirm: true },
    { phrases: ["save changes", "save listing", "save grocery listing", "create listing", "create this listing", "create product", "create dish"], action: "save-form", label: "Save listing", confirm: true },
    { phrases: ["place order", "submit order"], action: "place-order", label: "Place order", confirm: true },
  ];
  const action = actions.find((candidate) => candidate.phrases.includes(value));
  if (action) return { kind: "action", action: action.action, label: action.label, confirm: Boolean(action.confirm) };
  if (["next", "next field", "previous", "previous field", "repeat", "read my form", "read form", "submit", "confirm submit"].includes(value)
    || ["set", "clear", "file", "dictate", "submit", "confirm-submit", "read-form", "previous", "next", "repeat", "cancel"].includes(formCommand.kind)
    || /^(?:fill|change|set|enter|update|clear)\b/.test(value)) return { kind: "form", command: formCommand };
  return { kind: "unknown" };
}

export type VoiceTarget = { id: string; label?: string };

const structuredActions: Record<string, string> = {
  add_to_cart: "add one to cart", change_quantity: "increase quantity", remove_item: "remove this item",
  accept_order: "accept this order", reject_order: "reject this order", edit_listing: "edit this listing",
  publish_listing: "publish this listing", pause_listing: "pause this listing", delete_listing: "delete this listing",
  save_form: "save changes", back: "go back", confirm: "confirm", cancel: "cancel action",
  open_listing: "open first listing", open_order: "open latest order",
};

/** Validate untrusted model JSON and reduce it to an existing deterministic command. */
export function resolveStructuredVoiceIntent(raw: unknown, role: VoiceRole, available: string[]): VoiceIntent {
  if (!raw || typeof raw !== "object") return { kind: "unknown" };
  const value = raw as Record<string, unknown>;
  const action = typeof value.action === "string" ? value.action : "";
  const valid = new Set(["navigate", "search", "open_listing", "open_order", "add_to_cart", "change_quantity", "remove_item", "accept_order", "reject_order", "edit_listing", "publish_listing", "pause_listing", "delete_listing", "fill_form", "save_form", "back", "confirm", "cancel", "unknown"]);
  if (!valid.has(action)) return { kind: "unknown" };
  if (action === "unknown") return { kind: "unknown" };
  if (!available.includes(action) && !["back", "confirm", "cancel"].includes(action)) return { kind: "unknown" };
  if (action === "search") {
    const query = typeof value.value === "string" ? value.value.trim().slice(0, 160) : "";
    return query ? { kind: "search", query } : { kind: "unknown" };
  }
  if (action === "fill_form") {
    if (typeof value.target !== "string" || typeof value.value !== "string") return { kind: "unknown" };
    return resolveVoiceIntent(`fill ${value.target.slice(0, 80)} with ${value.value.slice(0, 400)}`, role, { kind: "set", target: value.target.slice(0, 80), value: value.value.slice(0, 400) });
  }
  if (action === "navigate") {
    if (typeof value.target !== "string") return { kind: "unknown" };
    return resolveVoiceIntent(`open ${value.target.slice(0, 80)}`, role, { kind: "unknown", value: "" });
  }
  let phrase = structuredActions[action];
  if (action === "add_to_cart" && typeof value.quantity === "number" && Number.isInteger(value.quantity) && value.quantity > 0 && value.quantity <= 1000) phrase = `add ${value.quantity} to cart`;
  if (!phrase) return { kind: "unknown" };
  return resolveVoiceIntent(phrase, role, { kind: "unknown", value: "" });
}

export function resolveVoiceTarget(targets: VoiceTarget[], selectedId: string | null, query?: string): { target: VoiceTarget | null; ambiguous: boolean } {
  if (selectedId) {
    const selected = targets.find((candidate) => candidate.id === selectedId);
    if (selected) return { target: selected, ambiguous: false };
  }
  if (query) {
    const normalized = query.toLowerCase();
    const matches = targets.filter((candidate) => candidate.label?.toLowerCase().includes(normalized));
    return { target: matches.length === 1 ? matches[0] : null, ambiguous: matches.length > 1 };
  }
  return { target: targets.length === 1 ? targets[0] : null, ambiguous: targets.length > 1 };
}
