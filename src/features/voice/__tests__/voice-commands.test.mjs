import test from "node:test";
import assert from "node:assert/strict";
import { normalizeVoiceValue, parseVoiceCommand } from "../voice-commands.ts";

test("parses field changes and preserves natural punctuation", () => {
  assert.deepEqual(parseVoiceCommand("change the food name to Lentil soup."), {
    kind: "set", target: "food name", value: "Lentil soup",
  });
  assert.deepEqual(parseVoiceCommand("Description is no onions, please"), {
    kind: "set", target: "Description", value: "no onions, please",
  });
  assert.deepEqual(parseVoiceCommand("Food name to lentil soup"), {
    kind: "set", target: "Food name", value: "lentil soup",
  });
  assert.deepEqual(parseVoiceCommand("upload product image"), { kind: "file", target: "product image" });
  assert.deepEqual(parseVoiceCommand("choose image"), { kind: "file", target: "image" });
});

test("parses navigation, repeat, clear, and two-step submit commands", () => {
  assert.deepEqual(parseVoiceCommand("next"), { kind: "next" });
  assert.deepEqual(parseVoiceCommand("repeat"), { kind: "repeat" });
  assert.deepEqual(parseVoiceCommand("clear phone number"), { kind: "clear", target: "phone number" });
  assert.deepEqual(parseVoiceCommand("submit"), { kind: "submit" });
  assert.deepEqual(parseVoiceCommand("confirm submit"), { kind: "confirm-submit" });
});

test("normalizes structured number and phone values without guessing unsupported values", () => {
  assert.equal(normalizeVoiceValue("twenty one", "number"), "21");
  assert.equal(normalizeVoiceValue("six point five", "number"), "6.5");
  assert.equal(normalizeVoiceValue("three hundred", "number"), "300");
  assert.equal(normalizeVoiceValue("one thousand two hundred", "number"), "1200");
  assert.equal(normalizeVoiceValue("zero one seven one two three", "tel"), "017123");
  assert.equal(normalizeVoiceValue("01 7123 456789", "tel"), "017123456789");
  assert.equal(normalizeVoiceValue("tomorrow", "number"), null);
});
