// The earth layer as one scene module (todo M1.3/M1.4, M1 exit): the earth
// bench's setup (src/dev/earth/main.ts, which stays as the regression bench)
// packaged for the app. The toon globe, the analytic atmosphere, coast and
// border ink lines, tombstones and accomplices, harm extents, accomplice arcs
// (faint always, bright for the lit event; D-011), approach lighting and the
// click pick. Lights and the camera are the app's.
//
// Where things live (D-015):
//   - globe: under FloatingOrigin.world (chunk-local geometry);
//   - lines, extents, arcs: under an overlay world root (the ink pipeline's
//     overlay scene: already ink, never outlined again);
//   - markers: the scene root (eye-relative instances, written in doubles).

import type { Group, PerspectiveCamera, Scene, Vector3 } from 'three';
import type { FloatingOrigin } from '../../camera/floatingOrigin.ts';
import type { EarthData } from '../../data/earth/load.ts';
import type { EventRecord } from '../../data/parse.ts';
import { createAtmosphere, type Atmosphere } from './atmosphere.ts';
import { createExtentLayer, type ExtentLayer } from './extentLayer.ts';
import { buildExtents } from './extents.ts';
import { createGlobe, type Globe } from './globe.ts';
import { createLineLayer, createSurfaceLines, lineMaterial, type LineLayer } from './lines.ts';
import { createMarkerLayer, projectMarkers, type MarkerLayer } from './markers.ts';
import { accompliceArcs, approachedEvent } from './placement.ts';

export interface EarthScene {
  readonly globe: Globe;
  readonly atmosphere: Atmosphere;
  readonly markers: MarkerLayer;
  readonly extents: ExtentLayer;
  readonly lines: LineLayer;
  /** The event lit now (markers, extent, bright arcs), by corpus index. */
  readonly lit: number | null;
  /** Lights one event (null: none). */
  light: (event: number | null) => void;
  /** Per frame, before rendering. `cullEye` defaults to the eye (an eye at the planet's centre disables culling). */
  update: (frame: EarthFrame) => void;
  /** The primary the eye is approaching (D-011 approach lighting), sticky between enter and exit radii. */
  approach: (eye: Vector3) => number | null;
  /** Nearest visible marker's event within `radius` canvas px of (x, y), or null. */
  pick: (x: number, y: number, radius: number, camera: PerspectiveCamera, eye: Vector3, width: number, height: number) => number | null;
  setMarkersVisible: (visible: boolean) => void;
}

export interface EarthFrame {
  camera: PerspectiveCamera;
  eye: Vector3;
  altitude: number;
  sunDirection: Vector3;
  viewportHeight: number;
  markerTime: number;
  markerMotion: boolean;
  cullEye?: { x: number; y: number; z: number };
}

/**
 * Builds the layer and adds it: the background node and the globe to `scene`
 * (globe under `origin.world`), markers to the scene root, lines, extents and
 * arcs under `overlayWorld` (a FloatingOrigin root in the ink overlay scene).
 */
export function createEarthScene(
  data: EarthData,
  events: readonly EventRecord[],
  scene: Scene,
  origin: FloatingOrigin,
  overlayWorld: Group,
): EarthScene {
  const atmosphere = createAtmosphere();
  scene.backgroundNode = atmosphere.node;
  const globe = createGlobe(data.coastSdf);
  origin.world.add(globe.group);

  const lines = createSurfaceLines(data);
  overlayWorld.add(lines.group);

  const markers = createMarkerLayer(events);
  scene.add(...markers.meshes);

  // Harm extents: faint everywhere, bright for the lit event. Added before the arcs so arcs win ties.
  const extentData = buildExtents(events);
  const extents = createExtentLayer(extentData);
  overlayWorld.add(extents.group);
  const extentErrors = extentData.flatMap((x) => x.issues.filter((i) => i.level === 'error').map((i) => `${x.id}: ${i.message}`));
  if (extentErrors.length > 0) console.warn(`[EARTH] extent errors:\n${extentErrors.join('\n')}`);

  // Accomplice arcs (D-011): faint by colour, not width (a sub-pixel line dashes).
  const arcMaterial = lineMaterial({ color: 0x4a2622, width: 1.0 });
  const arcSet = [{ lines: accompliceArcs(markers.markers), material: arcMaterial }];
  const arcs = createLineLayer({ coarse: arcSet, fine: arcSet }, { name: 'accomplice-arcs' });
  overlayWorld.add(arcs.group);
  const litArcMaterial = lineMaterial({ color: 0xe0473c, width: 2.2 });
  let litArcs: LineLayer | null = null;
  let lit: number | null = null;
  let approached: number | null = null;

  const light = (event: number | null): void => {
    if (event === lit) return;
    lit = event;
    markers.select(event);
    extents.light(event);
    if (litArcs) {
      overlayWorld.remove(litArcs.group);
      litArcs.dispose();
    }
    litArcs = null;
    if (event === null) return;
    const l = accompliceArcs(markers.markers, (m) => m.event === event);
    if (l.lineCount > 0) {
      const set = [{ lines: l, material: litArcMaterial }];
      litArcs = createLineLayer({ coarse: set, fine: set }, { name: 'lit-arcs' });
      overlayWorld.add(litArcs.group);
    }
  };

  return {
    globe,
    atmosphere,
    markers,
    extents,
    lines,
    get lit() {
      return lit;
    },
    light,
    update: (f) => {
      const cull = f.cullEye ?? f.eye;
      atmosphere.update(f.eye, f.sunDirection);
      lines.update(f.altitude, cull);
      arcs.update(f.altitude, cull);
      extents.update(f.altitude, cull);
      litArcs?.update(f.altitude, cull);
      globe.update(cull);
      markers.update(f.camera, f.eye, f.viewportHeight, f.markerTime, f.markerMotion);
    },
    approach: (eye) => {
      approached = approachedEvent(markers.markers, [eye.x, eye.y, eye.z], approached);
      return approached;
    },
    pick: (x, y, radius, camera, eye, width, height) => {
      let best: number | null = null;
      let bestD = radius;
      projectMarkers(markers.markers, camera, eye, width, height).forEach((p, i) => {
        if (!p) return;
        const d = Math.hypot(p.x - x, p.y - y);
        const m = markers.markers[i];
        if (d < bestD && m) {
          bestD = d;
          best = m.event;
        }
      });
      return best;
    },
    setMarkersVisible: (visible) => {
      for (const m of markers.meshes) m.visible = visible;
    },
  };
}
