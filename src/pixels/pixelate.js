// Pixelate: paint each block with the color of its top-left pixel
function pixelate(img, size) {
  img.loadPixels();
  for (let y = 0; y < img.height; y += size) {
    for (let x = 0; x < img.width; x += size) {
      let i = (x + y * img.width) * 4;
      for (let dy = 0; dy < size && y + dy < img.height; dy++) {
        for (let dx = 0; dx < size && x + dx < img.width; dx++) {
          let j = (x + dx + (y + dy) * img.width) * 4;
          img.pixels[j] = img.pixels[i];
          img.pixels[j + 1] = img.pixels[i + 1];
          img.pixels[j + 2] = img.pixels[i + 2];
        }
      }
    }
  }
  img.updatePixels();
}
