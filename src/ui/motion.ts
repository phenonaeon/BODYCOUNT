// Presentation mode: how a site is shown, given the viewer's in-app choice and
// the OS `prefers-reduced-motion` setting (M2; todo: "reduced-motion mode
// (static settled pile or ring + the count)", Q3 "show as number").
//
//   animated  full witness sequence: emission, pile, transfer, ring, pulses.
//   still     reduced motion: the settled pile or ring as a still frame, plus
//             the count. No emission, no camera flights, no pulse or quiver.
//   number    show as number: the count and range as text, no bodies.
//
// An explicit in-app choice wins over the OS setting; "auto" follows it.
// Pure module (no DOM); controls.ts holds the matchMedia wiring.

export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export const PRESENTATION_MODES = ['animated', 'still', 'number'] as const;
export type PresentationMode = (typeof PRESENTATION_MODES)[number];

export const PRESENTATION_CHOICES = ['auto', 'animated', 'still', 'number'] as const;
export type PresentationChoice = (typeof PRESENTATION_CHOICES)[number];

export function resolvePresentation(choice: PresentationChoice, prefersReducedMotion: boolean): PresentationMode {
  if (choice !== 'auto') return choice;
  return prefersReducedMotion ? 'still' : 'animated';
}

/** Parses a stored or URL value; anything unrecognised is "auto", never an error. */
export function parsePresentationChoice(raw: string | null | undefined): PresentationChoice {
  const v = raw?.trim().toLowerCase() ?? '';
  return (PRESENTATION_CHOICES as readonly string[]).includes(v) ? (v as PresentationChoice) : 'auto';
}

/** What a scene may move in each mode. Scenes read this rather than the mode. */
export interface MotionBudget {
  /** Bodies emitted and simulated; false = draw the settled state. */
  simulate: boolean;
  /** Tombstone pulse (count) and quiver (D-020 unknown). */
  markerMotion: boolean;
  /** Animated camera moves; false = cut directly to the destination view. */
  cameraFlights: boolean;
  /** Draw bodies at all (false in number mode). */
  drawBodies: boolean;
  /** Show the count and range as text alongside or instead of the scene. */
  showNumber: boolean;
}

export function motionBudget(mode: PresentationMode): MotionBudget {
  switch (mode) {
    case 'animated':
      return { simulate: true, markerMotion: true, cameraFlights: true, drawBodies: true, showNumber: false };
    case 'still':
      return { simulate: false, markerMotion: false, cameraFlights: false, drawBodies: true, showNumber: true };
    case 'number':
      return { simulate: false, markerMotion: false, cameraFlights: false, drawBodies: false, showNumber: true };
  }
}

/** The "show as number" toggle: on → number; off → back to following the OS. */
export function toggleNumber(choice: PresentationChoice): PresentationChoice {
  return choice === 'number' ? 'auto' : 'number';
}
