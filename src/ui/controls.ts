// Content note + persistent controls (M2 journalism surface, Q3: "a short,
// factual, non-blocking content note, and persistent pause/exit/'show as
// number'"). Plain DOM, native buttons, no framework. Not wired into any scene
// yet; scenes own playback and call into this through callbacks.
//
// Accessibility (WCAG 2.2 AA):
//   - Content note: a labelled <aside> placed first in the parent so it is met
//     first in reading order. It never blocks, never traps focus, never times
//     out (SC 2.2.1); a Dismiss button removes it.
//   - Control bar: a labelled group of native <button>s, each a normal tab
//     stop (SC 2.1.1). No single-key shortcuts, so nothing fires by accident
//     under speech input (SC 2.1.4).
//   - Pause / Play: the label changes with the state. Pausing is the SC 2.2.2
//     mechanism for the moving witness sequence and ring.
//   - Show as number: a toggle button (aria-pressed).
//   - Sound (optional, `sound`): a toggle button (aria-pressed), off by
//     default. Its click is the user gesture that may start audio (no
//     autoplay); the handler runs synchronously inside it. It also controls
//     audio that plays for more than 3 s (SC 1.4.2).
//   - State changes are announced through a polite status region (SC 4.1.3).
//   - prefers-reduced-motion is followed live (matchMedia change events)
//     through the pure resolver in motion.ts; an explicit in-app choice wins.
//   - Targets are at least 24×24 px and focus is visible (dom.ts; SC 2.5.8,
//     2.4.7). The bar is fixed at the bottom-left; scenes must not cover it
//     (SC 2.4.11).
//
// Wiring (for the scene owners):
//
//   import { mountJournalismControls } from '../ui/controls.ts';
//   const controls = mountJournalismControls(document.body, {
//     onPauseChange: (paused) => witness.setPaused(paused),
//     onExit: () => router.toGlobe(),
//     onPresentationChange: (mode) => scene.applyMotionBudget(motionBudget(mode)),
//   });
//   // Read the mode once at start: controls.state.mode.
//   // When the scene pauses itself (e.g. tab hidden), call controls.setPaused(true).
//   // On teardown: controls.destroy().
//
//   Sound (M2 audio, src/audio): pass `sound` to add the toggle. The page owns
//   the choice and its persistence through src/audio's switch:
//     const sound = createSoundSwitch(audio, { initial: initialSoundChoice(params).choice, gestureTarget: window });
//     mountJournalismControls(document.body, { ..., sound: { initial: sound.choice === 'on', onChange: (on) => sound.set(on) } });

import { CONTENT_NOTE } from '../data/methodology.ts';
import { el, ensureUiStyles, uid } from './dom.ts';
import {
  REDUCED_MOTION_QUERY,
  resolvePresentation,
  toggleNumber,
  type PresentationChoice,
  type PresentationMode,
} from './motion.ts';

export interface ControlsOptions {
  onPauseChange: (paused: boolean) => void;
  onExit: () => void;
  /** Called with the effective mode on mount and whenever it changes. */
  onPresentationChange: (mode: PresentationMode) => void;
  /** The content note's wording. Defaults to the TODO-USER placeholder. */
  contentNote?: string;
  /** Start with the content note shown (default true). */
  showContentNote?: boolean;
  initialChoice?: PresentationChoice;
  initialPaused?: boolean;
  /** Label for the exit button (default "Exit"). */
  exitLabel?: string;
  /** Adds a Sound toggle. `onChange` runs inside the click (a user gesture: start audio there). */
  sound?: {
    initial: boolean;
    onChange: (on: boolean) => void;
  };
}

export interface ControlsState {
  paused: boolean;
  choice: PresentationChoice;
  prefersReducedMotion: boolean;
  mode: PresentationMode;
  /** The Sound toggle's state (false when there is no toggle). */
  sound: boolean;
}

export interface ControlsHandle {
  readonly element: HTMLElement;
  readonly state: Readonly<ControlsState>;
  setPaused: (paused: boolean) => void;
  setChoice: (choice: PresentationChoice) => void;
  /** Sets the Sound toggle as the viewer would (calls `sound.onChange`). Call only from a user gesture when turning on. */
  setSound: (on: boolean) => void;
  dismissContentNote: () => void;
  destroy: () => void;
}

/** Live prefers-reduced-motion. Returns the current value and an unsubscribe. */
export function watchReducedMotion(win: Window, onChange: (reduced: boolean) => void): { reduced: boolean; stop: () => void } {
  const mql = typeof win.matchMedia === 'function' ? win.matchMedia(REDUCED_MOTION_QUERY) : null;
  if (mql === null) return { reduced: false, stop: () => undefined };
  const listener = (ev: MediaQueryListEvent): void => {
    onChange(ev.matches);
  };
  mql.addEventListener('change', listener);
  return { reduced: mql.matches, stop: () => mql.removeEventListener('change', listener) };
}

