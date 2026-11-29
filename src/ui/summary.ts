// The one short value a block card shows (SPEC: "at most one value").
import { readAxisSettings } from '../blocks/axis/axis.ts';
import { readWebcamSettings } from '../blocks/feeds/webcam.ts';
import { resolveRunOn, type Registry } from '../blocks/types.ts';
import { cableInto, findBlock } from '../graph/graph.ts';
import type { BlockInstance, Graph } from '../graph/types.ts';
import { paramValue } from '../engine/runtime.ts';

export function cardSummary(graph: Graph, registry: Registry, block: BlockInstance): string {
  const def = registry[block.type];
  if (!def) return '';
  switch (def.component) {
    case 'feed':
      return block.type === 'webcam' && !readWebcamSettings(block).mirror ? 'not mirrored' : '';
    case 'input':
      return '';
    case 'axis': {
      const cable = cableInto(graph, { block: block.id, port: 'in' });
      const source = cable && findBlock(graph, cable.from.block);
      if (!cable || !source) return 'no input yet';
      return `${source.label} ${cable.from.port}${readAxisSettings(block).invert ? ', flipped' : ''}`;
    }
    case 'modifier': {
      if (resolveRunOn(def, block) === 'shader') return 'on shader';
      const param = def.params[0];
      if (!param) return '';
      const cable = cableInto(graph, { block: block.id, port: param.id });
      const axis = cable && findBlock(graph, cable.from.block);
      return axis
        ? `${param.label} by ${axis.label}`
        : `${param.label} ${paramValue(param, block, undefined)}`;
    }
    case 'results':
      return '';
  }
}
