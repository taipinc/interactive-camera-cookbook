import type {
  AxisDefinition,
  EngineImage,
  FeedDefinition,
  InputDefinition,
  ModifierDefinition,
  Registry,
  ResultsDefinition,
} from '../blocks/types.ts';
import type { Graph } from '../graph/types.ts';
import { paramValue, Runtime, type FrameServices } from './runtime.ts';

// Stub blocks that record what happens, so we can check the frame order and lifecycle
// without a browser or p5.

interface FakeImage {
  name: string;
  ops: string[];
}

function makeStubs(log: string[]) {
  const feed: FeedDefinition<{ image: FakeImage }> = {
    type: 'feed',
    component: 'feed',
    name: 'Feed',
    description: '',
    inputs: [],
    outputs: [{ id: 'image', cable: 'image' }],
    setup: (_ctx, block) => {
      log.push(`setup ${block.id}`);
      return { image: { name: block.id, ops: [] } };
    },
    update: (_ctx, state, block) => {
      log.push(`feed ${block.id}`);
      state.image.ops = [];
      return state.image as unknown as EngineImage;
    },
    teardown: () => log.push('teardown feed'),
    code: () => ({}),
  };
  const input: InputDefinition<null> = {
    type: 'input',
    component: 'input',
    name: 'Input',
    description: '',
    inputs: [],
    outputs: [{ id: 'v', cable: 'value', signal: 'raw' }],
    setup: (_ctx, block) => {
      log.push(`setup ${block.id}`);
      return null;
    },
    update: (_ctx, _state, block) => {
      log.push(`input ${block.id}`);
      return { v: 50 };
    },
    ranges: () => ({ v: { min: 0, max: 100 } }),
    code: { variable: (name) => name, range: () => ['0', '1'], lines: () => ({}) },
  };
  const axis: AxisDefinition<null> = {
    type: 'axis',
    component: 'axis',
    name: 'Axis',
    description: '',
    inputs: [{ id: 'in', cable: 'value', signal: 'raw' }],
    outputs: [{ id: 'out', cable: 'value', signal: 'unit' }],
    setup: (_ctx, block) => {
      log.push(`setup ${block.id}`);
      return null;
    },
    compute: (_state, block, raw, range) => {
      log.push(`axis ${block.id}`);
      return raw === undefined || !range ? 0 : raw / range.max;
    },
    code: () => ({}),
  };
  const mod: ModifierDefinition = {
    type: 'mod',
    component: 'modifier',
    name: 'Mod',
    description: '',
    inputs: [{ id: 'image', cable: 'image' }],
    outputs: [{ id: 'image', cable: 'image' }],
    params: [{ id: 'size', label: 'size', min: 0, max: 10, default: 3, integer: true }],
    implementations: {
      pixels: { functionName: 'modPixels', source: '' },
      shader: { functionName: 'modShader', source: '' },
    },
  };
  const results: ResultsDefinition = {
    type: 'results',
    component: 'results',
    name: 'Results',
    description: '',
    inputs: [{ id: 'image', cable: 'image' }],
    outputs: [],
    draw: (_ctx, image) => {
      const fake = image as unknown as FakeImage | null;
      log.push(`results ${fake ? fake.ops.join(',') : 'nothing'}`);
    },
    code: () => ({}),
  };
  return { feed, input, axis, mod, results } as Registry;
}

function makeServices(log: string[]): FrameServices {
  // The fake GPU surface: a FakeImage that Shader steps add to.
  const surface: FakeImage = { name: 'gpu', ops: [] };
  return {
    p: {} as FrameServices['p'],
    width: 160,
    height: 120,
    createImage: () => ({ name: 'out', ops: [] }) as unknown as EngineImage,
    sampleImage: () => ({ name: 'sample', ops: [] }) as unknown as EngineImage,
    copyInto: (source, target) => {
      (target as unknown as FakeImage).ops = [...(source as unknown as FakeImage).ops];
    },
    runPixels: (fn, image, args) => {
      log.push(`mod ${fn.functionName}(${args.join(',')})`);
      (image as unknown as FakeImage).ops.push(`${fn.functionName}:${args.join(',')}`);
    },
    shaderAvailable: true,
    runShader: () => {
      throw new Error('the runtime uses gpu.* directly');
    },
    gpu: {
      upload: (image) => {
        log.push('gpu upload');
        surface.ops = [...(image as unknown as FakeImage).ops];
        return true;
      },
      filter: (fn, uniforms) => {
        log.push(`mod ${fn.functionName}(${JSON.stringify(uniforms)})`);
        surface.ops.push(fn.functionName);
      },
      surface: () => {
        log.push('gpu surface');
        return { ...surface, ops: [...surface.ops] } as unknown as EngineImage;
      },
      download: (target) => {
        log.push('gpu download');
        (target as unknown as FakeImage).ops = [...surface.ops];
      },
    },
  };
}

