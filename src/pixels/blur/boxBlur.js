// Box blur: every pixel becomes the average of the square of pixels around it
function boxBlur(img, radius) {
  let w = img.width;
  let h = img.height;
  let across = []; // first blur each row, keeping the exact averages
  img.loadPixels();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let d = -radius; d <= radius; d++) {
          let fromX = constrain(x + d, 0, w - 1);
          sum += img.pixels[(fromX + y * w) * 4 + c];
        }
        across[(x + y * w) * 4 + c] = sum / (2 * radius + 1);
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
          sum += across[(x + fromY * w) * 4 + c];
        }
        img.pixels[(x + y * w) * 4 + c] = sum / (2 * radius + 1);
      }
    }
  }
  img.updatePixels();
}
