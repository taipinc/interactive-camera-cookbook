// The Save dialog (SPEC: "Saving and sharing"): saves the board and shows its short code, its
// link, a QR code for opening it on a phone, and the date it will be deleted.
import qrcode from 'qrcode-generator';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Graph } from '../graph/types.ts';
import { saveSetup, type SavedSetup } from '../save/client.ts';

type State =
  | { status: 'saving' }
  | { status: 'saved'; save: SavedSetup }
  | { status: 'failed'; message: string };

/** The QR code as SVG squares: crisp at any size, and no image file. */
function QrCode({ text }: { text: string }) {
  const path = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let row = 0; row < n; row++) {
      for (let col = 0; col < n; col++) if (qr.isDark(row, col)) d += `M${col} ${row}h1v1h-1z`;
    }
    return { d, n };
  }, [text]);
  return (
    <svg
      className="qr"
      viewBox={`-2 -2 ${path.n + 4} ${path.n + 4}`}
      role="img"
      aria-label={`QR code for ${text}`}
      data-text={text}
      shapeRendering="crispEdges"
    >
      <rect x="-2" y="-2" width={path.n + 4} height={path.n + 4} fill="#fff" />
      <path d={path.d} fill="#000" />
    </svg>
  );
}

export function SaveDialog({ graph, onClose }: { graph: Graph; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<State>({ status: 'saving' });
  const [copied, setCopied] = useState(false);
  const hasFiles = graph.blocks.some((b) => b.type === 'imageFile' || b.type === 'videoFile');

  useEffect(() => {
    dialog.current?.showModal();
    let live = true;
    saveSetup(graph).then(
      (save) => live && setState({ status: 'saved', save }),
      (error: Error) => live && setState({ status: 'failed', message: error.message }),
    );
    return () => {
      live = false;
    };
    // Saves the board as it was when the dialog opened: saves never change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const copy = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      className="save-dialog"
      aria-labelledby="save-title"
      onClose={onClose}
      onCancel={onClose}
    >
      <h2 id="save-title">Save</h2>
      {state.status === 'saving' && <p role="status">Saving…</p>}
      {state.status === 'failed' && (
        <p className="field-error" role="alert">
          {state.message}
        </p>
      )}
      {state.status === 'saved' && (
        <div className="save-result">
          <QrCode text={state.save.link} />
          <div className="save-details">
            <p className="save-code-label">Code</p>
            <p className="save-code" data-testid="save-code">
              {state.save.code}
            </p>
            <p className="save-link">
              <a href={state.save.link} target="_blank" rel="noreferrer">
                {state.save.link.replace(/^https?:\/\//, '')}
              </a>
            </p>
            <button type="button" onClick={() => copy(state.save.link)}>
              {copied ? 'Link copied' : 'Copy link'}
            </button>
            <p className="properties-note">
              Scan the code with a phone to open it there. Kept until{' '}
              <time dateTime={state.save.expiresAt.toISOString()}>
                {state.save.expiresAt.toLocaleDateString(undefined, {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}
              </time>
              , then deleted. Saving again makes a new code.
            </p>
            {hasFiles && (
              <p className="properties-note">
                Pictures and videos aren't saved: whoever opens it chooses the files again.
              </p>
            )}
          </div>
        </div>
      )}
      <form method="dialog">
        <button type="submit" className="save-close">
          Close
        </button>
      </form>
    </dialog>
  );
}
