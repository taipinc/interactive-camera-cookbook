// The one short value a block card shows (SPEC: "at most one value").
import { readAxisSettings } from '../blocks/axis/axis.ts';
import { mediaFile } from '../blocks/feeds/media.ts';
import { readWebcamSettings } from '../blocks/feeds/webcam.ts';
import { keyName, readKeyboardSettings } from '../blocks/inputs/keyboard.ts';
import { readOscillatorSettings } from '../blocks/inputs/oscillator.ts';
import { activeParams, resolveRunOn, variantOf, type Registry } from '../blocks/types.ts';
import { cableInto, findBlock } from '../graph/graph.ts';
import type { BlockInstance, Graph } from '../graph/types.ts';
import { paramValue } from '../engine/runtime.ts';

export function cardSummary(graph: Graph, registry: Registry, block: BlockInstance): string {
  const def = registry[block.type];
  if (!def) return '';
  switch (def.component) {
    case 'feed': {
      if (block.type === 'webcam') {
        const { mirror, camera } = readWebcamSettings(block);
        return [camera === 'back' ? 'back camera' : '', mirror ? '' : 'not mirrored']
          .filter(Boolean)
          .join(', ');
      }
      const file = mediaFile(block.id)?.name ?? block.settings?.fileName;
      if (typeof file !== 'string' || !file) return 'choose a file';
      return mediaFile(block.id) ? file : `choose ${file} again`;
    }
    case 'input':
      if (block.type === 'keyboard') return `key ${keyName(readKeyboardSettings(block).key)}`;
      if (block.type === 'oscillator') {
        const { wave, speed } = readOscillatorSettings(block);
        return `${wave}, ${speed} a second`;
      }
      return '';
    case 'axis': {
      const cable = cableInto(graph, { block: block.id, port: 'in' });
      const source = cable && findBlock(graph, cable.from.block);
      if (!cable || !source) return 'no input yet';
      return `${source.label} ${cable.from.port}${readAxisSettings(block).invert ? ', flipped' : ''}`;
    }
    case 'modifier': {
      if (resolveRunOn(def, block) === 'shader') return 'on shader';
      const kind = variantOf(def, block);
      if (kind) return kind.label.toLowerCase();
      const param = activeParams(def, block)[0];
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
