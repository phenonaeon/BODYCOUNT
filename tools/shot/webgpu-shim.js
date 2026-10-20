// Injected before page scripts by tools/shot/shot.mjs. Headless Chromium on
// SwiftShader loses the GPU device as soon as a WebGPU canvas presents, and
// its build predates GPUTextureViewDescriptor.swizzle, which three r186 sets.
// So: drop `swizzle`, and hand three an offscreen texture in place of the
// canvas context; window.__grab() reads it back as a PNG data URL.
(() => {
  const createView = GPUTexture.prototype.createView;
  GPUTexture.prototype.createView = function (desc) {
    if (desc && 'swizzle' in desc) {
      desc = { ...desc };
      delete desc.swizzle;
    }
    return createView.call(this, desc);
  };

  const getContext = HTMLCanvasElement.prototype.getContext;
  let ctx = null;
  HTMLCanvasElement.prototype.getContext = function (kind, opts) {
    if (kind !== 'webgpu') return getContext.call(this, kind, opts);
    const canvas = this;
    ctx = {
      canvas,
      config: null,
      texture: null,
      configure(config) {
        this.config = config;
        this.texture = null;
      },
      unconfigure() {
        this.config = null;
      },
      getConfiguration() {
        return this.config;
      },
      getCurrentTexture() {
        const { width, height } = canvas;
        if (!this.texture || this.texture.width !== width || this.texture.height !== height) {
          this.texture = this.config.device.createTexture({
            size: [width, height],
            format: this.config.format,
            usage: (this.config.usage ?? GPUTextureUsage.RENDER_ATTACHMENT) | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
          });
        }
        return this.texture;
      },
    };
    return ctx;
  };

  window.__grab = async () => {
    const { texture, config } = ctx;
    const device = config.device;
    const { width, height } = texture;
    const bytesPerRow = Math.ceil((width * 4) / 256) * 256;
    const buffer = device.createBuffer({ size: bytesPerRow * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const encoder = device.createCommandEncoder();
    encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow }, [width, height]);
    device.queue.submit([encoder.finish()]);
    await buffer.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(buffer.getMappedRange());
    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const g = out.getContext('2d');
    const img = g.createImageData(width, height);
    const bgra = config.format.startsWith('bgra');
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const s = y * bytesPerRow + x * 4;
        const o = (y * width + x) * 4;
        img.data[o] = src[s + (bgra ? 2 : 0)];
        img.data[o + 1] = src[s + 1];
        img.data[o + 2] = src[s + (bgra ? 0 : 2)];
        img.data[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    buffer.unmap();
    return out.toDataURL('image/png');
  };
})();
