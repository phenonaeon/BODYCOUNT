// Ink lines (D-005, D-018): one screen-space pass over the scene's depth and
// view-space normals, so outlines survive deformation and intersection, which
// is where inverted-hull outlines fail (and our piles are all intersection).
// Lines appear at relative depth jumps (silhouettes), normal creases
// (internal edges, limb-through-torso), and ink-ID changes: the one case
// depth and normals miss is two separate things touching flat at the same
// depth, which in a pile is most contacts. Materials opt in with setInkId(). Width is in pixels; far lines thin out
// so a distant pile doesn't drown in black.

import { Color, type Camera, type ColorRepresentation, type PerspectiveCamera, type Scene } from 'three';
import { RenderPipeline, type Node, type NodeMaterial, type WebGPURenderer } from 'three/webgpu';
import {
  Fn,
  clamp,
  dot,
  float,
  floor,
  max,
  mix,
  mod,
  mrt,
  normalView,
  output,
  packNormalToRGB,
  pass,
  perspectiveDepthToViewZ,
  screenSize,
  screenUV,
  smoothstep,
  uniform,
  unpackRGBToNormal,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';

export interface InkOptions {
  color?: ColorRepresentation;
  /** Line half-width in pixels at `fullWidthDistance` or nearer. */
  width?: number;
  /** Relative depth jump that counts as a silhouette (0.02 = 2% of view distance). */
  depthThreshold?: number;
  /** 1 - cos(angle) between neighbouring normals that counts as a crease. */
  normalThreshold?: number;
  /** View distance (m) beyond which lines start thinning toward `minWidth`. */
  fullWidthDistance?: number;
  minWidth?: number;
  /**
   * Pile lines are a darkened, desaturated version of the fill they sit on,
   * not black: 0 = fill colour, 1 = near-black (style: black for heroes,
   * dark desat for the pile). Heroes (setInkId hero flag) always get `color`.
   */
  pileInkDarkness?: number;
  /** Line strength at extreme distance, as a fraction of full (pile lines only). */
  farStrength?: number;
  /**
   * Drawn after edge detection and composited where it is in front of the
   * scene's depth: already-inked content (map lines) that must not be outlined.
   */
  overlay?: Scene;
  /**
   * An overlay pixel shows when its view distance is within
   * `metres + relative * distance` of the scene's, plus the scene's own
   * depth change across `pixels` pixels. The first term lets lines lie on a
   * true surface the scene draws as slightly inset chords. The gradient term
   * keeps a line's full width when the ground is seen at a grazing angle,
   * where one pixel spans far more depth than any fixed slack.
   */
  overlayTolerance?: { metres: number; relative: number; pixels: number };
}

export type InkView = 'final' | 'normal' | 'depth' | 'edges' | 'id';

/**
 * Half-float targets hold integers exactly only up to 2048, so the ID is split
 * across two channels (low 10 bits, high bits). 0 is reserved for background.
 */
const encodeInkId = (id: Node<'float'>, hero: boolean): Node<'vec4'> =>
  vec4(mod(id, 1024), floor(id.div(1024)), hero ? 1 : 0, 1);

/**
 * Tags everything drawn with `material` with an ink ID. Neighbouring pixels
 * with different IDs get a line. Use one ID per *person* (all of a ragdoll's
 * parts share it), not per body part, or every joint grows a seam.
 */
export function setInkId(material: NodeMaterial, id: number | Node<'float'>, options: { hero?: boolean } = {}): void {
  material.mrtNode = mrt({ inkId: encodeInkId(typeof id === 'number' ? float(id) : id, options.hero ?? false) });
}

export interface InkPipeline {
  pipeline: RenderPipeline;
  setView: (view: InkView) => void;
  render: () => void;
}

/** Opposite neighbour pairs: horizontal, vertical, both diagonals. */
const NEIGHBOUR_PAIRS: readonly [number, number][] = [[1, 0], [0, 1], [1, 1], [1, -1]];

export function createInkPipeline(renderer: WebGPURenderer, scene: Scene, camera: Camera, options: InkOptions = {}): InkPipeline {
  const scenePass = pass(scene, camera);
  scenePass.setMRT(mrt({ output, normal: packNormalToRGB(normalView), inkId: vec4(0, 0, 0, 1) }));

  const colorTex = scenePass.getTextureNode('output');
  const normalTex = scenePass.getTextureNode('normal');
  const depthTex = scenePass.getTextureNode('depth');
  const idTex = scenePass.getTextureNode('inkId');

  const inkColor = uniform(new Color(options.color ?? 0x0b0b0e));
  const width = uniform(options.width ?? 1.25);
  const minWidth = uniform(options.minWidth ?? 0.6);
  const fullWidthDistance = uniform(options.fullWidthDistance ?? 25);
  const depthThreshold = uniform(options.depthThreshold ?? 0.02);
  const normalThreshold = uniform(options.normalThreshold ?? 0.25);
  const pileInkDarkness = uniform(options.pileInkDarkness ?? 0.72);
  const farStrength = uniform(options.farStrength ?? 0.45);

  // The scene camera's clip planes. TSL's cameraNear/cameraFar would bind to the
  // camera of whatever is being drawn, and in this composite that is the
  // fullscreen quad's orthographic camera (near 0, far 1): every depth then
  // decodes to distance 0. That silently disabled the depth term until 2026-10-19.
  const sceneNear = uniform((camera as PerspectiveCamera).near);
  const sceneFar = uniform((camera as PerspectiveCamera).far);
  const viewDistance = (uv: Node<'vec2'>): Node<'float'> => perspectiveDepthToViewZ(depthTex.sample(uv).r, sceneNear, sceneFar).negate();
  const normalAt = (uv: Node<'vec2'>): Node<'vec3'> => unpackRGBToNormal(normalTex.sample(uv).rgb);
  const idAt = (uv: Node<'vec2'>): Node<'vec2'> => idTex.sample(uv).xy;

  const edges = Fn(() => {
    const centreDistance = viewDistance(screenUV);
    const centreNormal = normalAt(screenUV);
    const centreId = idAt(screenUV);
    const falloff = clamp(fullWidthDistance.div(centreDistance), 0, 1);
    const radius = mix(minWidth, width, falloff);
    const texel = vec2(1, 1).div(screenSize).mul(radius);
    let depthJump: Node<'float'> = float(0);
    let crease: Node<'float'> = float(0);
    let idChange: Node<'float'> = float(0);
    for (const [dx, dy] of NEIGHBOUR_PAIRS) {
      const uvA = screenUV.add(texel.mul(vec2(dx, dy)));
      const uvB = screenUV.sub(texel.mul(vec2(dx, dy)));
      // Second difference of inverse depth: 1/z is affine in screen space on
      // any plane, so a floor or ocean seen at a grazing angle scores 0 however
      // fast its depth changes. A step of relative size j scores about j. A
      // first difference fired across grazing ground and blacked out horizons.
      // Smooth curvature (a planet near its horizon) also bends 1/z, but
      // symmetrically on both sides, whereas a real step is one-sided. So the
      // score is weighted by asymmetry |a+b| / (|a|+|b|): 1 for a step, ~0 for a bend.
      const a = centreDistance.div(viewDistance(uvA)).sub(1);
      const b = centreDistance.div(viewDistance(uvB)).sub(1);
      const second = a.add(b).abs();
      const asymmetry = second.div(a.abs().add(b.abs()).add(1e-6));
      depthJump = max(depthJump, second.mul(smoothstep(0.35, 0.7, asymmetry)));
      for (const uv of [uvA, uvB]) {
        crease = max(crease, float(1).sub(dot(centreNormal, normalAt(uv))));
        const idDelta = idAt(uv).sub(centreId).abs();
        idChange = max(idChange, idDelta.x.add(idDelta.y));
      }
    }
    const silhouette = smoothstep(depthThreshold.mul(0.5), depthThreshold, depthJump);
    const creaseLine = smoothstep(normalThreshold.mul(0.5), normalThreshold, crease);
    const separation = smoothstep(0.25, 0.5, idChange);
    return max(max(silhouette, creaseLine), separation);
  });

  const edgeNode = edges();
  const fill = colorTex.sample(screenUV).rgb;
  const centreDistance = viewDistance(screenUV);
  const isHero = idTex.sample(screenUV).z.greaterThan(0.5);
  // Pile ink: the fill pulled toward grey and darkened, so a heap reads as
  // bodies with drawn edges rather than a black blot.
  const desaturated = mix(fill, vec3(dot(fill, vec3(0.299, 0.587, 0.114))), 0.6);
  const pileInk = mix(desaturated, inkColor, pileInkDarkness);
  const lineColor = mix(pileInk, inkColor, isHero.select(float(1), float(0)));
  const strength = isHero.select(float(1), mix(farStrength, float(1), clamp(fullWidthDistance.div(centreDistance), 0, 1)));
  let inked: Node<'vec3'> = mix(fill, lineColor, edgeNode.mul(strength));
  if (options.overlay) {
    const overlayPass = pass(options.overlay, camera);
    const overlayDepth = overlayPass.getTextureNode('depth').sample(screenUV).r;
    // Cleared depth is 0 under reversed-Z, 1 otherwise.
    const covered = renderer.reversedDepthBuffer ? overlayDepth.greaterThan(0) : overlayDepth.lessThan(1);
    const overlayDistance = perspectiveDepthToViewZ(overlayDepth, sceneNear, sceneFar).negate();
    const tolerance = options.overlayTolerance ?? { metres: 0, relative: 0, pixels: 0 };
    // The scene's depth slope per pixel, taken as the smaller one-sided
    // difference on each axis. A real grazing slope is steep on both sides; a
    // silhouette (surface against space, near surface against far) is steep on
    // one side only. fwidth would count that jump, and that let lines just
    // behind the planet's horizon leak through at the limb.
    const px = vec2(1, 1).div(screenSize);
    const slopeOn = (step: Node<'vec2'>): Node<'float'> =>
      viewDistance(screenUV.add(step)).sub(centreDistance).abs()
        .min(viewDistance(screenUV.sub(step)).sub(centreDistance).abs());
    const slope = slopeOn(vec2(px.x, 0)).add(slopeOn(vec2(0, px.y)));
    const gradientSlack = slope.mul(tolerance.pixels);
    const slack = float(tolerance.metres).add(centreDistance.mul(tolerance.relative)).add(gradientSlack);
    const inFront = overlayDistance.lessThanEqual(centreDistance.add(slack));
    inked = covered.and(inFront).select(overlayPass.getTextureNode('output').sample(screenUV).rgb, inked);
  }
  const finalNode = vec4(inked, 1);
  const views: Record<InkView, Node<'vec4'>> = {
    final: finalNode,
    normal: vec4(normalTex.sample(screenUV).rgb, 1),
    depth: vec4(vec3(clamp(viewDistance(screenUV).div(60), 0, 1).oneMinus()), 1),
    edges: vec4(vec3(edgeNode.oneMinus()), 1),
    // Hash the two ID channels to a colour so adjacent IDs read as distinct.
    id: vec4(idTex.sample(screenUV).xyx.mul(vec3(0.137, 0.391, 0.713)).fract(), 1),
  };

  const pipeline = new RenderPipeline(renderer);
  pipeline.outputNode = finalNode;

  return {
    pipeline,
    setView: (view) => {
      pipeline.outputNode = views[view];
      pipeline.needsUpdate = true;
    },
    render: () => {
      sceneNear.value = (camera as PerspectiveCamera).near;
      sceneFar.value = (camera as PerspectiveCamera).far;
      pipeline.render();
    },
  };
}
