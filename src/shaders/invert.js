// Invert (shader): the graphics card flips every color at once, mixed in by amount from 0 to 1
function invertFilter() {
  let amount = uniformFloat();
  filterColor.begin();
  let original = getTexture(filterColor.canvasContent, filterColor.texCoord);
  let flipped = [1 - original.r, 1 - original.g, 1 - original.b, original.a];
  filterColor.set(mix(original, flipped, amount));
  filterColor.end();
}
