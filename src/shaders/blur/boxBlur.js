// Box blur (shader): every pixel becomes the average of the square of pixels around it
function boxBlurFilter() {
  let radius = uniformFloat();
  filterColor.begin();
  let sum = [0, 0, 0, 0];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      let at = filterColor.texCoord + [dx, dy] * filterColor.texelSize;
      sum += getTexture(filterColor.canvasContent, at);
    }
  }
  let count = (2 * radius + 1) * (2 * radius + 1);
  filterColor.set(sum / count);
  filterColor.end();
}
