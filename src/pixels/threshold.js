// Threshold: pixels brighter than the level turn white, all others black
function threshold(img, level) {
  img.loadPixels();
  for (let i = 0; i < img.pixels.length; i += 4) {
    let gray = 0.299 * img.pixels[i] + 0.587 * img.pixels[i + 1] + 0.114 * img.pixels[i + 2];
    let value = 0;
    if (gray >= level * 255) {
      value = 255;
    }
    img.pixels[i] = value;
    img.pixels[i + 1] = value;
    img.pixels[i + 2] = value;
  }
  img.updatePixels();
}
