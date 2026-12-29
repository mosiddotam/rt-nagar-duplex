import {DAY_WARM_ORIGINS, DAY_WARM_DECODE_GLSL, validateDayWarm} from "./day-warm.mjs";

export const DAYLIGHT_GLSL = `vec3 compressedDaylight(vec3 light,float ceiling){
  float luminance=max(dot(light,vec3(.2126,.7152,.0722)),0.);
  return ceiling>0.?light/(1.+luminance/ceiling):light;
}`;

export function daylightScale(rgb, ceiling) {
  return ceiling > 0 ? 1 / (1 + Math.max(rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722, 0) / ceiling) : 1;
}

// A room with its lamps off is dark, not black: a rest of lamp light comes round from the rooms next door, and the
// city adds a little where the daylight would fall. By day the windows light it well enough.
// At night the lamps themselves are set low, so the share is larger; in all it stays near 5 % of the evening's lamp light.
// The theater is dark blue cloth under a black ceiling and swallows most of it.
// The light strips under the ceiling are baked into the walls beside them: LAMP_CEILING keeps them from glowing while they are off.
const LAMP_REST = {evening: .1, night: .34}, THEATER_REST = {evening: .4, night: .9};
const LAMP_CEILING = .04;
// Living, dining, kitchen, hall and landing have no walls between them. A dark one gets more from a lit one beside it, so the border is softer.
const BESIDE_REST = {evening: .28, night: .5}, BESIDE_CEILING = .14;
const OPEN_ZONES = {
  Living: ["Dining", "Kitchen", "Hall", "Bedroom-lobby", "Open-lounge", "Landing"], Dining: ["Living", "Kitchen"], Kitchen: ["Living", "Dining"],
  Hall: ["Living"], "Bedroom-lobby": ["Living"], "Open-lounge": ["Living", "Landing"], Landing: ["Living", "Open-lounge"],
};

export function openNeighbours(id) {
  return (OPEN_ZONES[id.slice(3)] || []).map(name => id.slice(0, 3) + name);
}
const CITY_WEIGHT = .05, CITY_CEILING = .012;

export function presetLampCeiling(preset, disabled) {
  return disabled && preset !== "day" ? disabled === "beside" ? BESIDE_CEILING : LAMP_CEILING : 0;
}

export function moonlitRoom(definition) {
  return false;
}

function blindVisibility(definition, shade) {
  if (!Number.isFinite(shade) || shade < 0 || shade > 1)
    throw Error("Blind shade must be between zero and one: " + shade);
  return 1 - shade * (definition.id === "F5-Home-theater" ? .95 : .65);
}

export function presetDayCeiling(preset, definition, shade = 0, disabled = false) {
  const visibility = blindVisibility(definition, shade);
  if (preset === "night" && disabled && definition.indian) return CITY_CEILING * visibility;
  if (preset === "evening" && definition.indian) return (definition.id === "terrace" ? .035 : .03) * visibility;
  return (preset === "day" && definition.indian) ||
    (preset === "night" && moonlitRoom(definition)) ? (definition.id === "terrace" ? 1.5 : 3) * visibility : 0;
}

