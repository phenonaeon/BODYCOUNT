// The thin three glue for camera flights (descent.ts is the math). A flight
// writes the orbit controller's state (lon, lat, altitude, tilt, heading);
// the controller's update() then sets the camera basis, the floating origin's
// eye and the clip planes, exactly as for a user's own view. So a flight and
// the user's camera are one code path at every altitude (D-015).

import type { PerspectiveCamera } from 'three';
import { anchorFromPose, flightPoseAt, fovForAltitude, planFlight, type CameraPose, type Flight, type FlightAnchor } from './descent.ts';

export class FlightRig {
  private flight: Flight | null = null;

  get active(): Flight | null {
    return this.flight;
  }

  /** Plans a flight from the pose the camera is in now to `to`. */
  start(from: Readonly<CameraPose>, to: FlightAnchor, duration: number): Flight {
    this.flight = planFlight(anchorFromPose({ ...from }), to, duration);
    return this.flight;
  }

  clear(): void {
    this.flight = null;
  }

  /** Writes the pose at progress s (0..1) into `state`; false when no flight is planned. */
  apply(state: CameraPose, s: number): boolean {
    if (!this.flight) return false;
    Object.assign(state, flightPoseAt(this.flight, s));
    return true;
  }
}

/** Field of view for the eye's altitude (descent.ts fovForAltitude); updates the projection only on change. */
export function syncFov(camera: PerspectiveCamera, altitude: number): void {
  const fov = fovForAltitude(altitude);
  if (Math.abs(camera.fov - fov) < 1e-6) return;
  camera.fov = fov;
  camera.updateProjectionMatrix();
}
