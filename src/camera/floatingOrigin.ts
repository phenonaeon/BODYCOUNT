// Camera-relative floating origin (D-015). The camera never moves off the
// origin; the world group is shifted by the camera's position instead, which
// is held in doubles here. Object-to-camera transforms are therefore formed in
// float64 on the CPU and only the small camera-relative result reaches the GPU.
//
// Limit: a single mesh's own vertices are still float32 about its own origin.
// The globe sphere (radius 6.4e6 m) is fine at orbital range (~0.5 m steps);
// ground-scale geometry must be chunked with local origins (M1.5).

import { Vector3, type Object3D, type PerspectiveCamera } from 'three';

export class FloatingOrigin {
  /** Camera position in scene (Earth-centred) metres, float64. */
  readonly position = new Vector3();

  constructor(
    readonly world: Object3D,
    readonly camera: PerspectiveCamera,
  ) {}

  /** Places the camera at `eye` looking at `target` (both Earth-centred). */
  set(eye: Vector3, target: Vector3, up = new Vector3(0, 1, 0)): void {
    this.position.copy(eye);
    this.world.position.copy(eye).negate();
    this.camera.position.set(0, 0, 0);
    this.camera.up.copy(up);
    this.camera.lookAt(target.x - eye.x, target.y - eye.y, target.z - eye.z);
    this.camera.updateMatrixWorld();
    this.world.updateMatrixWorld();
  }

  /** Earth-centred point -> camera-relative scene position. */
  toLocal(point: Vector3, target = new Vector3()): Vector3 {
    return target.copy(point).sub(this.position);
  }
}