// Blocks are listed in an order that differs from the frame order on purpose.
function chainGraph(): Graph {
  return {
    schemaVersion: 1,
    settings: { workingWidth: 160, workingHeight: 120 },
    blocks: [
      { id: 'results', type: 'results', label: 'results' },
      { id: 'modB', type: 'mod', label: 'modB', params: { size: 7 } },
      { id: 'axis1', type: 'axis', label: 'axis1' },
      { id: 'modA', type: 'mod', label: 'modA' },
      { id: 'feed1', type: 'feed', label: 'feed1' },
      { id: 'input1', type: 'input', label: 'input1' },
    ],
    cables: [
      { from: { block: 'modA', port: 'image' }, to: { block: 'modB', port: 'image' } },
      { from: { block: 'modB', port: 'image' }, to: { block: 'results', port: 'image' } },
      { from: { block: 'feed1', port: 'image' }, to: { block: 'modA', port: 'image' } },
      { from: { block: 'input1', port: 'v' }, to: { block: 'axis1', port: 'in' } },
      { from: { block: 'axis1', port: 'out' }, to: { block: 'modA', port: 'size' } },
    ],
  };
}

function setup() {
  const log: string[] = [];
  const runtime = new Runtime(makeStubs(log));
  const services = makeServices(log);
  runtime.sync(chainGraph(), services);
  log.length = 0;
  return { log, runtime, services };
}

describe('Runtime frame order', () => {
  it('runs Inputs, then Axes, then Feeds, then Modifiers in chain order, then Results', () => {
    const { log, runtime, services } = setup();
    runtime.frame(services);
    expect(log).toEqual([
      'input input1',
      'axis axis1',
      'feed feed1',
      'mod modPixels(5)', // axis 0.5 → size 0..10 → 5
      'mod modPixels(7)', // manual value
      'results modPixels:5,modPixels:7',
    ]);
  });

  it('switches a Modifier between Pixels and Shader without other changes', () => {
    const { log, runtime, services } = setup();
    const graph = chainGraph();
    graph.blocks = graph.blocks.map((b) =>
      b.id === 'modB' ? { ...b, settings: { runOn: 'shader' } } : b,
    );
    runtime.sync(graph, services);
    runtime.frame(services);
    expect(log).toContain('mod modShader({"size":7})');
    expect(log.at(-1)).toBe('results modPixels:5,modShader');
  });

  it('keeps consecutive Shader steps on the GPU, and Results draws from it', () => {
    const { log, runtime, services } = setup();
    const graph = chainGraph();
    graph.blocks = graph.blocks.map((b) =>
      b.id.startsWith('mod') ? { ...b, settings: { runOn: 'shader' } } : b,
    );
    runtime.sync(graph, services);
    const result = runtime.frame(services);
    expect(log.filter((l) => l.startsWith('gpu'))).toEqual(['gpu upload', 'gpu surface']);
    expect(result.transfers).toEqual({ up: 1, down: 0 });
    expect(log.at(-1)).toBe('results modShader,modShader');
  });

  it('brings the image back to the CPU only before a Pixels step', () => {
    const { log, runtime, services } = setup();
    const graph = chainGraph();
    graph.blocks = graph.blocks.map((b) =>
      b.id === 'modA' ? { ...b, settings: { runOn: 'shader' } } : b,
    );
    runtime.sync(graph, services);
    const result = runtime.frame(services);
    expect(result.transfers).toEqual({ up: 1, down: 1 });
    expect(result.gpuOnly).toBeNull();
    expect(log.at(-1)).toBe('results modShader,modPixels:7');
  });

  it('saves a GPU image that another block also takes before filtering it again', () => {
    const { runtime, services } = setup();
    const graph = chainGraph();
    graph.blocks = [
      ...graph.blocks.map((b) =>
        b.id.startsWith('mod') ? { ...b, settings: { runOn: 'shader' } } : b,
      ),
      { id: 'modC', type: 'mod', label: 'modC' },
    ];
    graph.cables.push({
      from: { block: 'modA', port: 'image' },
      to: { block: 'modC', port: 'image' },
    });
    runtime.sync(graph, services);
    const result = runtime.frame(services);
    const modC = result.images.get('modC') as unknown as FakeImage;
    expect(modC.ops).toEqual(['modShader', 'modPixels:3']);
  });

  it('draws thumbnails of each output as it is made', () => {
    const { runtime, services } = setup();
    const seen: string[] = [];
    runtime.frame({
      ...services,
      thumbnails: {
        wants: (id) => id !== 'modA',
        draw: (id, image) => seen.push(`${id}:${(image as unknown as FakeImage).ops.join(',')}`),
      },
    });
    expect(seen).toEqual(['feed1:', 'modB:modPixels:5,modPixels:7']);
  });

  it('draws Shader thumbnails from the GPU, never bringing the image back', () => {
    const { log, runtime, services } = setup();
    const graph = chainGraph();
    graph.blocks = graph.blocks.map((b) =>
      b.id.startsWith('mod') ? { ...b, settings: { runOn: 'shader' } } : b,
    );
    runtime.sync(graph, services);
    const seen: string[] = [];
    const result = runtime.frame({
      ...services,
      thumbnails: {
        wants: () => true,
        draw: (id, image) => seen.push(`${id}:${(image as unknown as FakeImage).ops.join(',')}`),
      },
    });
    expect(seen).toEqual(['feed1:', 'modA:modShader', 'modB:modShader,modShader']);
    expect(log.filter((l) => l === 'gpu upload')).toHaveLength(1);
    expect(result.transfers).toEqual({ up: 1, down: 0 });
  });

  it('runs Shader Modifiers on Pixels when the browser has no WebGL', () => {
    const { log, runtime, services } = setup();
    const graph = chainGraph();
    graph.blocks = graph.blocks.map((b) =>
      b.id === 'modB' ? { ...b, settings: { runOn: 'shader' } } : b,
    );
    runtime.sync(graph, services);
    runtime.frame({ ...services, shaderAvailable: false });
    expect(log.at(-1)).toBe('results modPixels:5,modPixels:7');
  });

  it('passes nothing on from a Modifier with no image coming in', () => {
    const { log, runtime, services } = setup();
    const graph = chainGraph();
    graph.cables = graph.cables.filter((c) => c.from.block !== 'feed1');
    runtime.sync(graph, services);
    const result = runtime.frame(services);
    expect(result.images.get('modA')).toBeNull();
    expect(result.images.get('modB')).toBeNull();
    expect(log.at(-1)).toBe('results nothing');
  });
});

