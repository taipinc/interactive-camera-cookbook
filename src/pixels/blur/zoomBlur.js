// Zoom blur: every pixel becomes the average of the pixels on the way to the center point
function zoomBlur(img, amount, centerX, centerY) {
  let w = img.width;
  let h = img.height;
  let cx = centerX * w;
  let cy = centerY * h;
  let samples = 16;
  img.loadPixels();
  let original = img.pixels.slice();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let k = 0; k < samples; k++) {
        let scale = 1 - (amount * k) / samples; // 1 is the pixel itself, smaller is nearer the center
        let fromX = constrain(floor(cx + (x + 0.5 - cx) * scale), 0, w - 1);
        let fromY = constrain(floor(cy + (y + 0.5 - cy) * scale), 0, h - 1);
        let j = (fromX + fromY * w) * 4;
        r += original[j];
        g += original[j + 1];
        b += original[j + 2];
      }
      let i = (x + y * w) * 4;
      img.pixels[i] = r / samples;
      img.pixels[i + 1] = g / samples;
      img.pixels[i + 2] = b / samples;
    }
  }
  img.updatePixels();
}
