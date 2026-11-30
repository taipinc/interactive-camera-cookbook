// Posterize: round each color to one of a few levels, like a screen print
function posterize(img, levels) {
  let step = 255 / (levels - 1);
  img.loadPixels();
  for (let i = 0; i < img.pixels.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      let value = img.pixels[i + c];
      img.pixels[i + c] = floor(value / step + 0.5) * step;
    }
  }
  img.updatePixels();
}
