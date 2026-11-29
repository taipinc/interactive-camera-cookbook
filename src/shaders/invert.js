// Invert (shader): the graphics card flips every color at once, mixed in by amount from 0 to 1
function invertFilter() {
  let amount = uniformFloat();
  filterColor.begin();
  let color = getTexture(filterColor.canvasContent, filterColor.texCoord);
  let flipped = [1 - color.r, 1 - color.g, 1 - color.b, color.a];
  filterColor.set(mix(color, flipped, amount));
  filterColor.end();
}
