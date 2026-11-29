// The preview engine: runs a graph live in a p5 instance. Per-frame work never goes through
// React; the engine draws straight into its own canvas.
import p5 from './p5.ts';
import type { Graph } from '../graph/types.ts';
import type { EngineImage, Registry, SourceFunction } from '../blocks/types.ts';
import {
  compileFunction,
  PIXEL_HELPERS,
  type CompiledFunction,
  type PixelHelpers,
} from './compile.ts';
import { buildFilterShaderFromSource } from './strands.ts';
import { Runtime, type FrameResult, type FrameServices } from './runtime.ts';

export interface EngineOptions {
  canvasWidth: number;
  canvasHeight: number;
}

export interface EngineStats {
  fps: number;
  frames: number;
  setupCounts: Record<string, number>;
}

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
  private lastResult: FrameResult | null = null;

  constructor(parent: HTMLElement, graph: Graph, registry: Registry, options: EngineOptions) {
    this.runtime = new Runtime(registry);
    this.graph = graph;
    this.instance = new p5((p: p5) => {
      p.setup = () => {
        p.createCanvas(options.canvasWidth, options.canvasHeight);
        p.pixelDensity(1);
        this.applyGraph();
      };
      p.draw = () => this.drawFrame();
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
      setupCounts: Object.fromEntries(this.runtime.setupCounts),
    };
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
    this.lastResult = this.runtime.frame(this.services);
    this.frames += 1;
    const now = performance.now();
    if (this.fpsWindowStart === 0) this.fpsWindowStart = now;
    this.fpsWindowFrames += 1;
    if (now - this.fpsWindowStart >= 1000) {
      this.fps = (this.fpsWindowFrames * 1000) / (now - this.fpsWindowStart);
      this.fpsWindowStart = now;
      this.fpsWindowFrames = 0;
    }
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
  const helpers = Object.fromEntries(
    PIXEL_HELPERS.map((name) => [name, (p[name] as (...args: number[]) => number).bind(p)]),
  ) as PixelHelpers;
  const compiled = new Map<string, CompiledFunction>();
  const shaders = new Map<string, p5.Shader>();
  let gpu: p5.Graphics | null = null;

  const getGpu = (): p5.Graphics => {
    if (!gpu) {
      gpu = p.createGraphics(width, height, p.WEBGL);
      gpu.pixelDensity(1);
    }
    return gpu;
  };

  const services: FrameServices = {
    p,
    width,
    height,
    shaderAvailable: hasWebGL(),
    createImage: () => p.createImage(width, height),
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
      let g: p5.Graphics;
      try {
        g = getGpu();
      } catch {
        services.shaderAvailable = false; // WebGL failed after all: Pixels from now on
        return;
      }
      let shader = shaders.get(fn.source);
      if (!shader) {
        shader = buildFilterShaderFromSource(g, fn.source);
        shaders.set(fn.source, shader);
      }
      g.clear();
      g.image(image, -width / 2, -height / 2);
      for (const [name, value] of Object.entries(uniforms)) shader.setUniform(name, value);
      g.filter(shader);
      // Bring the result back to the CPU so the next block (or thumbnail) can read it.
      g.loadPixels();
      image.loadPixels();
      (image.pixels as unknown as Uint8ClampedArray).set(g.pixels as unknown as Uint8ClampedArray);
      image.updatePixels();
    },
  };
  return services;
}
