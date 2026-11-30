// The built-in sample picture: a small drawn scene used to show what each Modifier does (in the
// add menu) and, later, as the picture when no camera is available. Drawn in code, so it has no
// licensing questions; it has soft gradients, hard edges, fine detail and pure colors, so every
// effect shows clearly on it.

export const SAMPLE_WIDTH = 160;
export const SAMPLE_HEIGHT = 120;

export function drawSample(ctx: CanvasRenderingContext2D, w = SAMPLE_WIDTH, h = SAMPLE_HEIGHT) {
  const sx = w / 160;
  const sy = h / 120;
  ctx.save();
  ctx.scale(sx, sy);

  // Sky: deep blue at the top to a warm haze at the horizon.
  const sky = ctx.createLinearGradient(0, 0, 0, 80);
  sky.addColorStop(0, '#2b4fa8');
  sky.addColorStop(0.65, '#8fb6e8');
  sky.addColorStop(1, '#f4d7a8');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 160, 80);

  // Sun with a soft glow.
  const glow = ctx.createRadialGradient(118, 30, 4, 118, 30, 30);
  glow.addColorStop(0, 'rgba(255, 236, 160, 0.9)');
  glow.addColorStop(1, 'rgba(255, 236, 160, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(80, 0, 80, 70);
  ctx.fillStyle = '#ffd84a';
  ctx.beginPath();
  ctx.arc(118, 30, 11, 0, Math.PI * 2);
  ctx.fill();

  // Two rows of hills.
  ctx.fillStyle = '#4f8f5a';
  ctx.beginPath();
  ctx.moveTo(0, 74);
  ctx.bezierCurveTo(30, 52, 60, 60, 90, 70);
  ctx.bezierCurveTo(115, 78, 140, 58, 160, 64);
  ctx.lineTo(160, 120);
  ctx.lineTo(0, 120);
  ctx.fill();
  ctx.fillStyle = '#2f6b3c';
  ctx.beginPath();
  ctx.moveTo(0, 92);
  ctx.bezierCurveTo(40, 78, 80, 96, 120, 86);
  ctx.bezierCurveTo(140, 82, 150, 84, 160, 86);
  ctx.lineTo(160, 120);
  ctx.lineTo(0, 120);
  ctx.fill();

  // A house: hard edges and a red roof.
  ctx.fillStyle = '#f2efe6';
  ctx.fillRect(22, 70, 26, 20);
  ctx.fillStyle = '#d33b2c';
  ctx.beginPath();
  ctx.moveTo(18, 71);
  ctx.lineTo(35, 58);
  ctx.lineTo(52, 71);
  ctx.fill();
  ctx.fillStyle = '#2a2a2a';
  ctx.fillRect(31, 78, 7, 12);
  ctx.fillStyle = '#6fc3ff';
  ctx.fillRect(41, 75, 5, 5);

  // Fine stripes (a fence): detail that blurs and pixelates visibly.
  ctx.fillStyle = '#fafafa';
  for (let x = 56; x < 104; x += 3) ctx.fillRect(x, 84, 1, 9);
  ctx.fillRect(56, 86, 48, 1);

  // Pure color patches along the bottom, and black and white.
  const patches = ['#ff0000', '#00c000', '#0040ff', '#ffff00', '#ff00ff', '#00ffff'];
  patches.forEach((color, i) => {
    ctx.fillStyle = color;
    ctx.fillRect(4 + i * 14, 104, 12, 12);
  });
  ctx.fillStyle = '#000000';
  ctx.fillRect(92, 104, 12, 12);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(106, 104, 12, 12);

  // A bold shape with a gradient: a ball.
  const ball = ctx.createRadialGradient(136, 96, 2, 140, 100, 16);
  ball.addColorStop(0, '#ffe2f0');
  ball.addColorStop(1, '#b0207a');
  ctx.fillStyle = ball;
  ctx.beginPath();
  ctx.arc(140, 100, 13, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

let cached: ImageData | null = null;

/** The sample picture's pixels at 160 by 120 (drawn once). */
export function sampleImageData(): ImageData | null {
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = SAMPLE_WIDTH;
  canvas.height = SAMPLE_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null; // no canvas (tests in a simulated DOM)
  drawSample(ctx);
  cached = ctx.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
  return cached;
}
