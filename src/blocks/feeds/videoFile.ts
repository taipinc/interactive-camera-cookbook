import { jsString } from '../../codegen/names.ts';
import type p5 from 'p5';
import type { BlockInstance } from '../../graph/types.ts';
import type { EngineImage, FeedDefinition } from '../types.ts';
import { fileNameOf, mediaFile } from './media.ts';

export interface VideoSettings {
  loop: boolean;
  /** Playback speed: 1 is normal. */
  speed: number;
}

export const SPEEDS = [0.25, 0.5, 1, 1.5, 2];

export function readVideoSettings(block: BlockInstance): VideoSettings {
  const s = block.settings ?? {};
  return {
    loop: s.loop !== false,
    speed: typeof s.speed === 'number' && SPEEDS.includes(s.speed) ? s.speed : 1,
  };
}

interface VideoFileState {
  url: string | null;
  video: p5.MediaElement | null;
  playing: string;
  failed: string | null;
}

function isReady(video: p5.MediaElement): boolean {
  const elt = video.elt as HTMLVideoElement;
  return elt.readyState >= 2 && elt.videoWidth > 0;
}

export const videoFile: FeedDefinition<VideoFileState> = {
  type: 'videoFile',
  component: 'feed',
  name: 'Video file',
  description: 'A video from your computer',
  inputs: [],
  outputs: [{ id: 'image', cable: 'image' }],
  setup() {
    return { url: null, video: null, playing: '', failed: null };
  },
  update(ctx, state, block) {
    const url = mediaFile(block.id)?.url ?? null;
    if (url !== state.url) {
      state.video?.remove();
      state.video = null;
      state.playing = '';
      state.failed = null;
      state.url = url;
      if (url) {
        const name = mediaFile(block.id)?.name ?? 'this video';
        const video = ctx.p.createVideo(url);
        // p5 loads the file through <source> elements, whose errors don't reach the video
        // element's own `error` event: listen on both.
        const fail = () => {
          if (state.url !== url) return;
          state.failed = `This browser can't play ${name}. MP4 videos (H.264) play everywhere.`;
        };
        const elt = video.elt as HTMLVideoElement;
        elt.addEventListener('error', fail);
        for (const source of elt.querySelectorAll('source')) source.addEventListener('error', fail);
        (video.elt as HTMLVideoElement).muted = true; // muted videos may play on their own
        (video.elt as HTMLVideoElement).playsInline = true;
        video.size(ctx.width, ctx.height);
        video.hide();
        state.video = video;
      }
    }
    const video = state.video;
    if (!video || state.failed) return null;
    const { loop, speed } = readVideoSettings(block);
    const wanted = `${loop}:${speed}`;
    if (state.playing !== wanted) {
      if (loop) video.loop();
      else {
        video.noLoop();
        video.play();
      }
      video.speed(speed);
      state.playing = wanted;
    }
    if (!isReady(video)) return null;
    return (video as unknown as { get(): EngineImage }).get();
  },
  problem(state) {
    return state.failed;
  },
  teardown(state) {
    state.video?.remove();
  },
  code(name, block) {
    const file = fileNameOf(block.settings, 'video.mp4');
    const { loop, speed } = readVideoSettings(block);
    const how = [loop ? 'looping' : 'playing once', speed === 1 ? '' : `at ${speed} times speed`]
      .filter(Boolean)
      .join(', ');
    return {
      globals: [`let ${name};`],
      setup: [
        `// FEED: ${name}, the video in ${file} (add the file to your sketch first), ${how}`,
        `${name} = createVideo(${jsString(file)});`,
        `${name}.size(W, H);`,
        `${name}.elt.muted = true; // muted videos are allowed to start on their own`,
        loop ? `${name}.loop();` : `${name}.play();`,
        ...(speed === 1 ? [] : [`${name}.speed(${speed});`]),
        `${name}.hide();`,
      ],
      draw: ["// FEED: take this frame's picture from the video", `frame = ${name}.get();`],
    };
  },
};
