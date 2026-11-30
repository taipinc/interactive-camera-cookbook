// Shift (shader): slide the picture sideways and up or down; what leaves one edge comes back
function shiftFilter() {
  let across = uniformFloat();
  let down = uniformFloat();
  filterColor.begin();
  let size = filterColor.canvasSize;
  let pixel = floor(filterColor.texCoord * size);
  let moved = floor([across, down] * size);
  let from = mod(pixel - moved + size, size);
  filterColor.set(getTexture(filterColor.canvasContent, (from + 0.5) / size));
  filterColor.end();
}
