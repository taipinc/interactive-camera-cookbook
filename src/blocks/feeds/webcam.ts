import type p5 from 'p5';
import type { BlockInstance } from '../../graph/types.ts';
import type { EngineImage, FeedDefinition } from '../types.ts';

type Capture = p5.MediaElement & { flipped?: boolean };

/** Why the camera isn't showing: the engine then shows the sample picture with a message. */
type Trouble = 'denied' | 'missing' | 'unsupported' | 'failed';

interface WebcamState {
  capture: Capture | null;
  camera: Camera;
  trouble: Trouble | null;
  /** Which start this is, so a late answer from an old camera request is ignored. */
  attempt: number;
  startedAt: number;
  nudgedAt: number;
}

const MESSAGES: Record<Trouble, string> = {
  denied:
    "The camera is blocked, so the sample picture is showing. To use it, allow the camera for this site in the browser's settings, then reload the page.",
  missing: 'No camera was found, so the sample picture is showing.',
  unsupported:
    'This browser can only use the camera on a secure (https) page, so the sample picture is showing.',
  failed:
    "The camera couldn't start (another app may be using it), so the sample picture is showing.",
};

function troubleOf(error: unknown): Trouble {
  // On a plain http page browsers leave out the camera API; p5 then answers with its own
  // "not implemented" error.
  if (!window.isSecureContext || /not implemented/i.test(String(error))) return 'unsupported';
  const name = (error as { name?: string } | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'missing';
  return 'failed';
}

/** Which camera on a phone: the one facing you, or the one on the back. */
export type Camera = 'front' | 'back';

export interface WebcamSettings {
  mirror: boolean;
  camera: Camera;
}

export function readWebcamSettings(block: BlockInstance): WebcamSettings {
  return {
    mirror: block.settings?.mirror !== false, // mirrored unless turned off
    camera: block.settings?.camera === 'back' ? 'back' : 'front',
  };
}

function startCapture(
  p: p5,
  width: number,
  height: number,
  settings: WebcamSettings,
  state: WebcamState,
): void {
  // The same calls the sketch makes. The back camera is asked for by its facing mode.
  const type =
    settings.camera === 'back'
      ? { video: { facingMode: 'environment' }, audio: false }
      : (p.VIDEO as unknown as object);
  const attempt = ++state.attempt;
  state.startedAt = performance.now();
  state.trouble = null;
  state.capture = null;
  // p5 2.4.0 only logs a refused or missing camera. To notice, we watch the one camera request
  // createCapture makes (it calls getUserMedia right away), without asking a second time.
  const media = navigator.mediaDevices;
  let request: Promise<MediaStream> | undefined;
  const original = media?.getUserMedia;
  if (media && original) {
    media.getUserMedia = (constraints) => (request = original.call(media, constraints));
  }
  try {
    state.capture = p.createCapture(type as never, { flipped: settings.mirror }) as Capture;
  } catch {
    state.trouble = 'unsupported'; // no getUserMedia: not a secure page, or a very old browser
    return;
  } finally {
    if (media && original) media.getUserMedia = original;
  }
  state.capture.size(width, height);
  state.capture.hide();
  // Muted, so browsers let it play on its own (it has no sound anyway).
  (state.capture.elt as HTMLVideoElement).muted = true;
  request?.catch((error: unknown) => {
    if (state.attempt === attempt) state.trouble = troubleOf(error);
  });
}

function stopCapture(capture: Capture | null): void {
  if (!capture) return;
  const stream = (capture.elt as HTMLVideoElement).srcObject;
  if (stream instanceof MediaStream) {
    for (const track of stream.getTracks()) track.stop();
  }
  capture.remove();
}

function isReady(capture: p5.MediaElement): boolean {
  const video = capture.elt as HTMLVideoElement;
  return video.readyState >= 2 && video.videoWidth > 0;
}

export const webcam: FeedDefinition<WebcamState> = {
  type: 'webcam',
  component: 'feed',
  name: 'Webcam',
  description: "The computer's camera",
  inputs: [],
  outputs: [{ id: 'image', cable: 'image' }],
  setup(ctx, block) {
    const settings = readWebcamSettings(block);
    const state: WebcamState = {
      capture: null,
      camera: settings.camera,
      trouble: null,
      attempt: 0,
      startedAt: 0,
      nudgedAt: 0,
    };
    startCapture(ctx.p, ctx.width, ctx.height, settings, state);
    return state;
  },
  update(ctx, state, block) {
    const settings = readWebcamSettings(block);
    if (settings.camera !== state.camera) {
      // Another camera: only this one restarts.
      stopCapture(state.capture);
      state.camera = settings.camera;
      startCapture(ctx.p, ctx.width, ctx.height, settings, state);
    }
    if (state.trouble) return ctx.sampleImage();
    if (!state.capture) return null;
    // p5 reads `flipped` every frame, so mirroring changes without restarting the camera.
    state.capture.flipped = settings.mirror;
    // Safari can leave the camera's video paused after the permission prompt (p5 calls play()
    // once, while the prompt still has the page). Nudge it, at most twice a second.
    const elt = state.capture.elt as HTMLVideoElement;
    const now = performance.now();
    if (elt.srcObject && elt.paused && now - state.nudgedAt > 500) {
      state.nudgedAt = now;
      elt.play().catch(() => {});
    }
    if (!isReady(state.capture)) return null;
    // In p5 2.4.0, `img.copy(capture, ...)` crashes (p5.Image.copy reads the video's internal
    // canvas before it exists). `capture.get()` prepares that canvas first, so it works.
    return (state.capture as unknown as { get(): EngineImage }).get(); // get() is missing from p5 types
  },
  code(name, block) {
    const { mirror, camera } = readWebcamSettings(block);
    const which = camera === 'back' ? "the phone's back camera" : "the computer's camera";
    const type =
      camera === 'back' ? "{ video: { facingMode: 'environment' }, audio: false }" : 'VIDEO';
    return {
      globals: [`let ${name};`],
      setup: [
        mirror
          ? `// FEED: ${name}, ${which}, mirrored like a selfie`
          : `// FEED: ${name}, ${which}`,
        mirror
          ? `${name} = createCapture(${type}, { flipped: true });`
          : `${name} = createCapture(${type});`,
        `${name}.size(W, H);`,
        `${name}.hide();`,
      ],
      draw: ["// FEED: take this frame's picture from the camera", `frame = ${name}.get();`],
    };
  },
  problem(state) {
    if (state.trouble) return MESSAGES[state.trouble];
    const waiting = state.capture && !isReady(state.capture);
    if (waiting && performance.now() - state.startedAt > 1500) {
      return 'Waiting for the camera. If the browser asks, allow it.';
    }
    return null;
  },
  teardown(state) {
    state.attempt += 1; // ignore any answer still on its way
    stopCapture(state.capture);
  },
};
