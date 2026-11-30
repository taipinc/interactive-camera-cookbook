import { jsString } from '../../codegen/names.ts';
import type p5 from 'p5';
import type { EngineImage, FeedDefinition } from '../types.ts';
import { fileNameOf, mediaFile } from './media.ts';

interface ImageFileState {
  url: string | null;
  image: EngineImage | null;
  failed: string | null;
}

export const imageFile: FeedDefinition<ImageFileState> = {
  type: 'imageFile',
  component: 'feed',
  name: 'Image file',
  description: 'A picture from your computer',
  inputs: [],
  outputs: [{ id: 'image', cable: 'image' }],
  setup() {
    return { url: null, image: null, failed: null };
  },
  update(ctx, state, block) {
    const url = mediaFile(block.id)?.url ?? null;
    if (url !== state.url) {
      state.url = url;
      state.image = null;
      state.failed = null;
      if (url) {
        const name = mediaFile(block.id)?.name ?? 'this file';
        // The same steps as the sketch: load, then resize once to the working size.
        (ctx.p.loadImage(url) as unknown as Promise<p5.Image>).then(
          (image) => {
            if (state.url !== url) return; // another file was chosen meanwhile
            image.resize(ctx.width, ctx.height);
            state.image = image;
          },
          () => {
            if (state.url === url) {
              state.failed = `Couldn't open ${name} as a picture. JPG, PNG, GIF and WebP files work.`;
            }
          },
        );
      }
    }
    return state.image;
  },
  problem(state) {
    return state.failed;
  },
  code(name, block) {
    const file = fileNameOf(block.settings, 'photo.jpg');
    return {
      globals: [`let ${name};`],
      setup: [
        `// FEED: ${name}, the picture in ${file} (add the file to your sketch first)`,
        `${name} = await loadImage(${jsString(file)});`,
        `${name}.resize(W, H);`,
      ],
      draw: ['// FEED: start from a fresh copy of the picture', `frame = ${name}.get();`],
      asyncSetup: true,
    };
  },
};
