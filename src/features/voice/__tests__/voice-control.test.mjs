import test from "node:test";
import assert from "node:assert/strict";
import { parseVoiceCommand } from "../voice-commands.ts";
import { resolveStructuredVoiceIntent, resolveVoiceIntent, resolveVoiceTarget } from "../voice-control.ts";

const intent = (text, role = "customer") => resolveVoiceIntent(text, role, parseVoiceCommand(text));

test("maps supported navigation by role and blocks cross-panel routes", () => {
  assert.deepEqual(intent("Go to Explore Food"), { kind: "navigate", route: "/customer/explore" });
  assert.deepEqual(intent("Open My Grocery Listings", "chef"), { kind: "navigate", route: "/grocery-management" });
  assert.deepEqual(intent("Open Chef Orders", "customer"), { kind: "restricted" });
  assert.deepEqual(intent("Open Profile", "chef"), { kind: "restricted" });
  assert.deepEqual(intent("Take me to my cart"), { kind: "navigate", route: "/customer/cart" });
  assert.deepEqual(intent("Take me to cart page"), { kind: "navigate", route: "/customer/cart" });
  assert.deepEqual(intent("Can you open my shopping basket?"), { kind: "navigate", route: "/customer/cart" });
  assert.deepEqual(intent("I want to see what I added"), { kind: "navigate", route: "/customer/cart" });
});

test("validates structured AI intents and preserves deterministic role restrictions", () => {
  const available = ["navigate", "search", "add_to_cart"];
  assert.deepEqual(resolveStructuredVoiceIntent({ action: "navigate", target: "cart" }, "customer", available), { kind: "navigate", route: "/customer/cart" });
  assert.equal(resolveStructuredVoiceIntent({ action: "navigate", target: "Chef Orders" }, "customer", available).kind, "restricted");
  assert.equal(resolveStructuredVoiceIntent({ action: "delete_listing" }, "chef", available).kind, "unknown");
  assert.equal(resolveStructuredVoiceIntent({ action: "add_to_cart", quantity: 2 }, "customer", available).kind, "action");
  const deleteIntent = resolveStructuredVoiceIntent({ action: "delete_listing" }, "chef", [...available, "delete_listing"]);
  assert.equal(deleteIntent.kind, "action");
  assert.equal(deleteIntent.confirm, true);
  assert.equal(resolveStructuredVoiceIntent({ action: "run_javascript", value: "alert(1)" }, "customer", available).kind, "unknown");
});

test("recognizes deterministic search, item, form and sensitive action commands", () => {
  assert.deepEqual(intent("Search for basmati rice"), { kind: "search", query: "basmati rice" });
  assert.deepEqual(intent("Let's order hot chocolate"), { kind: "search", query: "hot chocolate" });
  assert.deepEqual(intent("Let's add hot chocolate to the cart"), { kind: "add-product", query: "hot chocolate" });
  assert.deepEqual(intent("I want to order the lentil soup, please"), { kind: "search", query: "lentil soup" });
  assert.notEqual(intent("Let's order hot chocolate", "chef").kind, "search");
  assert.deepEqual(intent("Open first listing"), { kind: "first-listing" });
  assert.deepEqual(intent("Add two to cart"), { kind: "action", action: "add-to-cart", label: "Add to cart", quantity: 2, confirm: false });
  assert.deepEqual(intent("Add 2 to cart"), { kind: "action", action: "add-to-cart", label: "Add to cart", quantity: 2, confirm: false });
  assert.equal(intent("Reject this order", "chef").kind, "action");
  assert.equal(intent("Delete this listing", "chef").confirm, true);
  assert.equal(intent("Fill food name with lentil soup").kind, "form");
  assert.equal(intent("Stop voice control", "chef").kind, "stop");
  assert.deepEqual(intent("Go back", "chef"), { kind: "back" });
  assert.deepEqual(intent("Confirm", "chef"), { kind: "confirm" });
  assert.equal(intent("Upload medical report").confirm, true);
  assert.equal(intent("Create listing", "chef").confirm, true);
  assert.equal(intent("Choose product image", "chef").command.kind, "file");
  assert.equal(intent("Place order").confirm, true);
  assert.equal(intent("Cancel action", "chef").kind, "cancel");
  assert.equal(intent("Stop speech", "chef").kind, "stop-speech");
  assert.deepEqual(intent("Select order HF102", "chef"), { kind: "select", target: "order", value: "hf102" });
});

test("form parser supports previous and form readback commands", () => {
  assert.deepEqual(parseVoiceCommand("previous field"), { kind: "previous" });
  assert.deepEqual(parseVoiceCommand("read my form"), { kind: "read-form" });
  assert.deepEqual(parseVoiceCommand("Fill delivery address with 8 Main Street"), { kind: "set", target: "delivery address", value: "8 Main Street" });
});

test("selected context wins; otherwise ambiguous targets are never guessed", () => {
  const candidates = [{ id: "o1", label: "HF101" }, { id: "o2", label: "HF102" }];
  assert.deepEqual(resolveVoiceTarget(candidates, null), { target: null, ambiguous: true });
  assert.deepEqual(resolveVoiceTarget(candidates, "o2"), { target: candidates[1], ambiguous: false });
  assert.deepEqual(resolveVoiceTarget(candidates, null, "HF10"), { target: null, ambiguous: true });
  assert.deepEqual(resolveVoiceTarget(candidates, null, "HF102"), { target: candidates[1], ambiguous: false });
});
