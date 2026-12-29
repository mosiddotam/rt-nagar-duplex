export const DAY_WARM_ORIGINS = Object.freeze(["F4-Hall", "F4-Open-lounge", "F4-Landing"]);
const luminance = rgb => rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
const triple = value => Array.isArray(value) && value.length === 3 &&
  value.every(n => Number.isFinite(n) && n >= 0);

export function validateDayWarm(layout, commonTints = null) {
  if (!layout || !triple(layout.range) || !Array.isArray(layout.tint) ||
      layout.tint.length !== 3 || !layout.tint.every(triple))
    throw Error("Day-warm light requires three finite ranges and linear tints");
  if (!Array.isArray(layout.origins) || layout.origins.join("/") !== DAY_WARM_ORIGINS.join("/"))
    throw Error("Day-warm origins must be Hall, Open lounge, Landing in that order");
  for (const [i, tint] of layout.tint.entries()) {
    if (Math.abs(luminance(tint) - 1) > .005)
      throw Error("Day-warm tint must preserve luminance: " + layout.origins[i]);
    if (commonTints && (!triple(commonTints[i]) ||
        tint.some((v, channel) => Math.abs(v - commonTints[i][channel]) > 1e-6)))
      throw Error("Day-warm origin tint changes at a receiver border: " + layout.origins[i]);
  }
  return layout;
}

export function decodeDayWarm(packed, layout, enabled = [true, true, true]) {
  validateDayWarm(layout);
  if (!packed || packed.length < 3 ||
      ![0, 1, 2].every(i => Number.isFinite(packed[i]) && packed[i] >= 0 && packed[i] <= 1))
    throw Error("Day-warm texels/vertices must be normalised sqrt-coded values");
  if (!Array.isArray(enabled) || enabled.length !== 3 ||
      !enabled.every(value => typeof value === "boolean"))
    throw Error("Day-warm origin switches must have three boolean states");
  const rgb = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const light = enabled[i] ? packed[i] ** 2 * layout.range[i] : 0;
    for (let channel = 0; channel < 3; channel++) rgb[channel] += light * layout.tint[i][channel];
  }
  return rgb;
}

export function sampleDayWarm(corners, x, y, layout, enabled) {
  if (!Array.isArray(corners) || corners.length !== 4 ||
      ![x, y].every(v => Number.isFinite(v) && v >= 0 && v <= 1))
    throw Error("Day-warm bilinear sampling needs four corners and normalised fractions");
  const weights = [(1 - x) * (1 - y), x * (1 - y), (1 - x) * y, x * y];
  const rgb = [0, 0, 0];
  corners.forEach((corner, i) => {
    const decoded = decodeDayWarm(corner, layout, enabled);
    for (let channel = 0; channel < 3; channel++) rgb[channel] += decoded[channel] * weights[i];
  });
  return rgb;
}

export function sampleDayWarmProbes(samples, weights, enabled = [true, true, true]) {
  if (!Array.isArray(samples) || samples.length === 0 ||
      !Array.isArray(weights) || weights.length !== samples.length ||
      !weights.every(value => Number.isFinite(value) && value >= 0) ||
      Math.abs(weights.reduce((sum, value) => sum + value, 0) - 1) > 1e-6)
    throw Error("Day-warm probes need matching nonnegative interpolation weights summing to one");
  const commonTints = validateDayWarm(samples[0]?.layout).tint;
  const rgb = [0, 0, 0];
  samples.forEach((sample, index) => {
    const layout = validateDayWarm(sample?.layout, commonTints);
    if (!["uint8", "normalized"].includes(sample.encoding))
      throw Error("Day-warm probe encoding must explicitly be uint8 or normalized");
    const packed = sample.packed;
    if (!packed || packed.length < 3 ||
        ![0, 1, 2].every(i => Number.isFinite(packed[i]) && packed[i] >= 0 &&
          (sample.encoding === "uint8" ?
            Number.isInteger(packed[i]) && packed[i] <= 255 : packed[i] <= 1)))
      throw Error("Day-warm probe values do not match their declared encoding");
    const decoded = decodeDayWarm([0, 1, 2].map(i =>
      packed[i] / (sample.encoding === "uint8" ? 255 : 1)), layout, enabled);
    for (let channel = 0; channel < 3; channel++) rgb[channel] += decoded[channel] * weights[index];
  });
  return rgb;
}

export function spatialProbeWeights(points, position, visible) {
  const coordinates = value => Array.isArray(value) && value.length === 3 &&
    value.every(Number.isFinite);
  if (!Array.isArray(points) || points.length === 0 ||
      !points.every(point => coordinates(point?.position)) || !coordinates(position))
    throw Error("Spatial probes require finite positions in one shared coordinate system");
  if (typeof visible !== "function")
    throw Error("Spatial probes require a wall-visibility check");
  const candidates = [];
  const radiusSquared = 1.8 ** 2;
  points.forEach(point => {
    const distanceSquared = point.position.reduce((sum, value, axis) =>
      sum + (value - position[axis]) ** 2, 0);
    if (distanceSquared >= radiusSquared) return;
    const seen = visible(point, position);
    if (typeof seen !== "boolean")
      throw Error("Spatial probe visibility must be a boolean");
    if (!seen) return;
    // The weight vanishes smoothly at the support edge, without switching nearest probes.
    const weight = (1 - distanceSquared / radiusSquared) ** 2 / (distanceSquared + .0025);
    candidates.push({point, weight});
  });
  const total = candidates.reduce((sum, candidate) => sum + candidate.weight, 0);
  if (!total) throw Error("No visible spatial probes cover this position");
  return {
    samples: candidates.map(candidate => candidate.point),
    weights: candidates.map(candidate => candidate.weight / total),
  };
}

export const DAY_WARM_DECODE_GLSL = `
uniform vec3 dayWarmRanges;
uniform vec3 dayWarmEnabled;
uniform vec3 dayWarmHallTint;
uniform vec3 dayWarmGalleryTint;
uniform vec3 dayWarmLandingTint;
vec3 decodedDayWarm(vec3 encoded) {
  vec3 energy=encoded*encoded*dayWarmRanges*dayWarmEnabled;
  return energy.x*dayWarmHallTint+energy.y*dayWarmGalleryTint+energy.z*dayWarmLandingTint;
}
`;

export const DAY_WARM_GLSL = DAY_WARM_DECODE_GLSL + `
vec3 sampledDayWarm(sampler2D image,vec2 uv) {
  vec2 size=vec2(textureSize(image,0));
  vec2 at=clamp(uv,vec2(0.),vec2(1.))*size-.5,base=floor(at),f=fract(at);
  vec2 a=(clamp(base,vec2(0.),size-1.)+.5)/size;
  vec2 b=(clamp(base+vec2(1.,0.),vec2(0.),size-1.)+.5)/size;
  vec2 c=(clamp(base+vec2(0.,1.),vec2(0.),size-1.)+.5)/size;
  vec2 d=(clamp(base+vec2(1.,1.),vec2(0.),size-1.)+.5)/size;
  return mix(mix(decodedDayWarm(texture2D(image,a).rgb),decodedDayWarm(texture2D(image,b).rgb),f.x),
    mix(decodedDayWarm(texture2D(image,c).rgb),decodedDayWarm(texture2D(image,d).rgb),f.x),f.y);
}
`;
