// Keeps the renderer and camera matched to the window. Checked every frame
// rather than on 'resize' alone: a page that boots in a hidden or zero-sized
// host (embedded panes, background tabs) never receives a resize event when it
// becomes visible, and a 0x0 swapchain fails every frame.

import type { PerspectiveCamera } from 'three';
import type { WebGPURenderer } from 'three/webgpu';

export function syncViewport(renderer: WebGPURenderer, camera: PerspectiveCamera): void {
  const width = Math.max(1, window.innerWidth);
  const height = Math.max(1, window.innerHeight);
  const canvas = renderer.domElement;
  const pixelRatio = renderer.getPixelRatio();
  if (canvas.width === Math.floor(width * pixelRatio) && canvas.height === Math.floor(height * pixelRatio)) return;
  renderer.setSize(width, height);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}
