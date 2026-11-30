// Color channels: turn the red, green and blue light of every pixel up or down
function colorChannels(img, red, green, blue) {
  img.loadPixels();
  for (let i = 0; i < img.pixels.length; i += 4) {
    img.pixels[i] = img.pixels[i] * red;
    img.pixels[i + 1] = img.pixels[i + 1] * green;
    img.pixels[i + 2] = img.pixels[i + 2] * blue;
  }
  img.updatePixels();
}
