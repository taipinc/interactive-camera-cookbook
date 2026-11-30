// The preview engine: runs a graph live in a p5 instance. Per-frame work never goes through
// React; the engine draws straight into its own canvas.
import p5 from './p5.ts';
import type { Graph } from '../graph/types.ts';
import type { EngineDrawable, EngineImage, Registry, SourceFunction } from '../blocks/types.ts';
import { compileFunction, plainHelpers, type CompiledFunction } from './compile.ts';
import { buildFilterShaderFromSource } from './strands.ts';
import { drawSample } from './sample.ts';
import { Runtime, type FrameResult, type FrameServices, type GpuServices } from './runtime.ts';

export interface EngineOptions {
  canvasWidth: number;
  canvasHeight: number;
}

export interface EngineStats {
  fps: number;
  frames: number;
  /** Average time one frame of block work takes, in milliseconds. */
  frameMs: number;
  setupCounts: Record<string, number>;
}

/** Called after every frame with what it computed. */
export type FrameListener = (result: FrameResult) => void;

export class Engine {
  private readonly runtime: Runtime;
  private readonly instance: p5;
  private services: FrameServices | null = null;
  private graph: Graph;
  private sizeKey = '';
  private fps = 0;
  private frames = 0;
  private fpsWindowStart = 0;
  private fpsWindowFrames = 0;
  private frameMs = 0;
  private destroyed = false;
  private lastResult: FrameResult | null = null;
  private readonly thumbnails = new Map<string, HTMLCanvasElement>();
  private readonly listeners = new Set<FrameListener>();
  private readonly drawn = new Set<string>();

  constructor(parent: HTMLElement, graph: Graph, registry: Registry, options: EngineOptions) {
    this.runtime = new Runtime(registry);
    this.graph = graph;
    this.instance = new p5((p: p5) => {
      p.setup = () => {
        // p5 2.x starts asynchronously, and remove() before that doesn't stop it (React's dev
        // mode mounts and unmounts once right away). Stop here instead.
        if (this.destroyed) return p.remove();
        p.createCanvas(options.canvasWidth, options.canvasHeight);
        p.pixelDensity(1);
        this.applyGraph();
      };
      p.draw = () => {
        if (this.destroyed) return p.remove();
        this.drawFrame();
      };
    }, parent);
  }

  /** Switch to a new graph without restarting blocks that still exist. */
  setGraph(graph: Graph): void {
    this.graph = graph;
    if (this.services) this.applyGraph();
  }

  stats(): EngineStats {
    return {
      fps: this.fps,
      frames: this.frames,
      frameMs: this.frameMs,
      setupCounts: Object.fromEntries(this.runtime.setupCounts),
    };
  }

  /** Draw a block's output into `canvas` every other frame (null stops it). */
  setThumbnail(blockId: string, canvas: HTMLCanvasElement | null): void {
    if (canvas) this.thumbnails.set(blockId, canvas);
    else this.thumbnails.delete(blockId);
  }

