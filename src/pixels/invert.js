// Invert: flip every color (255 minus the value), mixed in by amount from 0 to 1
function invert(img, amount) {
  img.loadPixels();
  for (let i = 0; i < img.pixels.length; i += 4) {
    let r = img.pixels[i];
    let g = img.pixels[i + 1];
    let b = img.pixels[i + 2];
    img.pixels[i] = (1 - amount) * r + amount * (255 - r);
    img.pixels[i + 1] = (1 - amount) * g + amount * (255 - g);
    img.pixels[i + 2] = (1 - amount) * b + amount * (255 - b);
  }
  img.updatePixels();
}
