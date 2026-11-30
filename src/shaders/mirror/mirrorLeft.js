// Mirror (shader): the left side is reflected onto the right, at the mirror line
function mirrorLeftFilter() {
  let position = uniformFloat();
  filterColor.begin();
  let size = filterColor.canvasSize;
  let pixel = floor(filterColor.texCoord * size);
  let line = floor(position * size.x);
  let mirrored = clamp(2 * line - 1 - pixel.x, 0, size.x - 1);
  let fromX = mix(pixel.x, mirrored, step(line, pixel.x)); // mirrored only on that side of the line
  let from = [fromX, pixel.y];
  filterColor.set(getTexture(filterColor.canvasContent, (from + 0.5) / size));
  filterColor.end();
}
