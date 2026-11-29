import pkg from '../package.json';
import { P5_VERSION } from './p5Version.ts';

describe('P5_VERSION', () => {
  it('matches the exact p5 version installed for the preview engine', () => {
    expect(pkg.dependencies.p5).toBe(P5_VERSION);
  });
});
