import { useId, useState, type Dispatch } from 'react';
import { readAxisSettings } from '../blocks/axis/axis.ts';
import { readWebcamSettings } from '../blocks/feeds/webcam.ts';
import {
  resolveRunOn,
  type BlockDefinition,
  type ModifierDefinition,
  type Registry,
  type ValueRange,
} from '../blocks/types.ts';
import { cableInto, findBlock } from '../graph/graph.ts';
import { WORKING_SIZES, type BlockInstance, type Graph } from '../graph/types.ts';
import type { Engine } from '../engine/engine.ts';
import { paramValue } from '../engine/runtime.ts';
import { blocksOf, chainFeed, labelError, type Action } from './model.ts';

interface Props {
  graph: Graph;
  registry: Registry;
  selected: string | null;
  engine: Engine | null;
  dispatch: Dispatch<Action>;
}

export function Properties({ graph, registry, selected, engine, dispatch }: Props) {
  const block = selected ? findBlock(graph, selected) : undefined;
  const def = block && registry[block.type];
  if (!block || !def) {
    return (
      <aside className="properties" aria-label="Properties">
        <p className="properties-empty">Select a block to see and change its settings.</p>
      </aside>
    );
  }
  const ctx: EditorProps = { graph, registry, block, def, engine, dispatch };
  return (
    <aside className={`properties properties-${def.component}`} aria-label="Properties">
      <NameField
        key={`${block.id}:${block.label}`}
        graph={graph}
        block={block}
        dispatch={dispatch}
      />
      <p className="properties-type">{def.name}</p>
      {def.component === 'feed' && <FeedEditor {...ctx} />}
      {def.component === 'input' && <InputEditor {...ctx} />}
      {def.component === 'axis' && <AxisEditor {...ctx} />}
      {def.component === 'modifier' && <ModifierEditor {...ctx} def={def} />}
      {def.component === 'results' && <ResultsEditor {...ctx} />}
      {def.component === 'modifier' && <OrderButtons {...ctx} />}
      {def.component !== 'results' && (
        <button
          type="button"
          className="remove"
          onClick={() => dispatch({ type: 'remove', id: block.id })}
        >
          Remove {block.label}
        </button>
      )}
    </aside>
  );
}

interface EditorProps {
  graph: Graph;
  registry: Registry;
  block: BlockInstance;
  def: BlockDefinition;
  engine: Engine | null;
  dispatch: Dispatch<Action>;
}

function NameField({ graph, block, dispatch }: Pick<EditorProps, 'graph' | 'block' | 'dispatch'>) {
  const id = useId();
  // Remounted (by key) when the block or its label changes, so the draft starts fresh.
  const [draft, setDraft] = useState(block.label);
  const error = draft === block.label ? null : labelError(graph, block.id, draft);
  const commit = () => {
    if (!error && draft !== block.label) dispatch({ type: 'rename', id: block.id, label: draft });
  };
  return (
    <div className="field name-field">
      <label htmlFor={id} className="visually-hidden">
        Name
      </label>
      <input
        id={id}
        className="name-input"
        value={draft}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit();
          if (event.key === 'Escape') setDraft(block.label);
        }}
      />
      {error && (
        <p id={`${id}-error`} className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange(v: boolean): void;
}) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

function FeedEditor({ block, dispatch }: EditorProps) {
  if (block.type !== 'webcam') return null;
  return (
    <Toggle
      label="Mirror like a selfie"
      checked={readWebcamSettings(block).mirror}
      onChange={(mirror) =>
        dispatch({ type: 'setSetting', id: block.id, key: 'mirror', value: mirror })
      }
    />
  );
}

function InputEditor({ def }: EditorProps) {
  if (def.component !== 'input') return null;
  return (
    <p className="properties-note">
      Gives {def.outputs.map((port) => port.id).join(', ')}. Connect them to an Axis to use them.
    </p>
  );
}

