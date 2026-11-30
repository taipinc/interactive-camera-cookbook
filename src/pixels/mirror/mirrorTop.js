// Mirror: the top is reflected onto the bottom, at the mirror line
function mirrorTop(img, position) {
  let line = floor(position * img.height);
  img.loadPixels();
  for (let y = line; y < img.height; y++) {
    let fromY = constrain(2 * line - 1 - y, 0, img.height - 1);
    for (let x = 0; x < img.width; x++) {
      let i = (x + y * img.width) * 4;
      let j = (x + fromY * img.width) * 4;
      img.pixels[i] = img.pixels[j];
      img.pixels[i + 1] = img.pixels[j + 1];
      img.pixels[i + 2] = img.pixels[j + 2];
    }
  }
  img.updatePixels();
}
