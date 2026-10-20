// Camera-relative floating origin (D-015). The camera sits at the origin and
// only rotates; `world` is offset by the camera's double-precision position.
// three.js composes matrixWorld on the CPU in doubles, so each object's matrix
// reaches the GPU as a small camera-relative offset. That matters on r186
// WebGPU: its default modelView is multiplied in the shader in f32
// (cameraView × modelWorld). Its CPU `highPrecision` path cannot serve the
// instanced piles. Large geometry must still be chunked around local centres
// (globe.ts) so that vertex coordinates stay small too.

import { Group, Vector3, type Camera } from 'three';
import type { Vec3d } from './geodesy.ts';

export class FloatingOrigin {
  /** Parent of everything placed in world (ECEF-derived) coordinates. */
  readonly world = new Group();
  /** Camera position in world metres, double precision. The source of truth. */
  readonly eye = new Vector3();
  /** Extra world roots for other scenes (e.g. the ink overlay), moved in lockstep. */
  private readonly roots: Group[] = [];

  constructor() {
    this.world.name = 'floating-origin-world';
  }

  /** A second world root for another scene; it follows `world` exactly. */
  createRoot(name: string): Group {
    const root = new Group();
    root.name = name;
    this.roots.push(root);
    return root;
  }

  setEye(p: Vec3d | Vector3): void {
    if (p instanceof Vector3) this.eye.copy(p);
    else this.eye.set(p[0], p[1], p[2]);
  }

  /** Call once per frame before rendering. The camera keeps its rotation; its position is pinned to 0. */
  apply(camera: Camera): void {
    camera.position.set(0, 0, 0);
    camera.updateMatrixWorld();
    for (const root of [this.world, ...this.roots]) {
      root.position.copy(this.eye).negate();
      root.updateMatrixWorld(true);
    }
  }
}
