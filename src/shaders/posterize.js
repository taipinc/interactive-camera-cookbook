// Posterize (shader): round each color to one of a few levels, like a screen print
function posterizeFilter() {
  let levels = uniformFloat();
  filterColor.begin();
  let original = getTexture(filterColor.canvasContent, filterColor.texCoord);
  let size = 1 / (levels - 1);
  let r = floor(original.r / size + 0.5) * size;
  let g = floor(original.g / size + 0.5) * size;
  let b = floor(original.b / size + 0.5) * size;
  filterColor.set([r, g, b, original.a]);
  filterColor.end();
}