function AxisEditor({ graph, registry, block, engine, dispatch }: EditorProps) {
  const sourceId = useId();
  const settings = readAxisSettings(block);
  const cable = cableInto(graph, { block: block.id, port: 'in' });
  const sourceValue = cable ? `${cable.from.block}.${cable.from.port}` : '';
  const inputs = blocksOf(graph, registry, 'input');
  const autoRange: ValueRange | undefined =
    cable && engine?.lastFrame()?.inputRanges.get(cable.from.block)?.[cable.from.port];
  const range = settings.range ?? autoRange;

  const targets = blocksOf(graph, registry, 'modifier').flatMap((mod) =>
    (registry[mod.type] as ModifierDefinition).params.map((param) => ({ mod, param })),
  );

  return (
    <>
      <div className="field">
        <label htmlFor={sourceId}>Reads</label>
        <select
          id={sourceId}
          value={sourceValue}
          onChange={(event) => {
            const [from, port] = event.target.value.split('.');
            dispatch(
              from && port
                ? {
                    type: 'connect',
                    from: { block: from, port },
                    to: { block: block.id, port: 'in' },
                  }
                : { type: 'disconnect', to: { block: block.id, port: 'in' } },
            );
          }}
        >
          <option value="">Nothing</option>
          {inputs.flatMap((input) =>
            (registry[input.type]?.outputs ?? []).map((port) => (
              <option key={`${input.id}.${port.id}`} value={`${input.id}.${port.id}`}>
                {input.label} {port.id}
              </option>
            )),
          )}
        </select>
      </div>

      <fieldset className="field range">
        <legend>Input range</legend>
        <Toggle
          label="Automatic"
          checked={settings.range === null}
          onChange={(auto) =>
            dispatch({
              type: 'setSetting',
              id: block.id,
              key: 'range',
              value: auto ? null : (autoRange ?? { min: 0, max: 1 }),
            })
          }
        />
        <div className="range-inputs">
          {(['min', 'max'] as const).map((end) => (
            <label key={end}>
              <span>{end === 'min' ? 'From' : 'To'}</span>
              <input
                type="number"
                value={range ? range[end] : ''}
                disabled={settings.range === null}
                onChange={(event) =>
                  dispatch({
                    type: 'setSetting',
                    id: block.id,
                    key: 'range',
                    value: { ...(settings.range ?? range), [end]: Number(event.target.value) },
                  })
                }
              />
            </label>
          ))}
        </div>
      </fieldset>

      <Toggle
        label="Flip (1 becomes 0)"
        checked={settings.invert}
        onChange={(invert) =>
          dispatch({ type: 'setSetting', id: block.id, key: 'invert', value: invert })
        }
      />

      <fieldset className="field">
        <legend>Controls</legend>
        {targets.length === 0 && <p className="properties-note">Add a Modifier to control it.</p>}
        {targets.map(({ mod, param }) => {
          const into = cableInto(graph, { block: mod.id, port: param.id });
          const connected = into?.from.block === block.id;
          return (
            <Toggle
              key={`${mod.id}.${param.id}`}
              label={`${mod.label} ${param.label}`}
              checked={connected}
              onChange={(on) =>
                dispatch(
                  on
                    ? {
                        type: 'connect',
                        from: { block: block.id, port: 'out' },
                        to: { block: mod.id, port: param.id },
                      }
                    : { type: 'disconnect', to: { block: mod.id, port: param.id } },
                )
              }
            />
          );
        })}
      </fieldset>
    </>
  );
}

