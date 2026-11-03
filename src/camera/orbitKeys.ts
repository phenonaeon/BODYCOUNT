// Keyboard input for the geodetic orbit controller (M2 accessibility, WCAG 2.2
// SC 2.1.1). Arrow keys pan the ground point, + and - zoom. Pure: no DOM, no
// three.js, so node tests it (tools/ui/journalism.mts) against the exact code
// the controller runs.
//
//   - A pan step is a fixed fraction of the visible ground span, so a key press
//     moves the view by about the same share of the screen at any altitude
//     (the drag rule in orbitController.ts, per press instead of per pixel).
//   - Pans follow the heading: ArrowUp moves toward the top of the screen.
//   - Zoom is exponential, one factor per press, clamped to the controller's
//     altitude range.
//   - Focus: the globe takes these keys only when the globe itself (its
//     canvas) or nothing has focus. A focused control, the source card, the
//     site index or any text field keeps its keys (arrows scroll the card).
//     Modified presses (Ctrl/Meta/Alt) are never taken: Ctrl and + or - is
//     browser zoom.

import { WGS84_A } from './geodesy.ts';

/** Altitude range (m above the ellipsoid) shared with the controller's drag and wheel. */
export const ORBIT_MIN_ALT = 50;
export const ORBIT_MAX_ALT = 60_000_000;

/** One arrow press pans this share of the visible ground span (screen height). */
export const KEY_PAN_FRACTION = 0.1;
/** Largest pan per press, in degrees of arc (from orbit the span is most of a hemisphere). */
export const KEY_PAN_MAX_DEG = 10;
/** Altitude ratio per + or - press. */
export const KEY_ZOOM_FACTOR = 1.25;

export type OrbitKeyAction =
  | { kind: 'pan'; right: number; forward: number }
  | { kind: 'zoom'; steps: number };

/** The action for a key (KeyboardEvent.key), or null when the globe does not use it. */
export function orbitKeyAction(key: string): OrbitKeyAction | null {
  switch (key) {
    case 'ArrowUp':
      return { kind: 'pan', right: 0, forward: 1 };
    case 'ArrowDown':
      return { kind: 'pan', right: 0, forward: -1 };
    case 'ArrowLeft':
      return { kind: 'pan', right: -1, forward: 0 };
    case 'ArrowRight':
      return { kind: 'pan', right: 1, forward: 0 };
    // '=' is unshifted '+' on most layouts; the numpad sends '+' and '-'.
    case '+':
    case '=':
      return { kind: 'zoom', steps: 1 };
    case '-':
    case '_':
      return { kind: 'zoom', steps: -1 };
    default:
      return null;
  }
}

/** Degrees of arc one arrow press pans at this altitude and vertical field of view. */
export function keyPanDegrees(altitude: number, fovDeg: number): number {
  const groundSpan = 2 * altitude * Math.tan((fovDeg * Math.PI) / 360);
  return Math.min(KEY_PAN_MAX_DEG, ((KEY_PAN_FRACTION * groundSpan) / WGS84_A) * (180 / Math.PI));
}

export interface OrbitKeyView {
  lon: number;
  lat: number;
  altitude: number;
  /** Radians, clockwise from north. */
  heading: number;
}

/** The view after one key action. Lat is clamped short of the poles, lon wraps. */
export function applyOrbitKey(
  view: OrbitKeyView,
  action: OrbitKeyAction,
  fovDeg: number,
): { lon: number; lat: number; altitude: number } {
  if (action.kind === 'zoom') {
    const altitude = view.altitude * KEY_ZOOM_FACTOR ** -action.steps;
    return { lon: view.lon, lat: view.lat, altitude: Math.min(ORBIT_MAX_ALT, Math.max(ORBIT_MIN_ALT, altitude)) };
  }
  const deg = keyPanDegrees(view.altitude, fovDeg);
  const ch = Math.cos(view.heading);
  const sh = Math.sin(view.heading);
  // forward = north·cos h + east·sin h; right = east·cos h − north·sin h.
  const east = action.right * ch + action.forward * sh;
  const north = action.forward * ch - action.right * sh;
  const lat = Math.min(89.9, Math.max(-89.9, view.lat + north * deg));
  const cosLat = Math.max(0.05, Math.cos((lat * Math.PI) / 180));
  let lon = view.lon + (east * deg) / cosLat;
  // Wrap only when needed, so a pure north/south press leaves lon exactly as it was.
  if (lon < -180 || lon >= 180) lon = ((((lon + 180) % 360) + 360) % 360) - 180;
  return { lon, lat, altitude: view.altitude };
}

/** What the focus guard needs from a KeyboardEvent (structural, so node can test it). */
export interface KeyEventLike {
  target: unknown;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  isComposing: boolean;
  defaultPrevented: boolean;
}

/**
 * True when the globe may take this key: the globe itself has focus, or nothing
 * does (`target` is the body or the document element). Anything else that has
 * focus (a button, the source card, the site index, a field) keeps its keys.
 */
export function globeOwnsKey(ev: KeyEventLike, globe: unknown, unfocused: readonly unknown[]): boolean {
  if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.isComposing || ev.defaultPrevented) return false;
  return ev.target === globe || unfocused.includes(ev.target);
}
