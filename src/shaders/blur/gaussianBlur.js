// Gaussian blur (shader): a soft average where near pixels count more than far ones
function gaussianBlurFilter() {
  let radius = uniformFloat();
  filterColor.begin();
  let spread = radius / 2;
  let sum = [0, 0, 0, 0];
  let total = 0;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      let weight =
        exp((-dx * dx) / (2 * spread * spread)) * exp((-dy * dy) / (2 * spread * spread));
      let at = filterColor.texCoord + [dx, dy] * filterColor.texelSize;
      sum += getTexture(filterColor.canvasContent, at) * weight;
      total += weight;
    }
  }
  filterColor.set(sum / total);
  filterColor.end();
}
