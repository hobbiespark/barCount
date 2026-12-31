export const TAP_DEBOUNCE_MS = 120;
export const TAP_UNDO_MS = 3000;
export const SPEAKER_OFFSET_MS = 250;
export const BLUETOOTH_OFFSET_MS = 550;

export function isDuplicateTap(nowMs, previousMs) {
  return nowMs - previousMs < TAP_DEBOUNCE_MS;
}

export function compensateTap(clock, tapTime, offsetMs = SPEAKER_OFFSET_MS) {
  if (!clock.running || !Number.isFinite(clock.period) || clock.period <= 0 || !Number.isFinite(tapTime)) return null;
  const latencyOffsetMs = Number.isFinite(offsetMs) ? Math.max(0, Math.min(700, offsetMs)) : SPEAKER_OFFSET_MS;
  const correctedTime = tapTime - latencyOffsetMs / 1000;
  const correctedIndex = clock.indexAt(correctedTime);
  const currentIndex = Math.floor(clock.indexAt(tapTime) + 1e-9);
  const beatIndex = Math.min(Math.round(correctedIndex), currentIndex);
  const startTime = clock.timeOf(beatIndex);
  return {
    beatIndex,
    latencyOffsetMs,
    appliedOffsetMs: Math.round((tapTime - startTime) * 1000),
    snapBeats: beatIndex - correctedIndex,
  };
}
