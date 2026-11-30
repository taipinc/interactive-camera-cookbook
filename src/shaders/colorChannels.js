// Color channels (shader): turn the red, green and blue light of every pixel up or down
function colorChannelsFilter() {
  let red = uniformFloat();
  let green = uniformFloat();
  let blue = uniformFloat();
  filterColor.begin();
  let original = getTexture(filterColor.canvasContent, filterColor.texCoord);
  let r = clamp(original.r * red, 0, 1);
  let g = clamp(original.g * green, 0, 1);
  let b = clamp(original.b * blue, 0, 1);
  filterColor.set([r, g, b, original.a]);
  filterColor.end();
}
