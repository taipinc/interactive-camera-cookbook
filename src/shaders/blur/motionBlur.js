// Motion blur (shader): every pixel becomes the average of the pixels along a line through it
function motionBlurFilter() {
  let trail = uniformFloat();
  let angle = uniformFloat();
  filterColor.begin();
  let size = filterColor.canvasSize;
  let pixel = floor(filterColor.texCoord * size);
  let direction = [cos(radians(angle)), sin(radians(angle))];
  let sum = [0, 0, 0, 0];
  for (let k = 0; k < trail; k++) {
    let t = k - (trail - 1) / 2; // from one end of the line to the other
    let from = clamp(floor(pixel + direction * t + 0.5), [0, 0], size - 1);
    sum += getTexture(filterColor.canvasContent, (from + 0.5) / size);
  }
  filterColor.set(sum / trail);
  filterColor.end();
}
