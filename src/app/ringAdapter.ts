// The ring in the app (todo M1.6, M1 exit): ringPlan.ts decides, ringLayer.ts
// draws, legend.ts words it. Created lazily: the plane is fixed by the first
// committed event that has a count (ring-design note). The legend panel is
// plain DOM, as the ring bench's.

import type { PerspectiveCamera, Scene, Vector3 } from 'three';
import type { EventRecord } from '../data/parse.ts';
import { buildLegend, COUNT_NOT_ESTABLISHED, type Legend } from '../scenes/ring/legend.ts';
import type { RingLayout } from '../scenes/ring/ring.ts';
import { createRingLayer, type RingLayer } from '../scenes/ring/ringLayer.ts';
import { el } from '../ui/dom.ts';
import { TRANSFER_TIME_SCALE, planCommit, ringLayoutFor, type RingCommit, type TransferConfig } from './ringPlan.ts';

export interface RingAdapter {
  /** Commits the journey's ringed list (its last id is the new one). */
  commit: (ringed: readonly string[], withFlights: boolean) => void;
  /** Per frame. Returns true once, on the frame the last transfer flight hands off. */
  update: (camera: PerspectiveCamera, eye: Vector3, viewportHeight: number, wallDt: number) => boolean;
  /** Bodies are still on their way up (ring time is running fast). */
  readonly transferring: boolean;
  readonly time: number;
  readonly layout: RingLayout | null;
  readonly last: RingCommit | null;
  legend: () => Legend | null;
  setVisible: (visible: boolean) => void;
  stats: () => { total: number; contributions: number; unknown: number; flights: number; handoff: number | null; drawn: number; unit: number; time: number };
}

export function createRingAdapter(scene: Scene, events: readonly EventRecord[], panel: HTMLElement, plane: 'site' | 'equator', transfer: Partial<TransferConfig>): RingAdapter {
  let layout: RingLayout | null = null;
  let layer: RingLayer | null = null;
  let last: RingCommit | null = null;
  let ringed: readonly string[] = [];
  let t = 0;
  let handoff: number | null = null;
  let legendUnit = -1;
  let visible = true;

  const renderLegend = (): void => {
    const legend = layout && last ? buildLegend(last.alloc, layout, layer?.unit ?? 1) : null;
    legendUnit = layer?.unit ?? 1;
    const unknownIds = ringed.filter((id) => !last?.alloc.contributions.some((c) => c.id === id));
    const nodes: HTMLElement[] = [el('h2', 'The ring')];
    if (legend) {
      nodes.push(el('p', legend.headline), el('p', `${legend.unitText} at this zoom`));
      if (legend.rows.length > 0) {
        const rows = el('ol');
        for (const r of legend.rows) rows.appendChild(el('li', `${r.name}: ${r.countText} (${r.arcText})`));
        nodes.push(rows);
      }
    }
    const unknown = legend ? legend.unknown.map((u) => `${u.name}: ${u.text}`) :
      unknownIds.map((id) => `${events.find((e) => e.id === id)?.name ?? id}: ${COUNT_NOT_ESTABLISHED}`);
    if (unknown.length > 0) {
      nodes.push(el('h3', 'Visited, count not established'));
      const ul = el('ul');
      for (const u of unknown) ul.appendChild(el('li', u));
      nodes.push(ul);
    }
    panel.replaceChildren(...nodes);
    panel.hidden = !visible || ringed.length === 0;
  };

  return {
    get transferring() {
      return handoff !== null;
    },
    get time() {
      return t;
    },
    get layout() {
      return layout;
    },
    get last() {
      return last;
    },
    commit: (ids, withFlights) => {
      ringed = [...ids];
      if (!layout) {
        layout = ringLayoutFor(events, ringed, plane);
        if (layout) {
          layer = createRingLayer(layout);
          scene.add(...layer.meshes);
        }
      }
      if (!layout || !layer) {
        last = null;
        renderLegend();
        return;
      }
      last = planCommit(layout, events, ringed, t, withFlights, transfer);
      layer.setFlights(last.flights);
      handoff = last.handoff;
      layer.setTotal(handoff !== null ? last.settledBefore : last.alloc.total);
      renderLegend();
    },
    update: (camera, eye, viewportHeight, wallDt) => {
      t += wallDt * (handoff !== null ? TRANSFER_TIME_SCALE : 1);
      let done = false;
      if (handoff !== null && t >= handoff && last && layer) {
        layer.setTotal(last.alloc.total);
        handoff = null;
        done = true;
        renderLegend();
      }
      if (layer) {
        layer.update(camera, eye, viewportHeight, t);
        if (layer.unit !== legendUnit) renderLegend();
      }
      return done;
    },
    legend: () => (layout && last ? buildLegend(last.alloc, layout, layer?.unit ?? 1) : null),
    setVisible: (v) => {
      visible = v;
      if (layer) for (const m of layer.meshes) m.visible = v;
      panel.hidden = !visible || ringed.length === 0;
    },
    stats: () => ({
      total: last?.alloc.total ?? 0,
      contributions: last?.alloc.contributions.length ?? 0,
      unknown: last?.alloc.unknown.length ?? ringed.length,
      flights: last?.flights.length ?? 0,
      handoff: last?.handoff ?? null,
      drawn: layer?.drawn ?? 0,
      unit: layer?.unit ?? 1,
      time: t,
    }),
  };
}
