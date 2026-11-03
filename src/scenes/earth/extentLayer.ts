// Harm extents on the globe (todo M1.4): polygon outlines and polyline paths
// in the ink-line grammar (D-013, D-018), through the same line layer as the
// coasts and accomplice arcs. Geometry comes from extents.ts (pure, node-tested).
//
// Like the accomplice arcs (D-011 spirit), extents are always drawn and cannot
// be switched off: faint everywhere, bright for the lit event (clicked or
// approached). Two layers whatever the corpus size: one faint, one lit.

import { Group } from 'three';
import { extentPolylines, type Extent } from './extents.ts';
import { createLineLayer, lineMaterial, type LineLayer, type LineStyle } from './lines.ts';

/**
 * Harm red family, matched to the accomplice arcs: faint by colour, not width
 * (a sub-pixel line rasterizes into dashes), lit like a lit arc.
 */
export const EXTENT_STYLES = {
  faint: { color: 0x5a2721, width: 1.0 },
  lit: { color: 0xe0473c, width: 2.0 },
} as const satisfies Record<string, LineStyle>;

export interface ExtentLayer {
  /** Add to the overlay's floating-origin root. */
  readonly group: Group;
  /** Brightens one event's extent (event index); null dims all. */
  light: (event: number | null) => void;
  update: (altitude: number, eye: { x: number; y: number; z: number }) => void;
  readonly stats: {
    extents: number;
    lines: number;
    points: number;
    segments: { coarse: number; fine: number };
    lit: { event: number | null; lines: number };
  };
}

export function createExtentLayer(extents: readonly Extent[]): ExtentLayer {
  const group = new Group();
  group.name = 'harm-extents';

  const all = extentPolylines(extents);
  const faintSet = [{ lines: all, material: lineMaterial(EXTENT_STYLES.faint) }];
  const faint = createLineLayer({ coarse: faintSet, fine: faintSet }, { name: 'extents' });
  group.add(faint.group);

  const litMaterial = lineMaterial(EXTENT_STYLES.lit);
  let lit: LineLayer | null = null;
  const stats: ExtentLayer['stats'] = {
    extents: extents.length,
    lines: all.lineCount,
    points: all.pointCount,
    segments: faint.stats.segments,
    lit: { event: null, lines: 0 },
  };

  return {
    group,
    light: (event) => {
      if (event === stats.lit.event) return;
      if (lit) {
        group.remove(lit.group);
        lit.dispose();
      }
      lit = null;
      stats.lit = { event, lines: 0 };
      if (event === null) return;
      const lines = extentPolylines(extents, (e) => e.event === event);
      if (lines.lineCount === 0) return;
      const set = [{ lines, material: litMaterial }];
      lit = createLineLayer({ coarse: set, fine: set }, { name: 'lit-extents' });
      group.add(lit.group);
      stats.lit.lines = lines.lineCount;
    },
    update: (altitude, eye) => {
      faint.update(altitude, eye);
      lit?.update(altitude, eye);
    },
    stats,
  };
}