export function presetLightWeights(preset, fire, definition, disabled = false, shade = 0) {
  const visibility = blindVisibility(definition, shade);
  const settings = {
    evening: [.10, .72, .72, fire ? 1.25 : 0],
    day: [.7, .3, .3, fire ? .4 : 0],
    night: [0, .18, .24, fire ? 2 : 0],
  }[preset];
  if (!settings) throw Error("Unknown lighting preset: " + preset);
  const terrace = definition.id === "terrace";
  const lowerDay = definition.floor === "F4" && preset === "day";
  const nativeDay = definition.indian && preset === "day";
  const enclosed = ["F4-Bath-2", "F4-Common-WC", "F4-Closet", "F4-Master-bath", "F5-Bathroom", "F5-Home-theater"].includes(definition.id);
  return settings.map((value, index) => {
    if (index === 0 && preset === "night" && moonlitRoom(definition))
      value = (definition.indian ? 6.3 : .7) * .04;
    if (index === 0 && preset === "evening" && definition.id === "F4-shell") value = .16;
    if (index === 0 && preset === "evening" && definition.id === "F5-shell") value = .13; // between F4-shell and the landing: one wall, no step
    if (terrace) value *= index === 0 ? definition.indian ? 1 : 2.4 : index === 2 ? 1.6 : 1;
    if (terrace && definition.indian && index === 0 && preset === "evening") value = .3;
    if (nativeDay && index === 0) {
      const weight = definition.interior_day_weight;
      if (weight != null && (!Number.isFinite(weight) || weight < 6 || weight > 12))
        throw Error("Interior daylight weight must be between 6 and 12");
      value = terrace ? 6.3 : weight ?? 12;
    }
    else if (lowerDay && index === 0) value *= 1.5;
    if ((lowerDay || nativeDay) && (index === 1 || index === 2)) {
      if (definition.indian && ["F4-Closet", "F4-Master-bath"].includes(definition.id)) value = .7;
      else value *= definition.indian ? enclosed ? 1 : 1 / 9 : 1 / 3;
    }
    if (nativeDay && (index === 1 || index === 2)) {
      if (["F4-Living", "F4-Kitchen", "F4-Dining", "F4-Hall", "F4-Open-lounge", "F4-Landing",
        "F4-shell", "F5-shell", "F5-Arrival-landing"].includes(definition.id))
        value = .72 * .55;
      else if (["F4-Master-bed", "F4-Bed-2", "F4-Bed-3", "F5-Upper-bedroom"].includes(definition.id))
        value = 0;
      else if (definition.id === "F5-Home-theater")
        value = .72;
    }
    if (index === 0 && preset === "night" && disabled && definition.indian) value = CITY_WEIGHT;
    if (index === 0) value *= visibility;
    const rest = definition.id === "F5-Home-theater" ? THEATER_REST : disabled === "beside" ? BESIDE_REST : LAMP_REST;
    return disabled && (index === 1 || index === 2) ? value * (rest[preset] || 0) : value;
  });
}

