import type p5 from 'p5';
import type { BlockInstance } from '../../graph/types.ts';
import type { EngineImage, FeedDefinition } from '../types.ts';

interface WebcamState {
  capture: p5.MediaElement & { flipped?: boolean };
}

export interface WebcamSettings {
  mirror: boolean;
}

export function readWebcamSettings(block: BlockInstance): WebcamSettings {
  return { mirror: block.settings?.mirror !== false }; // mirrored unless turned off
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
    const { p, width, height } = ctx;
    const { mirror } = readWebcamSettings(block);
    const capture = p.createCapture(p.VIDEO, { flipped: mirror }) as WebcamState['capture'];
    capture.size(width, height);
    capture.hide();
    return { capture };
  },
  update(_ctx, state, block) {
    // p5 reads `flipped` every frame, so mirroring changes without restarting the camera.
    state.capture.flipped = readWebcamSettings(block).mirror;
    if (!isReady(state.capture)) return null;
    // In p5 2.4.0, `img.copy(capture, ...)` crashes (p5.Image.copy reads the video's internal
    // canvas before it exists). `capture.get()` prepares that canvas first, so it works.
    return (state.capture as unknown as { get(): EngineImage }).get(); // get() is missing from p5 types
  },
  code(name, block) {
    const { mirror } = readWebcamSettings(block);
    return {
      globals: [`let ${name};`],
      setup: [
        mirror
          ? `// FEED: ${name}, the computer's camera, mirrored like a selfie`
          : `// FEED: ${name}, the computer's camera`,
        mirror
          ? `${name} = createCapture(VIDEO, { flipped: true });`
          : `${name} = createCapture(VIDEO);`,
        `${name}.size(W, H);`,
        `${name}.hide();`,
      ],
      draw: ["// FEED: take this frame's picture from the camera", `frame = ${name}.get();`],
    };
  },
  teardown(state) {
    const stream = (state.capture.elt as HTMLVideoElement).srcObject;
    if (stream instanceof MediaStream) {
      for (const track of stream.getTracks()) track.stop();
    }
    state.capture.remove();
  },
};
