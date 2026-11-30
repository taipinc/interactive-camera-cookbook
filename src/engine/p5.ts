// The engine imports p5 only through this file.
//
// p5 2.4.0's ES module build still has code that refers to a global `p5` (for example
// MediaElement.get(), used by the Webcam feed). The classic <script> build, which students
// use in the p5.js web editor, defines `window.p5`; the module build doesn't. Defining it here
// makes the engine run p5 the same way the generated sketch does. Recheck on p5 upgrades.
import p5 from 'p5';

const scope = globalThis as unknown as { p5?: typeof p5 };
scope.p5 ??= p5;

// The module build checks the arguments of every p5 call ("friendly errors"); p5.min.js, which
// students use, doesn't. Off here too: it would make pixel loops calling floor() or constrain()
// several times slower than in the student's sketch.
(p5 as unknown as { disableFriendlyErrors: boolean }).disableFriendlyErrors = true;

export default p5;
