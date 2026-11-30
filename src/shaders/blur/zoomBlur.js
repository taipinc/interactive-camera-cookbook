// Zoom blur (shader): every pixel becomes the average of the pixels on the way to the center point
function zoomBlurFilter() {
  let amount = uniformFloat();
  let centerX = uniformFloat();
  let centerY = uniformFloat();
  filterColor.begin();
  let size = filterColor.canvasSize;
  let center = [centerX, centerY] * size;
  let samples = 16;
  let sum = [0, 0, 0, 0];
  for (let k = 0; k < samples; k++) {
    let scale = 1 - (amount * k) / samples; // 1 is the pixel itself, smaller is nearer the center
    let at = center + (filterColor.texCoord * size - center) * scale;
    let from = clamp(floor(at), [0, 0], size - 1);
    sum += getTexture(filterColor.canvasContent, (from + 0.5) / size);
  }
  filterColor.set(sum / samples);
  filterColor.end();
}
