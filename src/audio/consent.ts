// The viewer's sound choice: parsing, persistence and the on/off switch every
// page wires to its Sound toggle (D-016; audio-design note, "Consent and comfort").
// No AudioContext here: the switch drives a BodycountAudio (index.ts) through
// the three calls it needs, so node can test it with a fake.
//
// THE RULES
// - Default off. Anything stored or passed that is not 'on' is 'off'.
// - A stored 'on' still needs a gesture: the switch arms a one-shot listener
//   for the first pointerdown or keydown on the page and starts sound there.
// - `?sound=1` / `?sound=0` override the stored choice for one visit (never
//   saved). An unattended run (`?auto=1`) is silent unless `?sound=1`, and
//   only then may a page start sound without a gesture (`autostart`).
// - Only the viewer's own toggle saves the choice.
// - Holds (pause, a presentation rule) mute without changing the choice.

/** The viewer's sound setting. Default (and anything unrecognised) is 'off'. */
export type SoundChoice = 'off' | 'on';
export const SOUND_STORAGE_KEY = 'bodycount.sound';

export function parseSoundChoice(raw: string | null | undefined): SoundChoice {
  return raw?.trim().toLowerCase() === 'on' ? 'on' : 'off';
}

/** The slice of Web Storage the preference uses. */
export interface PreferenceStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** localStorage when the page may use it; null when blocked (privacy modes, sandboxed frames) or absent (node). */
export function defaultPreferenceStore(): PreferenceStore | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadSoundChoice(store: PreferenceStore | null = defaultPreferenceStore()): SoundChoice {
  try {
    return parseSoundChoice(store?.getItem(SOUND_STORAGE_KEY));
  } catch {
    return 'off';
  }
}

export function saveSoundChoice(choice: SoundChoice, store: PreferenceStore | null = defaultPreferenceStore()): void {
  try {
    store?.setItem(SOUND_STORAGE_KEY, choice);
  } catch {
    // Storage full or blocked: the choice holds for this visit only.
  }
}

export interface InitialSound {
  readonly choice: SoundChoice;
  /** Start without a gesture: only an unattended run that asked for sound (`?auto=1&sound=1`). */
  readonly autostart: boolean;
}

/** A page's starting choice from its URL and the stored preference (rules above). */
export function initialSoundChoice(params: URLSearchParams, store: PreferenceStore | null = defaultPreferenceStore()): InitialSound {
  const raw = params.get('sound')?.trim().toLowerCase();
  const asked = raw === '1' || raw === 'on' ? 'on' : raw === '0' || raw === 'off' ? 'off' : null;
  const auto = params.get('auto') === '1';
  if (auto) return { choice: asked ?? 'off', autostart: asked === 'on' };
  return { choice: asked ?? loadSoundChoice(store), autostart: false };
}

/** What the switch drives (BodycountAudio has all three). */
export interface SoundTarget {
  resume(): Promise<boolean>;
  setMuted(muted: boolean): void;
}

export interface SoundSwitchOptions {
  readonly initial: SoundChoice;
  /** Where toggles are saved; null: never saved. Default: localStorage. */
  readonly store?: PreferenceStore | null;
  /** The first pointerdown or keydown here starts a stored 'on' (normally `window`). */
  readonly gestureTarget?: EventTarget | null;
  /** After every change of choice (to repaint a toggle). */
  readonly onChange?: (choice: SoundChoice) => void;
}

export interface SoundSwitch {
  readonly choice: SoundChoice;
  /** True while sound is wanted and nothing holds it silent. */
  readonly audible: boolean;
  /** The viewer's toggle. Call from inside the click or key handler: turning on starts the AudioContext. */
  set(on: boolean): void;
  /** Mutes for a reason other than the choice ('paused', 'presentation'); audible again when no hold remains. */
  hold(reason: string, held: boolean): void;
  dispose(): void;
}

const GESTURES = ['pointerdown', 'keydown'] as const;

export function createSoundSwitch(audio: SoundTarget, options: SoundSwitchOptions): SoundSwitch {
  const store = options.store === undefined ? defaultPreferenceStore() : options.store;
  let choice = options.initial;
  const holds = new Set<string>();
  const target = options.gestureTarget ?? null;
  let armed = false;

  const audible = (): boolean => choice === 'on' && holds.size === 0;
  const apply = (): void => {
    audio.setMuted(!audible());
  };
  const start = (): void => {
    apply();
    void audio.resume();
  };
  const disarm = (): void => {
    if (!armed || target === null) return;
    armed = false;
    for (const type of GESTURES) target.removeEventListener(type, onGesture, true);
  };
  // Capture phase, so it runs before (and regardless of) the handler of whatever was pressed.
  function onGesture(): void {
    // Once only, even where removing a capture listener mid-dispatch is unreliable (node's EventTarget).
    if (!armed) return;
    disarm();
    if (choice === 'on') start();
  }

  apply();
  if (choice === 'on' && target !== null) {
    armed = true;
    for (const type of GESTURES) target.addEventListener(type, onGesture, true);
  }

  return {
    get choice() {
      return choice;
    },
    get audible() {
      return audible();
    },
    set(on: boolean): void {
      disarm();
      choice = on ? 'on' : 'off';
      saveSoundChoice(choice, store);
      if (on) start();
      else apply();
      options.onChange?.(choice);
    },
    hold(reason: string, held: boolean): void {
      if (held) holds.add(reason);
      else holds.delete(reason);
      apply();
    },
    dispose(): void {
      disarm();
    },
  };
}
