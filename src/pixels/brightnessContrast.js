// Brightness and contrast: spread colors away from middle gray, then lighten or darken them
function brightnessContrast(img, brightness, contrast) {
  img.loadPixels();
  for (let i = 0; i < img.pixels.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      let value = img.pixels[i + c];
      img.pixels[i + c] = (value - 127.5) * contrast + 127.5 + brightness * 255;
    }
  }
  img.updatePixels();
}
