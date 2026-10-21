// Minimal orbital controller over a floating origin: the view is (lat, lon,
// altitude) above the WGS84 ellipsoid, looking at the sub-camera point. Drag
// rotates (scaled by altitude so the ground tracks the pointer roughly), the
// wheel steps altitude geometrically. This is our side of the M1.3 spike
// against 3d-tiles-renderer's GlobeControls; ground-level look-around and the
// Bezier transitions (ARCHITECTURE: camera) come later.

import { Vector3, type PerspectiveCamera } from 'three';
import { WGS84_A, geodeticToEcef, type Vec3d } from '../data/ecef.ts';
import type { FloatingOrigin } from './floatingOrigin.ts';

export interface GlobeOrbitOptions {
  lat?: number;
  lon?: number;
  altitude?: number;
  minAltitude?: number;
  maxAltitude?: number;
}

export class GlobeOrbit {
  lat: number;
  lon: number;
  altitude: number;
  readonly minAltitude: number;
  readonly maxAltitude: number;
  private readonly target: Vec3d = [0, 0, 0];
  private readonly look = new Vector3();

  constructor(
    private readonly camera: PerspectiveCamera,
    private readonly origin: FloatingOrigin,
    element: HTMLElement,
    options: GlobeOrbitOptions = {},
  ) {
    this.lat = options.lat ?? 20;
    this.lon = options.lon ?? 78;
    this.altitude = options.altitude ?? 2.2e7;
    this.minAltitude = options.minAltitude ?? 5e4;
    this.maxAltitude = options.maxAltitude ?? 6e7;

    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    element.addEventListener('pointerdown', (e) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      element.setPointerCapture(e.pointerId);
    });
    element.addEventListener('pointerup', (e) => {
      dragging = false;
      element.releasePointerCapture(e.pointerId);
    });
    element.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      // Degrees per pixel ~ visible arc / viewport height.
      const degPerPx = (this.camera.fov * Math.min(this.altitude / WGS84_A, 1)) / element.clientHeight;
      this.lon -= (e.clientX - lastX) * degPerPx;
      this.lat = Math.min(89, Math.max(-89, this.lat + (e.clientY - lastY) * degPerPx));
      this.lon = ((this.lon + 540) % 360) - 180;
      lastX = e.clientX;
      lastY = e.clientY;
    });
    element.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.altitude = Math.min(this.maxAltitude, Math.max(this.minAltitude, this.altitude * Math.exp(e.deltaY * 0.0015)));
      },
      { passive: false },
    );
  }

  /** Writes the camera's ECEF into the floating origin and aims the (origin-fixed) camera. */
  update(): void {
    geodeticToEcef(this.lat, this.lon, this.altitude, this.origin.camera);
    geodeticToEcef(this.lat, this.lon, 0, this.target);
    const [cx, cy, cz] = this.origin.camera;
    this.look.set(this.target[0] - cx, this.target[1] - cy, this.target[2] - cz);
    // Screen-up is local north (lookAt projects the pole off the view direction;
    // lat is clamped short of the poles so the two never align).
    this.camera.position.set(0, 0, 0);
    this.camera.up.set(0, 0, 1);
    this.camera.lookAt(this.look);
  }
}
