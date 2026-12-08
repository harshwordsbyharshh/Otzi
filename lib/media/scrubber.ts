export interface ScrubberSeekInput {
  key: string;
  currentTime: number;
  duration: number;
  stepSeconds?: number;
}

/**
 * Computes the next video timestamp for keyboard scrubber interactions.
 * Returns null if the key is not a scrubber navigation key.
 */
export function computeScrubberSeekTime({
  key,
  currentTime,
  duration,
  stepSeconds = 5,
}: ScrubberSeekInput): number | null {
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  if (safeDuration <= 0) return null;

  const safeCurrent = Number.isFinite(currentTime)
    ? Math.max(0, Math.min(currentTime, safeDuration))
    : 0;

  switch (key) {
    case "ArrowLeft":
    case "ArrowDown":
      return Math.max(0, safeCurrent - stepSeconds);
    case "ArrowRight":
    case "ArrowUp":
      return Math.min(safeDuration, safeCurrent + stepSeconds);
    case "Home":
      return 0;
    case "End":
      return safeDuration;
    default:
      return null;
  }
}

