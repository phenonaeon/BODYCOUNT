// BODYCOUNT — capability detection.
//
// Phase 0 ships only the WebGPU detection path. The WebGL2 fallback is Phase 3
// per tasks/todo.md; for now the absence of WebGPU surfaces a clear message and
// halts the boot sequence rather than silently degrading.

export type AdapterInfo = {
  vendor: string;
  architecture: string;
  device: string;
  description: string;
};

export type Capability =
  | { kind: 'webgpu'; adapter: GPUAdapter; device: GPUDevice; info: AdapterInfo }
  | { kind: 'unsupported'; reason: string };

export async function detectCapability(): Promise<Capability> {
  if (!('gpu' in navigator) || navigator.gpu === undefined) {
    return {
      kind: 'unsupported',
      reason: 'WebGPU is not exposed by this browser. Use Chrome, Edge, or Safari 18+.',
    };
  }

  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (adapter === null) {
    return {
      kind: 'unsupported',
      reason: 'No WebGPU adapter available (likely a missing/blocked discrete GPU).',
    };
  }

  const device = await adapter.requestDevice();
  const info = readAdapterInfo(adapter);
  return { kind: 'webgpu', adapter, device, info };
}

function readAdapterInfo(adapter: GPUAdapter): AdapterInfo {
  const raw = adapter.info as Partial<AdapterInfo> | undefined;
  return {
    vendor: raw?.vendor ?? 'unknown',
    architecture: raw?.architecture ?? 'unknown',
    device: raw?.device ?? 'unknown',
    description: raw?.description ?? '',
  };
}
