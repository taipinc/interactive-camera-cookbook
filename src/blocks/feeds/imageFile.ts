import { jsString } from '../../codegen/names.ts';
import type p5 from 'p5';
import type { EngineImage, FeedDefinition } from '../types.ts';
import { fileNameOf, mediaFile } from './media.ts';

interface ImageFileState {
  url: string | null;
  image: EngineImage | null;
}

export const imageFile: FeedDefinition<ImageFileState> = {
  type: 'imageFile',
  component: 'feed',
  name: 'Image file',
  description: 'A picture from your computer',
  inputs: [],
  outputs: [{ id: 'image', cable: 'image' }],
  setup() {
    return { url: null, image: null };
  },
  update(ctx, state, block) {
    const url = mediaFile(block.id)?.url ?? null;
    if (url !== state.url) {
      state.url = url;
      state.image = null;
      if (url) {
        // The same steps as the sketch: load, then resize once to the working size.
        void (ctx.p.loadImage(url) as unknown as Promise<p5.Image>).then((image) => {
          if (state.url !== url) return; // another file was chosen meanwhile
          image.resize(ctx.width, ctx.height);
          state.image = image;
        });
      }
    }
    return state.image;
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
