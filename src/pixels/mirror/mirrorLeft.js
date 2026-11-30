// Mirror: the left side is reflected onto the right, at the mirror line
function mirrorLeft(img, position) {
  let line = floor(position * img.width);
  img.loadPixels();
  for (let y = 0; y < img.height; y++) {
    for (let x = line; x < img.width; x++) {
      let fromX = constrain(2 * line - 1 - x, 0, img.width - 1);
      let i = (x + y * img.width) * 4;
      let j = (fromX + y * img.width) * 4;
      img.pixels[i] = img.pixels[j];
      img.pixels[i + 1] = img.pixels[j + 1];
      img.pixels[i + 2] = img.pixels[j + 2];
    }
  }
  img.updatePixels();
}