function ModifierEditor({
  graph,
  registry,
  block,
  def,
  engine,
  dispatch,
}: EditorProps & { def: ModifierDefinition }) {
  const axes = blocksOf(graph, registry, 'axis');
  const both = Boolean(def.implementations.pixels && def.implementations.shader);
  const shaderAvailable = engine?.shaderAvailable() ?? true;
  const runOn = resolveRunOn(def, block);
  return (
    <>
      {both && (
        <fieldset className="field run-on">
          <legend>Run on</legend>
          <div className="segmented">
            {(['pixels', 'shader'] as const).map((value) => (
              <label key={value}>
                <input
                  type="radio"
                  name={`run-on-${block.id}`}
                  value={value}
                  checked={runOn === value}
                  disabled={value === 'shader' && !shaderAvailable}
                  onChange={() =>
                    dispatch({ type: 'setSetting', id: block.id, key: 'runOn', value })
                  }
                />
                <span>{value === 'pixels' ? 'Pixels' : 'Shader'}</span>
              </label>
            ))}
          </div>
          {!shaderAvailable && (
            <p className="properties-note">This browser can't run shaders, so it uses Pixels.</p>
          )}
        </fieldset>
      )}
      {def.params.map((param) => {
        const cable = cableInto(graph, { block: block.id, port: param.id });
        const value = paramValue(param, block, undefined);
        return (
          <fieldset key={param.id} className="field param">
            <legend>{param.label}</legend>
            <label className="param-axis">
              <span>Controlled by</span>
              <select
                value={cable?.from.block ?? ''}
                onChange={(event) =>
                  dispatch(
                    event.target.value
                      ? {
                          type: 'connect',
                          from: { block: event.target.value, port: 'out' },
                          to: { block: block.id, port: param.id },
                        }
                      : { type: 'disconnect', to: { block: block.id, port: param.id } },
                  )
                }
              >
                <option value="">Hand (slider)</option>
                {axes.map((axis) => (
                  <option key={axis.id} value={axis.id}>
                    {axis.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="param-slider">
              <span className="visually-hidden">{param.label}</span>
              <input
                type="range"
                min={param.min}
                max={param.max}
                step={param.integer ? 1 : 0.01}
                value={value}
                disabled={Boolean(cable)}
                onChange={(event) =>
                  dispatch({
                    type: 'setParam',
                    id: block.id,
                    param: param.id,
                    value: Number(event.target.value),
                  })
                }
              />
              <output>{cable ? `${param.min} to ${param.max}` : value}</output>
            </label>
          </fieldset>
        );
      })}
    </>
  );
}

function ResultsEditor({ graph, registry, dispatch }: EditorProps) {
  const feedId = useId();
  const sizeId = useId();
  const feeds = blocksOf(graph, registry, 'feed');
  const { workingWidth, workingHeight } = graph.settings;
  return (
    <>
      <div className="field">
        <label htmlFor={feedId}>Starts from</label>
        <select
          id={feedId}
          value={chainFeed(graph, registry) ?? ''}
          onChange={(event) =>
            dispatch({ type: 'setChainFeed', feedId: event.target.value || null })
          }
        >
          <option value="">No feed</option>
          {feeds.map((feed) => (
            <option key={feed.id} value={feed.id}>
              {feed.label}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor={sizeId}>Working size</label>
        <select
          id={sizeId}
          value={`${workingWidth}x${workingHeight}`}
          onChange={(event) => {
            const [width, height] = event.target.value.split('x').map(Number);
            dispatch({ type: 'setWorkingSize', width: width as number, height: height as number });
          }}
        >
          {WORKING_SIZES.map((size) => (
            <option key={size.workingWidth} value={`${size.workingWidth}x${size.workingHeight}`}>
              {size.workingWidth} by {size.workingHeight}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}

/** Move a Modifier up or down the chain (the same as dragging its card). */
function OrderButtons({ graph, registry, block, dispatch }: EditorProps) {
  const mods = blocksOf(graph, registry, 'modifier');
  const index = mods.findIndex((m) => m.id === block.id);
  if (mods.length < 2) return null;
  return (
    <div className="field">
      <span className="field-label">Order in the chain</span>
      <div className="order-buttons">
        <button
          type="button"
          disabled={index === 0}
          onClick={() => dispatch({ type: 'move', id: block.id, index: index - 1 })}
        >
          Move up
        </button>
        <button
          type="button"
          disabled={index === mods.length - 1}
          onClick={() => dispatch({ type: 'move', id: block.id, index: index + 1 })}
        >
          Move down
        </button>
      </div>
    </div>
  );
}