const MODE_ANNOUNCEMENT: Record<PresentationMode, string> = {
  animated: 'Showing the animated sequence.',
  still: 'Reduced motion: showing a still view and the count.',
  number: 'Showing as number.',
};

export function mountJournalismControls(parent: HTMLElement, opts: ControlsOptions): ControlsHandle {
  const doc = parent.ownerDocument;
  ensureUiStyles(doc);
  const win = doc.defaultView;

  const root = el('div', undefined, 'bc-journalism');

  // Content note: first in reading order, non-blocking.
  let note: HTMLElement | null = null;
  if (opts.showContentNote ?? true) {
    const noteId = uid('bc-content-note');
    note = el('aside', undefined, 'bc-content-note');
    note.setAttribute('aria-labelledby', noteId);
    const label = el('h2', 'Content note', 'bc-sr-only');
    label.id = noteId;
    const text = opts.contentNote ?? CONTENT_NOTE;
    const body = el('p', text);
    if (opts.contentNote === undefined) body.className = 'bc-todo-user';
    const dismiss = el('button', 'Dismiss content note');
    dismiss.type = 'button';
    dismiss.addEventListener('click', () => {
      handle.dismissContentNote();
    });
    note.append(label, body, dismiss);
    root.appendChild(note);
  }

  const bar = el('div', undefined, 'bc-controls');
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Playback controls');

  const pause = el('button');
  pause.type = 'button';
  const exit = el('button', opts.exitLabel ?? 'Exit');
  exit.type = 'button';
  const number = el('button', 'Show as number');
  number.type = 'button';
  // A toggle keeps its name; aria-pressed (and the pressed style) carries the state.
  const sound = opts.sound ? el('button', 'Sound') : null;
  if (sound) sound.type = 'button';
  bar.append(pause, number, ...(sound ? [sound] : []), exit);

  const status = el('div', undefined, 'bc-sr-only');
  status.setAttribute('role', 'status');
  root.append(bar, status);
  parent.prepend(root);

  const state: ControlsState = {
    paused: opts.initialPaused ?? false,
    choice: opts.initialChoice ?? 'auto',
    prefersReducedMotion: false,
    mode: 'animated',
    sound: opts.sound?.initial ?? false,
  };

  const announce = (msg: string): void => {
    // Clear first so a repeated message is announced again.
    status.textContent = '';
    win?.setTimeout(() => {
      status.textContent = msg;
    }, 50);
  };

  const paint = (): void => {
    pause.textContent = state.paused ? 'Play' : 'Pause';
    number.setAttribute('aria-pressed', state.mode === 'number' ? 'true' : 'false');
    sound?.setAttribute('aria-pressed', state.sound ? 'true' : 'false');
  };

  const applyMode = (announceChange: boolean): void => {
    const next = resolvePresentation(state.choice, state.prefersReducedMotion);
    const changed = next !== state.mode;
    state.mode = next;
    paint();
    if (changed || !announceChange) opts.onPresentationChange(next);
    if (changed && announceChange) announce(MODE_ANNOUNCEMENT[next]);
  };

  const motion = win ? watchReducedMotion(win, (reduced) => {
    state.prefersReducedMotion = reduced;
    applyMode(true);
  }) : { reduced: false, stop: () => undefined };
  state.prefersReducedMotion = motion.reduced;

  const handle: ControlsHandle = {
    element: root,
    state,
    setPaused: (paused) => {
      if (paused === state.paused) return;
      state.paused = paused;
      paint();
      opts.onPauseChange(paused);
      announce(paused ? 'Paused.' : 'Playing.');
    },
    setChoice: (choice) => {
      if (choice === state.choice) return;
      state.choice = choice;
      applyMode(true);
    },
    setSound: (on) => {
      if (!opts.sound || on === state.sound) return;
      state.sound = on;
      paint();
      opts.sound.onChange(on);
      announce(on ? 'Sound on.' : 'Sound off.');
    },
    dismissContentNote: () => {
      if (!note) return;
      const hadFocus = note.contains(doc.activeElement);
      note.remove();
      note = null;
      // Keep keyboard users in place: move to the first control, not to <body>.
      if (hadFocus) pause.focus();
    },
    destroy: () => {
      motion.stop();
      root.remove();
    },
  };

  pause.addEventListener('click', () => {
    handle.setPaused(!state.paused);
  });
  number.addEventListener('click', () => {
    handle.setChoice(toggleNumber(state.choice));
  });
  sound?.addEventListener('click', () => {
    handle.setSound(!state.sound);
  });
  exit.addEventListener('click', () => {
    opts.onExit();
  });

  // Initial mode: tell the scene once, without announcing.
  applyMode(false);
  return handle;
}
