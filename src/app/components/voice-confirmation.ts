const voiceConfirmedTargets = new WeakSet<EventTarget>();

export function grantVoiceConfirmation(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return;
  voiceConfirmedTargets.add(target);
  const form = target instanceof HTMLFormElement ? target : target.closest("form");
  if (form) voiceConfirmedTargets.add(form);
}

export function consumeVoiceConfirmation(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (voiceConfirmedTargets.delete(target)) return true;
  const form = target instanceof HTMLFormElement ? target : target.closest("form");
  return form ? voiceConfirmedTargets.delete(form) : false;
}
