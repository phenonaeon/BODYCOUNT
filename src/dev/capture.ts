// Pixel readback for dev benches. Call it right after rendering, in the same
// task: it copies the swapchain texture on the GPU, so it works in hidden
// panes and background tabs. There, `drawImage(canvas)` returns the last
// *presented* frame, and a hidden page never presents, so that capture is
// silently stale.

import type { WebGPURenderer } from 'three/webgpu';

/**
 * Advances three's node frame, as its internal animation loop does each rAF.
 * r186 `Renderer.render()` does not, and `PassNode`s re-render only when the
 * frame id changes. A scripted render in a hidden pane, where rAF has stopped,
 * would otherwise re-composite the boot frame's scene pass forever.
 */
export function advanceNodeFrame(renderer: WebGPURenderer): void {
  (renderer as unknown as { _nodes: { nodeFrame: { update: () => void } } })._nodes.nodeFrame.update();
}

export interface PixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** RGBA8 rows of `rect`, top-down, in canvas pixels. */
export async function readCanvasPixels(renderer: WebGPURenderer, rect: PixelRect): Promise<Uint8Array> {
  const device = (renderer.backend as unknown as { device: GPUDevice }).device;
  const context = renderer.domElement.getContext('webgpu');
  if (!context) throw new Error('readCanvasPixels: canvas has no webgpu context');
  const texture = context.getCurrentTexture();
  const bytesPerRow = Math.ceil((rect.width * 4) / 256) * 256;
  const buffer = device.createBuffer({ size: bytesPerRow * rect.height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const encoder = device.createCommandEncoder();
  encoder.copyTextureToBuffer(
    { texture, origin: { x: rect.x, y: rect.y } },
    { buffer, bytesPerRow },
    { width: rect.width, height: rect.height },
  );
  device.queue.submit([encoder.finish()]);
  await buffer.mapAsync(GPUMapMode.READ);
  const src = new Uint8Array(buffer.getMappedRange());
  const out = new Uint8Array(rect.width * rect.height * 4);
  const bgra = texture.format.startsWith('bgra');
  for (let row = 0; row < rect.height; row++) {
    for (let col = 0; col < rect.width; col++) {
      const s = row * bytesPerRow + col * 4;
      const d = (row * rect.width + col) * 4;
      out[d] = src[s + (bgra ? 2 : 0)]!;
      out[d + 1] = src[s + 1]!;
      out[d + 2] = src[s + (bgra ? 0 : 2)]!;
      out[d + 3] = src[s + 3]!;
    }
  }
  buffer.unmap();
  buffer.destroy();
  return out;
}
