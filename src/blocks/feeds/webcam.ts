import type p5 from 'p5';
import type { BlockInstance } from '../../graph/types.ts';
import type { EngineImage, FeedDefinition } from '../types.ts';

type Capture = p5.MediaElement & { flipped?: boolean };

interface WebcamState {
  capture: Capture;
  camera: Camera;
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

function startCapture(p: p5, width: number, height: number, settings: WebcamSettings): Capture {
  // The same calls the sketch makes. The back camera is asked for by its facing mode.
  const type =
    settings.camera === 'back'
      ? { video: { facingMode: 'environment' }, audio: false }
      : (p.VIDEO as unknown as object);
  const capture = p.createCapture(type as never, { flipped: settings.mirror }) as Capture;
  capture.size(width, height);
  capture.hide();
  return capture;
}

function stopCapture(capture: Capture): void {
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
    return {
      capture: startCapture(ctx.p, ctx.width, ctx.height, settings),
      camera: settings.camera,
    };
  },
  update(ctx, state, block) {
    const settings = readWebcamSettings(block);
    if (settings.camera !== state.camera) {
      // Another camera: only this one restarts.
      stopCapture(state.capture);
      state.capture = startCapture(ctx.p, ctx.width, ctx.height, settings);
      state.camera = settings.camera;
    }
    // p5 reads `flipped` every frame, so mirroring changes without restarting the camera.
    state.capture.flipped = settings.mirror;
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
  teardown(state) {
    stopCapture(state.capture);
  },
};
