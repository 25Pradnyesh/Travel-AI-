// Tiny event bus: saving a place anywhere in the app shows the travel-stamp overlay.
export interface StampInfo {
  name: string;
  region?: string;
  /** Remote URL or bundled image module. */
  photo?: string | number | null;
}

type StampListener = (stamp: StampInfo) => void;
const listeners = new Set<StampListener>();

export function showStamp(stamp: StampInfo): void {
  listeners.forEach((listener) => listener(stamp));
}

export function subscribeToStamps(listener: StampListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Last part of an address, e.g. "…, Jeju-do, South Korea" → "South Korea". */
export function regionFromAddress(address?: string): string | undefined {
  const parts = address
    ?.split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  return parts && parts.length > 1 ? parts[parts.length - 1] : undefined;
}