  /** Subscribe to every frame's result (for live readouts). Returns an unsubscribe function. */
  onFrame(listener: FrameListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** A block's image from the last frame, brought back from the GPU if needed. For tests. */
  readImage(blockId: string): EngineImage | null {
    const result = this.lastResult;
    if (!result || !this.services) return null;
    if (result.gpuOnly === blockId) {
      const image = this.services.createImage();
      this.services.gpu.download(image);
      return image;
    }
    return result.images.get(blockId) ?? null;
  }

  /** The values and images computed in the last frame. */
  lastFrame(): FrameResult | null {
    return this.lastResult;
  }

  /** False when this browser has no WebGL, so Shader Modifiers run on Pixels. */
  shaderAvailable(): boolean {
    return this.services?.shaderAvailable ?? hasWebGL();
  }

  /** Engine services, exposed for browser tests. */
  frameServices(): FrameServices | null {
    return this.services;
  }

  destroy(): void {
    this.destroyed = true;
    this.runtime.destroy();
    this.instance.remove();
  }

  private applyGraph(): void {
    const { workingWidth, workingHeight } = this.graph.settings;
    const key = `${workingWidth}x${workingHeight}`;
    if (key !== this.sizeKey) {
      // A new working size needs new buffers, so every block starts fresh.
      this.runtime.destroy();
      this.services = createServices(this.instance, workingWidth, workingHeight);
      this.sizeKey = key;
    }
    this.runtime.sync(this.graph, this.services as FrameServices);
  }

  private drawFrame(): void {
    if (!this.services) return;
    const drawThumbnails = this.thumbnails.size > 0 && this.frames % 2 === 0;
    this.services.thumbnails = drawThumbnails ? this.thumbnailSink : undefined;
    const started = performance.now();
    this.lastResult = this.runtime.frame(this.services);
    const now = performance.now();
    // A moving average, so one slow frame doesn't jump the number around.
    this.frameMs = this.frames === 0 ? now - started : this.frameMs * 0.95 + (now - started) * 0.05;
    this.frames += 1;
    if (drawThumbnails) this.clearUndrawnThumbnails();
    for (const listener of this.listeners) listener(this.lastResult);
    if (this.fpsWindowStart === 0) this.fpsWindowStart = now;
    this.fpsWindowFrames += 1;
    if (now - this.fpsWindowStart >= 1000) {
      this.fps = (this.fpsWindowFrames * 1000) / (now - this.fpsWindowStart);
      this.fpsWindowStart = now;
      this.fpsWindowFrames = 0;
    }
  }

  private readonly thumbnailSink = {
    wants: (blockId: string) => this.thumbnails.has(blockId),
    draw: (blockId: string, image: EngineDrawable) => {
      const canvas = this.thumbnails.get(blockId);
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return;
      // A p5.Image keeps its picture in `canvas`; a p5.Graphics (the GPU surface) in `elt`.
      const source = image as unknown as { canvas?: HTMLCanvasElement; elt?: HTMLCanvasElement };
      ctx.drawImage(
        (source.elt ?? source.canvas) as HTMLCanvasElement,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      this.drawn.add(blockId);
    },
  };

  /** Blocks that made no image this frame show an empty thumbnail. */
  private clearUndrawnThumbnails(): void {
    for (const [id, canvas] of this.thumbnails) {
      if (!this.drawn.has(id))
        canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    }
    this.drawn.clear();
  }
}

let webGLCache: boolean | undefined;

/** Whether this browser can create a WebGL context (checked once). */
export function hasWebGL(): boolean {
  if (webGLCache === undefined) {
    try {
      const canvas = document.createElement('canvas');
      webGLCache = Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
    } catch {
      webGLCache = false;
    }
  }
  return webGLCache;
}

function createServices(p: p5, width: number, height: number): FrameServices {
  const helpers = plainHelpers; // exact copies of p5's helpers, without its argument checks
  const compiled = new Map<string, CompiledFunction>();
  let sample: EngineImage | null = null;
  const shaders = new Map<string, p5.Shader>();
  // Shader steps run inside a framebuffer on a WEBGL graphics: filtering a framebuffer reads
  // its texture directly, where filtering the graphics' canvas copies the canvas every time.
  // Images go up through one reused `staging` image: p5 keeps a GPU texture for every image
  // it draws and never frees it, so sending each frame's new image would leak one per frame.
  let gpu: { g: p5.Graphics; fb: p5.Framebuffer; staging: EngineImage } | null = null;

  const getGpu = () => {
    if (!gpu) {
      const g = p.createGraphics(width, height, p.WEBGL);
      g.pixelDensity(1);
      const fb = g.createFramebuffer({ width, height, density: 1 });
      gpu = { g, fb, staging: p.createImage(width, height) };
    }
    return gpu;
  };

  const gpuServices: GpuServices = {
    upload(image) {
      let target: ReturnType<typeof getGpu>;
      try {
        target = getGpu();
      } catch {
        services.shaderAvailable = false; // WebGL failed after all: Pixels from now on
        return false;
      }
      const { g, fb, staging } = target;
      staging.set(0, 0, image);
      fb.draw(() => {
        g.clear();
        g.image(staging, -width / 2, -height / 2);
      });
      return true;
    },
    filter(fn, uniforms) {
      const { g, fb } = getGpu();
      let shader = shaders.get(fn.source);
      if (!shader) {
        shader = buildFilterShaderFromSource(g, fn.source);
        shaders.set(fn.source, shader);
      }
      for (const [name, value] of Object.entries(uniforms)) shader.setUniform(name, value);
      fb.draw(() => g.filter(shader));
    },
    surface() {
      // Show the framebuffer on the graphics' own canvas, which 2D drawing can use directly.
      const { g, fb } = getGpu();
      g.clear();
      g.image(fb, -width / 2, -height / 2);
      return g;
    },
    download(target) {
      const { fb } = getGpu();
      fb.loadPixels();
      target.loadPixels();
      (target.pixels as unknown as Uint8ClampedArray).set(
        fb.pixels as unknown as Uint8ClampedArray,
      );
      target.updatePixels();
    },
  };

  const services: FrameServices = {
    p,
    width,
    height,
    shaderAvailable: hasWebGL(),
    createImage: () => p.createImage(width, height),
    sampleImage() {
      if (!sample) {
        // Drawn once at the working size, from the same scene the add menu uses.
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx2d = canvas.getContext('2d') as CanvasRenderingContext2D;
        drawSample(ctx2d, width, height);
        const data = ctx2d.getImageData(0, 0, width, height).data;
        sample = p.createImage(width, height);
        sample.loadPixels();
        (sample.pixels as unknown as Uint8ClampedArray).set(data);
        sample.updatePixels();
      }
      return sample;
    },
    copyInto(source, target) {
      target.copy(source, 0, 0, width, height, 0, 0, width, height);
    },
    runPixels(fn: SourceFunction, image: EngineImage, args: number[]) {
      let compiledFn = compiled.get(fn.source);
      if (!compiledFn) {
        compiledFn = compileFunction(fn.source, fn.functionName, helpers);
        compiled.set(fn.source, compiledFn);
      }
      compiledFn(image, ...args);
    },
    runShader(fn: SourceFunction, image: EngineImage, uniforms: Record<string, number>) {
      if (!gpuServices.upload(image)) return;
      gpuServices.filter(fn, uniforms);
      gpuServices.download(image);
    },
    gpu: gpuServices,
  };
  return services;
}
