// Mirror (shader): the bottom is reflected onto the top, at the mirror line
function mirrorBottomFilter() {
  let position = uniformFloat();
  filterColor.begin();
  let size = filterColor.canvasSize;
  let pixel = floor(filterColor.texCoord * size);
  let line = floor(position * size.y);
  let mirrored = clamp(2 * line - 1 - pixel.y, 0, size.y - 1);
  let fromY = mix(pixel.y, mirrored, 1 - step(line, pixel.y)); // mirrored only on that side of the line
  let from = [pixel.x, fromY];
  filterColor.set(getTexture(filterColor.canvasContent, (from + 0.5) / size));
  filterColor.end();
}
