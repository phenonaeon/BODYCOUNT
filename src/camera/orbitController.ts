// Minimal geodetic orbit controller (todo M1.3f). State is lon/lat/altitude
// plus a tilt from nadir, all in doubles, so it never loses precision at
// either end. It writes the floating origin's eye and the camera's rotation.
// Drag pans the ground point (rate scales with altitude), wheel zooms
// exponentially, and right-drag or shift-drag tilts toward the horizon.
// Keyboard (M2 accessibility): `key()` applies arrow pans and +/- zoom through
// the pure rules in orbitKeys.ts; the page decides when the globe owns a key
// (`globeOwnsKey`). The `GlobeControls` spike (todo M1.3) is measured against
// this.

import { Matrix4, Vector3, type PerspectiveCamera } from 'three';
import { enuBasis, geodeticToWorld, WGS84_A } from './geodesy.ts';
import type { FloatingOrigin } from './floatingOrigin.ts';
import { applyOrbitKey, ORBIT_MAX_ALT, ORBIT_MIN_ALT, orbitKeyAction } from './orbitKeys.ts';

export interface OrbitState {
  lon: number;
  lat: number;
  /** Metres above the ellipsoid. */
  altitude: number;
  /** Radians from straight down (0) toward the horizon (just under pi/2). */
  tilt: number;
  /** Radians, clockwise from north. */
  heading: number;
}

const MIN_ALT = ORBIT_MIN_ALT;
const MAX_ALT = ORBIT_MAX_ALT;
const MAX_TILT = Math.PI / 2 - 0.02;

export class GeodeticOrbitController {
  readonly state: OrbitState;
  /**
   * User input (drag, wheel, keys) moves the state only while enabled. The app
   * turns it off while a camera flight or the ground view owns the state
   * (src/app/app.ts); `update()` runs either way.
   */
  enabled = true;
  /** Floor of the near plane (m). The app lowers it to the ground view's 0.25 m (camera/descent.ts clipPlanes). */
  minNear = 0.5;
  private readonly basis = new Matrix4();

  constructor(
    private readonly camera: PerspectiveCamera,
    private readonly origin: FloatingOrigin,
    dom: HTMLElement,
    initial: Partial<OrbitState> = {},
  ) {
    this.state = { lon: 0, lat: 0, altitude: 20_000_000, tilt: 0, heading: 0, ...initial };
    let last: { x: number; y: number } | null = null;
    let tilting = false;
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
    dom.addEventListener('pointerdown', (e) => {
      dom.setPointerCapture(e.pointerId);
      last = { x: e.clientX, y: e.clientY };
      tilting = e.button === 2 || e.shiftKey;
    });
    dom.addEventListener('pointerup', (e) => {
      dom.releasePointerCapture(e.pointerId);
      last = null;
    });
    dom.addEventListener('pointermove', (e) => {
      if (!last || !this.enabled) return;
      const dx = e.clientX - last.x;
      const dy = e.clientY - last.y;
      last = { x: e.clientX, y: e.clientY };
      if (tilting) {
        this.state.tilt = Math.min(MAX_TILT, Math.max(0, this.state.tilt + dy * 0.004));
        this.state.heading += dx * 0.004;
        return;
      }
      // Degrees of arc per pixel ≈ visible ground span / screen height.
      const groundSpan = 2 * this.state.altitude * Math.tan((camera.fov * Math.PI) / 360);
      const degPerPx = Math.min(1, (groundSpan / dom.clientHeight / WGS84_A) * (180 / Math.PI));
      const ch = Math.cos(this.state.heading);
      const sh = Math.sin(this.state.heading);
      const east = -dx * ch - dy * sh;
      const north = dy * ch - dx * sh;
      this.state.lat = Math.min(89.9, Math.max(-89.9, this.state.lat + north * degPerPx));
      const cosLat = Math.max(0.05, Math.cos((this.state.lat * Math.PI) / 180));
      this.state.lon = ((this.state.lon + (east * degPerPx) / cosLat + 540) % 360) - 180;
    });
    dom.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (!this.enabled) return;
      const factor = Math.exp(e.deltaY * 0.0015);
      this.state.altitude = Math.min(MAX_ALT, Math.max(MIN_ALT, this.state.altitude * factor));
    }, { passive: false });
  }

  /**
   * Applies one key press (KeyboardEvent.key): arrows pan, + and - zoom.
   * Returns true when the key was used, so the caller can preventDefault.
   */
  key(key: string): boolean {
    const action = orbitKeyAction(key);
    if (!action || !this.enabled) return false;
    Object.assign(this.state, applyOrbitKey(this.state, action, this.camera.fov));
    return true;
  }

  /** Writes eye + camera rotation, then applies the floating origin. */
  update(): void {
    const s = this.state;
    const { east, north, up } = enuBasis(s.lon, s.lat);
    const e = new Vector3(...east);
    const n = new Vector3(...north);
    const u = new Vector3(...up);
    // Heading rotates the local frame about up; "forward" is the heading direction.
    const fwd = n.clone().multiplyScalar(Math.cos(s.heading)).addScaledVector(e, Math.sin(s.heading));
    const right = e.clone().multiplyScalar(Math.cos(s.heading)).addScaledVector(n, -Math.sin(s.heading));
    // Look direction: from straight down (tilt 0) toward forward (tilt → pi/2).
    const look = u.clone().multiplyScalar(-Math.cos(s.tilt)).addScaledVector(fwd, Math.sin(s.tilt)).normalize();
    const camUp = new Vector3().crossVectors(right, look).normalize();
    // three cameras look down -Z: columns are right, up, -look.
    this.basis.makeBasis(right, camUp, look.clone().negate());
    this.camera.quaternion.setFromRotationMatrix(this.basis);

    this.origin.setEye(geodeticToWorld(s.lon, s.lat, s.altitude));
    this.origin.apply(this.camera);

    // Depth range follows altitude; reversed-Z keeps far-plane precision cheap.
    const near = Math.max(this.minNear, s.altitude * 0.01);
    const far = s.altitude + 2.2 * WGS84_A;
    if (this.camera.near !== near || this.camera.far !== far) {
      this.camera.near = near;
      this.camera.far = far;
      this.camera.updateProjectionMatrix();
    }
  }
}
