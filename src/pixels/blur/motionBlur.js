// Motion blur: every pixel becomes the average of the pixels along a line through it
function motionBlur(img, trail, angle) {
  let w = img.width;
  let h = img.height;
  let stepX = cos(radians(angle));
  let stepY = sin(radians(angle));
  img.loadPixels();
  let original = img.pixels.slice();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let k = 0; k < trail; k++) {
        let t = k - (trail - 1) / 2; // from one end of the line to the other
        let fromX = constrain(floor(x + t * stepX + 0.5), 0, w - 1);
        let fromY = constrain(floor(y + t * stepY + 0.5), 0, h - 1);
        let j = (fromX + fromY * w) * 4;
        r += original[j];
        g += original[j + 1];
        b += original[j + 2];
      }
      let i = (x + y * w) * 4;
      img.pixels[i] = r / trail;
      img.pixels[i + 1] = g / trail;
      img.pixels[i + 2] = b / trail;
    }
  }
  img.updatePixels();
}
