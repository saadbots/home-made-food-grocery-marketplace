import test from "node:test";
import assert from "node:assert/strict";
import { canAcceptRecognition, canRestartRecognition, isDuplicateTranscript } from "../voice-session.ts";

test("recognition is gated while synthesis speaks or a command is processing", () => {
  assert.equal(canAcceptRecognition({ active: true, speaking: true, processing: false }), false);
  assert.equal(canAcceptRecognition({ active: true, speaking: false, processing: true }), false);
  assert.equal(canAcceptRecognition({ active: true, speaking: false, processing: false }), true);
});

test("recognition restarts only after speech and cooldown state are clear", () => {
  assert.equal(canRestartRecognition({ active: true, speaking: true, processing: false }), false);
  assert.equal(canRestartRecognition({ active: false, speaking: false, processing: false }), false);
  assert.equal(canRestartRecognition({ active: true, speaking: false, processing: false }), true);
});

test("duplicate final transcripts are rejected in the short replay window", () => {
  const previous = { text: "open cart", at: 1000 };
  assert.equal(isDuplicateTranscript(previous, " Open   cart ", 2000), true);
  assert.equal(isDuplicateTranscript(previous, "open cart", 2900), false);
  assert.equal(isDuplicateTranscript(previous, "open grocery", 1100), false);
});
