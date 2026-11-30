// Pixelate (shader): paint each block with the color of its top-left pixel
function pixelateFilter() {
  let size = uniformFloat();
  filterColor.begin();
  let pixel = floor(filterColor.texCoord * filterColor.canvasSize); // this pixel's x and y
  let corner = floor(pixel / size) * size; // the top-left pixel of its block
  filterColor.set(getTexture(filterColor.canvasContent, (corner + 0.5) / filterColor.canvasSize));
  filterColor.end();
}
