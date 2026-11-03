// Keyboard input for the geodetic orbit controller (M2 accessibility, WCAG 2.2
// SC 2.1.1). Arrow keys pan the ground point, Shift with the arrows tilts and
// turns, + and - zoom, Home faces north looking straight down. Pure: no DOM,
// no three.js, so node tests it (tools/ui/journalism.mts) against the exact
// code the controller runs.
//
//   - A pan step is a fixed fraction of the visible ground span, so a key press
//     moves the view by about the same share of the screen at any altitude
//     (the drag rule in orbitController.ts, per press instead of per pixel).
//   - Pans follow the heading: ArrowUp moves toward the top of the screen.
//   - Shift+ArrowUp/Down tilts toward the horizon / back toward straight down,
//     and Shift+ArrowLeft/Right turns the heading, as a shift-drag does.
//   - Zoom is exponential, one factor per press, clamped to the controller's
//     altitude range.
//   - Focus (SC 2.1.4): the globe takes these keys only while the globe itself
//     (its canvas) has focus, the "active only on focus" case of the SC. + and
//     - are character keys, so they must never fire from an unfocused page,
//     where speech input or a stray keystroke would move the view. A focused
//     control, the source card, the site index or any text field keeps its
//     keys (arrows scroll the card). Modified presses (Ctrl/Meta/Alt) are never
//     taken: Ctrl and + or - is browser zoom.

import { WGS84_A } from './geodesy.ts';

/** Altitude range (m above the ellipsoid) shared with the controller's drag and wheel. */
export const ORBIT_MIN_ALT = 50;
export const ORBIT_MAX_ALT = 60_000_000;
/** Largest tilt from straight down (rad), just short of the horizon. */
export const ORBIT_MAX_TILT = Math.PI / 2 - 0.02;

/** One arrow press pans this share of the visible ground span (screen height). */
export const KEY_PAN_FRACTION = 0.1;
/** Largest pan per press, in degrees of arc (from orbit the span is most of a hemisphere). */
export const KEY_PAN_MAX_DEG = 10;
/** Altitude ratio per + or - press. */
export const KEY_ZOOM_FACTOR = 1.25;
/** Tilt per Shift+ArrowUp/Down press (rad): 5°, 18 presses from straight down to the horizon. */
export const KEY_TILT_STEP = Math.PI / 36;
/** Heading change per Shift+ArrowLeft/Right press (rad): 15°, 24 presses per turn. */
export const KEY_TURN_STEP = Math.PI / 12;

export type OrbitKeyAction =
  | { kind: 'pan'; right: number; forward: number }
  | { kind: 'zoom'; steps: number }
  | { kind: 'tilt'; steps: number }
  | { kind: 'turn'; steps: number }
  | { kind: 'reset' };

/**
 * The action for a key (KeyboardEvent.key, with the event's shiftKey), or
 * null when the globe does not use it. Shift changes only the arrows: on most
 * layouts + is itself a shifted key.
 */
export function orbitKeyAction(key: string, shift = false): OrbitKeyAction | null {
  switch (key) {
    case 'ArrowUp':
      return shift ? { kind: 'tilt', steps: 1 } : { kind: 'pan', right: 0, forward: 1 };
    case 'ArrowDown':
      return shift ? { kind: 'tilt', steps: -1 } : { kind: 'pan', right: 0, forward: -1 };
    case 'ArrowLeft':
      return shift ? { kind: 'turn', steps: -1 } : { kind: 'pan', right: -1, forward: 0 };
    case 'ArrowRight':
      return shift ? { kind: 'turn', steps: 1 } : { kind: 'pan', right: 1, forward: 0 };
    // '=' is unshifted '+' on most layouts; the numpad sends '+' and '-'.
    case '+':
    case '=':
      return { kind: 'zoom', steps: 1 };
    case '-':
    case '_':
      return { kind: 'zoom', steps: -1 };
    case 'Home':
      return { kind: 'reset' };
    default:
      return null;
  }
}

/** Degrees of arc one arrow press pans at this altitude and vertical field of view. */
export function keyPanDegrees(altitude: number, fovDeg: number): number {
  const groundSpan = 2 * altitude * Math.tan((fovDeg * Math.PI) / 360);
  return Math.min(KEY_PAN_MAX_DEG, ((KEY_PAN_FRACTION * groundSpan) / WGS84_A) * (180 / Math.PI));
}

/** Heading wrapped into [-pi, pi). */
export function wrapHeading(heading: number): number {
  const turn = 2 * Math.PI;
  return ((((heading + Math.PI) % turn) + turn) % turn) - Math.PI;
}

export interface OrbitKeyView {
  lon: number;
  lat: number;
  altitude: number;
  /** Radians from straight down (0) toward the horizon. */
  tilt: number;
  /** Radians, clockwise from north. */
  heading: number;
}

/** The view after one key action. Lat is clamped short of the poles, lon wraps. */
export function applyOrbitKey(view: OrbitKeyView, action: OrbitKeyAction, fovDeg: number): OrbitKeyView {
  const { lon, lat, altitude, tilt, heading } = view;
  switch (action.kind) {
    case 'zoom': {
      const next = altitude * KEY_ZOOM_FACTOR ** -action.steps;
      return { lon, lat, tilt, heading, altitude: Math.min(ORBIT_MAX_ALT, Math.max(ORBIT_MIN_ALT, next)) };
    }
    case 'tilt':
      return { lon, lat, altitude, heading, tilt: Math.min(ORBIT_MAX_TILT, Math.max(0, tilt + action.steps * KEY_TILT_STEP)) };
    case 'turn':
      return { lon, lat, altitude, tilt, heading: wrapHeading(heading + action.steps * KEY_TURN_STEP) };
    case 'reset':
      return { lon, lat, altitude, tilt: 0, heading: 0 };
    case 'pan':
      break;
  }
  const deg = keyPanDegrees(altitude, fovDeg);
  const ch = Math.cos(heading);
  const sh = Math.sin(heading);
  // forward = north·cos h + east·sin h; right = east·cos h − north·sin h.
  const east = action.right * ch + action.forward * sh;
  const north = action.forward * ch - action.right * sh;
  const nextLat = Math.min(89.9, Math.max(-89.9, lat + north * deg));
  const cosLat = Math.max(0.05, Math.cos((nextLat * Math.PI) / 180));
  let nextLon = lon + (east * deg) / cosLat;
  // Wrap only when needed, so a pure north/south press leaves lon exactly as it was.
  if (nextLon < -180 || nextLon >= 180) nextLon = ((((nextLon + 180) % 360) + 360) % 360) - 180;
  return { lon: nextLon, lat: nextLat, altitude, tilt, heading };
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
 * True when the globe may take this key: the globe itself has focus (SC 2.1.4,
 * active only on focus). Anything else, including an unfocused page (`target`
 * is the body), keeps its keys.
 */
export function globeOwnsKey(ev: KeyEventLike, globe: unknown): boolean {
  if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.isComposing || ev.defaultPrevented) return false;
  return ev.target === globe;
}
