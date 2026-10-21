// Camera-relative floating origin (D-015). The camera never moves from the
// world origin; its ECEF position lives here in doubles, and every anchored
// object is placed at (anchor - camera) computed in doubles before the float32
// cast. Precision then depends on an object's distance from the camera, not
// from the Earth's centre.
//
// Caveat: this fixes the *placement* error only. A mesh's own vertices are
// float32 relative to its anchor, so geometry must be anchored near where it
// is viewed: the whole-Earth globe (anchored at the centre, vertices ~6.4e6 m,
// ~0.5 m steps) is for orbital range; ground scenes anchor their own tiles.

import type { Object3D } from 'three';
import type { Vec3d } from '../data/ecef.ts';

export class FloatingOrigin {
  readonly camera: Vec3d = [0, 0, 0];
  private readonly anchors = new Map<Object3D, Vec3d>();

  anchor(object: Object3D, ecef: Vec3d): void {
    this.anchors.set(object, [ecef[0], ecef[1], ecef[2]]);
  }

  release(object: Object3D): void {
    this.anchors.delete(object);
  }

  /** Re-places every anchored object for the current camera position. Call once per frame. */
  update(): void {
    const [cx, cy, cz] = this.camera;
    for (const [object, [x, y, z]] of this.anchors) object.position.set(x - cx, y - cy, z - cz);
  }
}
