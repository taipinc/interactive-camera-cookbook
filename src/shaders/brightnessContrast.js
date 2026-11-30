// Brightness and contrast (shader): spread colors away from middle gray, then lighten or darken
function brightnessContrastFilter() {
  let brightness = uniformFloat();
  let contrast = uniformFloat();
  filterColor.begin();
  let original = getTexture(filterColor.canvasContent, filterColor.texCoord);
  let r = (original.r - 0.5) * contrast + 0.5 + brightness;
  let g = (original.g - 0.5) * contrast + 0.5 + brightness;
  let b = (original.b - 0.5) * contrast + 0.5 + brightness;
  filterColor.set([clamp(r, 0, 1), clamp(g, 0, 1), clamp(b, 0, 1), original.a]);
  filterColor.end();
}
