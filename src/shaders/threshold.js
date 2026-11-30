// Threshold (shader): pixels brighter than the level turn white, all others black
function thresholdFilter() {
  let level = uniformFloat();
  filterColor.begin();
  let original = getTexture(filterColor.canvasContent, filterColor.texCoord);
  let gray = 0.299 * original.r + 0.587 * original.g + 0.114 * original.b;
  let value = step(level, gray); // 1 when gray is at least the level, else 0
  filterColor.set([value, value, value, original.a]);
  filterColor.end();
}