export function createIndianMaterials(THREE) {
  const materials = new Map();
  const roomWeights = new Map(), roomLayouts = new Map(), dayCeilings = new Map();
  const warmEnabled = {value: new THREE.Vector3(0, 0, 0)};
  let warmTints = null;
  function dayCeiling(room) {
    if (!dayCeilings.has(room)) dayCeilings.set(room, {value: 0});
    return dayCeilings.get(room);
  }
  function weights(room) {
    if (!room) throw Error("Indian lighting requires its owning room");
    if (!roomWeights.has(room))
      roomWeights.set(room, Array.from({length: 4}, () => new THREE.Color(0, 0, 0)));
    return roomWeights.get(room);
  }
  const diffuse = "iblIrradiance += getIBLIrradiance( geometryNormal );";
  // Fine lines on baked surfaces broke into dashes. Two causes, two cures:
  // the light map was read past the rim of a triangle (centroid keeps the place inside it), and the narrow grooves
  // between the marble tiles mirrored single bright points. Where a pixel spans several texels, a groove is too thin
  // to be seen as a groove: its steep tilt is held down there, the gentle waves of the stone stay.
  function steadyEdges(shader) {
    const swap = (part, name, from, to) => {
      const include = `#include <${name}>`, chunk = THREE.ShaderChunk[name];
      if (!shader[part].includes(include) || !chunk.includes(from))
        throw Error("The installed shader cannot steady baked edges: " + name);
      shader[part] = shader[part].replace(include, () => chunk.replaceAll(from, to));
    };
    swap("vertexShader", "uv_pars_vertex", "varying vec2 vLightMapUv;", "centroid varying vec2 vLightMapUv;");
    swap("fragmentShader", "uv_pars_fragment", "varying vec2 vLightMapUv;", "centroid varying vec2 vLightMapUv;");
    swap("fragmentShader", "normal_fragment_maps", "mapN.xy *= normalScale;",
      `float grooveSpan = length(fwidth(vNormalMapUv) * vec2(textureSize(normalMap, 0)));
      mapN.xy *= normalScale * min(1., mix(1., .008, smoothstep(1.5, 4., grooveSpan)) / max(length(mapN.xy), 1e-4));`);
  }
  function get(source, room, mode) {
    if (!room || !source.name.startsWith("IND ") || !source.isMeshStandardMaterial)
      throw Error("Indian furniture requires a named room and its original standard material");
    if (source.transmission > 0)
      throw Error("Transmission is not supported in the Indian furniture: " + source.name);
    const key = `${room}|${mode}|${source.uuid}`;
    if (materials.has(key)) return materials.get(key);
    const material = source.clone();
    if (mode === "baked" && /plaster/i.test(material.name))
      material.envMapIntensity = 0;
    if (material.name === "IND metal") material.metalness = .6;
    const artwork = /^IND painting .* fabric$/.test(material.name);
    if (artwork) {
      material.roughness = .95;
      material.metalness = 0;
      material.envMapIntensity = .08;
    }
    if (material.name === "IND screen glass") material.envMapIntensity = .08;
    const thin = material.transparent || material.alphaTest > 0 ||
      /fabric|curtain|foliage|leaves|leaf/i.test(material.name);
    material.side = thin ? source.side : THREE.FrontSide;
    if (mode === "baked" && material.normalMap) // as in the furniture: floors are seen at a flat angle
      material.normalMap.anisotropy = Math.max(material.normalMap.anisotropy, 4);
    const probe = {value: new THREE.Color(0, 0, 0)}, available = {value: 0};
    if (mode === "probe") {
      material.userData.unbakedAccessory = true;
      material.userData.roomProbe = probe;
      material.userData.roomProbeAvailable = available;
    }
    material.onBeforeCompile = shader => {
      const chunk = THREE.ShaderChunk.lights_fragment_maps;
      if (!chunk.includes(diffuse) ||
          !shader.fragmentShader.includes("#include <lights_fragment_maps>"))
        throw Error("The installed shader cannot separate Indian baked diffuse and reflections");
      let lighting = chunk.replace(diffuse, mode === "probe" ?
        "iblIrradiance += getIBLIrradiance( geometryNormal ) * (1.0-bakedRoomAvailable);" : "");
      if (mode === "probe") {
        shader.uniforms.bakedRoomIrradiance = probe;
        shader.uniforms.bakedRoomAvailable = available;
        shader.fragmentShader =
          "uniform vec3 bakedRoomIrradiance;uniform float bakedRoomAvailable;\n" +
          shader.fragmentShader;
        lighting += "\nirradiance += bakedRoomIrradiance * PI;\n";
      }
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <lights_fragment_maps>", lighting);
      if (mode === "baked") steadyEdges(shader);
    };
    material.customProgramCacheKey = () => "indian-room-diffuse-v4-" + mode + "-" + Number(artwork);
    materials.set(key, material);
    return material;
  }
  function vertex(source, room, light) {
    const groups = ["day", "lower", "upper", "fire"];
    const l1 = light?.l1;
    if (!light || light.l0?.join("/") !== "day/fire" ||
        !["lower/upper", "upper/lower"].includes(l1?.join("/")) ||
        !groups.every(group => Number.isFinite(light.range?.[group]) && light.range[group] >= 0))
      throw Error("Invalid Indian vertex-light packing or ranges: " + room);
    for (const group of ["fire", l1[1]])
      if (light.tint?.[group]?.length !== 3 || !light.tint[group].every(Number.isFinite))
        throw Error("Missing Indian scalar-light tint: " + room + "/" + group);
    const warm = light.warmRange != null || light.warmTint != null ?
      validateDayWarm({origins: [...DAY_WARM_ORIGINS], range: light.warmRange,
        tint: light.warmTint}, warmTints) : null;
    if (warm) warmTints ??= warm.tint.map(tint => [...tint]);
    const signature = JSON.stringify([l1, groups.map(group => light.range[group]),
      light.tint.fire, light.tint[l1[1]], warm]);
    if (roomLayouts.has(room) && roomLayouts.get(room) !== signature)
      throw Error("Indian static and moving pieces disagree on their room light ranges: " + room);
    roomLayouts.set(room, signature);
    const material = get(source, room, "vertex-" + l1[0]);
    if (material.userData.indianVertex) return material;
    material.lightMap = null;
    material.userData.unbakedAccessory = true;
    material.userData.indianVertex = true;
    const uniforms = {
      indianRanges: {value: new THREE.Vector4(light.range.day, light.range.fire,
        light.range[l1[0]], light.range[l1[1]])},
      indianFireTint: {value: new THREE.Vector3(...light.tint.fire)},
      indianLampTint: {value: new THREE.Vector3(...light.tint[l1[1]])},
      indianWeights: {value: weights(room)},
      indianDayCeiling: dayCeiling(room),
    };
    if (warm) Object.assign(uniforms, {
      dayWarmRanges: {value: new THREE.Vector3(...warm.range)},
      dayWarmEnabled: warmEnabled,
      dayWarmHallTint: {value: new THREE.Vector3(...warm.tint[0])},
      dayWarmGalleryTint: {value: new THREE.Vector3(...warm.tint[1])},
      dayWarmLandingTint: {value: new THREE.Vector3(...warm.tint[2])},
    });
    const compile = material.onBeforeCompile;
    material.onBeforeCompile = shader => {
      compile(shader);
      if (!shader.vertexShader?.includes("#include <begin_vertex>") ||
          !shader.fragmentShader.includes("#include <lights_fragment_end>"))
        throw Error("The installed shader cannot interpolate Indian vertex lighting");
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = (warm ? "attribute vec4 _l2;\n" + DAY_WARM_DECODE_GLSL : "") +
        `attribute vec4 _l0;attribute vec4 _l1;
uniform vec4 indianRanges;uniform vec3 indianFireTint;uniform vec3 indianLampTint;
uniform vec3 indianWeights[4];uniform float indianDayCeiling;varying vec3 indianDiffuse;
${DAYLIGHT_GLSL}
` + shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
vec4 indian0=_l0*_l0;vec4 indian1=_l1*_l1;
indianDiffuse=compressedDaylight(indian0.rgb*indianRanges.x*indianWeights[0],indianDayCeiling)
  +indian0.a*indianRanges.y*indianFireTint*indianWeights[3]
  +indian1.rgb*indianRanges.z*indianWeights[${l1[0] === "lower" ? 1 : 2}]
  +indian1.a*indianRanges.w*indianLampTint*indianWeights[${l1[1] === "lower" ? 1 : 2}];
${warm ? "indianDiffuse+=decodedDayWarm(_l2.rgb);" : ""}`);
      shader.fragmentShader = "varying vec3 indianDiffuse;\n" + shader.fragmentShader.replace(
        "#include <lights_fragment_end>",
        /^IND painting .* fabric$/.test(material.name) ?
          "irradiance += indianDiffuse / max(1.,dot(indianDiffuse,vec3(.2126,.7152,.0722))/.85) * PI;\n#include <lights_fragment_end>" :
          "irradiance += indianDiffuse * PI;\n#include <lights_fragment_end>");
    };
    const programKey = material.customProgramCacheKey;
    material.customProgramCacheKey = () => programKey() + "-warm-" + Number(Boolean(warm));
    return material;
  }
  return {
    baked: (source, room) => get(source, room, "baked"),
    probe: (source, room) => get(source, room, "probe"),
    vertex,
    setDayWarm(enabled) {
      if (!Array.isArray(enabled) || enabled.length !== 3 ||
          !enabled.every(value => typeof value === "boolean"))
        throw Error("Indian day-warm lighting needs three origin switch states");
      warmEnabled.value.set(...enabled.map(Number));
    },
    setWeights(room, values, ceiling = 0) {
      if (values.length !== 4 || !values.every(value => value.isColor))
        throw Error("Indian vertex lighting needs all four colour weights");
      if (!Number.isFinite(ceiling) || ceiling < 0) throw Error("Invalid Indian daylight ceiling");
      weights(room).forEach((value, index) => value.copy(values[index]));
      dayCeiling(room).value = ceiling;
    },
    materials,
  };
}
