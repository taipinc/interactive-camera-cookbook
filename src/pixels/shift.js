// Shift: slide the picture sideways and up or down; what leaves one edge comes back on the other
function shift(img, across, down) {
  let dx = floor(across * img.width);
  let dy = floor(down * img.height);
  img.loadPixels();
  let original = img.pixels.slice();
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      let fromX = (x - dx + img.width) % img.width;
      let fromY = (y - dy + img.height) % img.height;
      let i = (x + y * img.width) * 4;
      let j = (fromX + fromY * img.width) * 4;
      img.pixels[i] = original[j];
      img.pixels[i + 1] = original[j + 1];
      img.pixels[i + 2] = original[j + 2];
    }
  }
  img.updatePixels();
}