describe('Runtime lifecycle', () => {
  it('runs setup once per block', () => {
    const { runtime } = setup();
    expect(Object.fromEntries(runtime.setupCounts)).toEqual({
      results: 1,
      modB: 1,
      axis1: 1,
      modA: 1,
      feed1: 1,
      input1: 1,
    });
  });

  it('keeps blocks running when parameters and settings change', () => {
    const { log, runtime, services } = setup();
    const graph = chainGraph();
    graph.blocks = graph.blocks.map((b) => ({ ...b, params: { size: 2 }, settings: { x: 1 } }));
    runtime.sync(graph, services);
    expect(log).toEqual([]);
    expect(runtime.setupCounts.get('feed1')).toBe(1);
  });

  it('tears down removed blocks and sets up added ones', () => {
    const { log, runtime, services } = setup();
    const graph = chainGraph();
    graph.blocks = [
      ...graph.blocks.filter((b) => b.id !== 'feed1'),
      { id: 'feed2', type: 'feed', label: 'feed2' },
    ];
    runtime.sync(graph, services);
    expect(log).toEqual(['teardown feed', 'setup feed2']);
  });

  it('restarts a block whose type changed', () => {
    const { log, runtime, services } = setup();
    const graph = chainGraph();
    graph.blocks = graph.blocks.map((b) => (b.id === 'feed1' ? { ...b, type: 'input' } : b));
    runtime.sync(graph, services);
    expect(log).toEqual(['teardown feed', 'setup feed1']);
    expect(runtime.setupCounts.get('feed1')).toBe(2);
  });

  it('tears everything down on destroy', () => {
    const { log, runtime } = setup();
    runtime.destroy();
    expect(log).toEqual(['teardown feed']);
  });
});

describe('paramValue', () => {
  const param = { id: 'size', label: 'size', min: 1, max: 20, default: 6, integer: true };
  const block = { id: 'm', type: 'mod', label: 'm' };

  it('maps a connected Axis into the parameter range', () => {
    expect(paramValue(param, block, 0)).toBe(1);
    expect(paramValue(param, block, 1)).toBe(20);
    expect(paramValue(param, block, 0.5)).toBe(10); // floor(10.5)
  });

  it('uses the manual value, clamped, when no Axis is connected', () => {
    expect(paramValue(param, { ...block, params: { size: 4 } }, undefined)).toBe(4);
    expect(paramValue(param, { ...block, params: { size: 99 } }, undefined)).toBe(20);
  });

  it('falls back to the default', () => {
    expect(paramValue(param, block, undefined)).toBe(6);
  });

  it('keeps fractions for non-integer parameters', () => {
    const amount = { id: 'amount', label: 'amount', min: 0, max: 1, default: 1 };
    expect(paramValue(amount, block, 0.25)).toBe(0.25);
  });
});
