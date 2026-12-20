// How big the interface is drawn. Kept per device (a laptop and a big monitor want different
// sizes), so it lives in localStorage and not on the profile. The tray popup shares the storage.
const KEY = 'tidepool.zoom';

/** The steps Ctrl and +/− move through; 1 is the normal size. */
export const ZOOMS = [0.75, 1, 1.25, 1.5, 1.75] as const;

/** Sign-in and setup are a single card on an empty beach, so they're drawn larger. */
export const SETUP_BOOST = 1.25;

export function readZoom(): number {
  try {
    const z = Number(localStorage.getItem(KEY));
    return ZOOMS.some((x) => x === z) ? z : 1;
  } catch {
    return 1;
  }
}

export function saveZoom(zoom: number): void {
  try {
    localStorage.setItem(KEY, String(zoom));
  } catch {
    /* preference only */
  }
}

/** The zoom a key press asks for, or null if it isn't a zoom shortcut. Stops at both ends. */
export function zoomFor(
  e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'metaKey'>,
  zoom: number,
): number | null {
  if (!e.ctrlKey || e.altKey || e.metaKey) return null;
  if (e.key === '0') return 1;
  const step = e.key === '+' || e.key === '=' ? 1 : e.key === '-' || e.key === '_' ? -1 : 0;
  if (!step) return null;
  const i = ZOOMS.findIndex((x) => x === zoom);
  return ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, i + step))] ?? 1;
}
