// Gaussian blur: a soft average where near pixels count more than far ones
function gaussianBlur(img, radius) {
  let w = img.width;
  let h = img.height;
  // how much a pixel d steps away counts: a bell curve as wide as half the radius
  let spread = radius / 2;
  let weights = [];
  let total = 0;
  for (let d = -radius; d <= radius; d++) {
    let weight = exp((-d * d) / (2 * spread * spread));
    weights.push(weight);
    total += weight;
  }
  let across = []; // first blur each row, keeping the exact averages
  img.loadPixels();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let d = -radius; d <= radius; d++) {
          let fromX = constrain(x + d, 0, w - 1);
          sum += img.pixels[(fromX + y * w) * 4 + c] * weights[d + radius];
        }
        across[(x + y * w) * 4 + c] = sum / total;
      }
    }
  }
  // then blur each column of the row averages
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let d = -radius; d <= radius; d++) {
          let fromY = constrain(y + d, 0, h - 1);
          sum += across[(x + fromY * w) * 4 + c] * weights[d + radius];
        }
        img.pixels[(x + y * w) * 4 + c] = sum / total;
      }
    }
  }
  img.updatePixels();
}
