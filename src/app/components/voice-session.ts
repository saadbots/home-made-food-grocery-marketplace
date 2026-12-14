export type VoiceLoopState = { active: boolean; speaking: boolean; processing: boolean };

export function canAcceptRecognition(state: VoiceLoopState): boolean {
  return state.active && !state.speaking && !state.processing;
}

export function canRestartRecognition(state: VoiceLoopState): boolean {
  return state.active && !state.speaking && !state.processing;
}

export function isDuplicateTranscript(previous: { text: string; at: number }, text: string, now: number, windowMs = 1800): boolean {
  const normalized = text.trim().toLowerCase().replace(/\s+/g, " ");
  return Boolean(normalized && previous.text === normalized && now - previous.at < windowMs);
}
