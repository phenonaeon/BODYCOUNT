// Atmosphere rim and space (todo M1.3e, style bible §16.4, D-013).
// The rim is drawn analytically as the scene background, with no shell mesh:
// a view ray that passes within `height` of the planet without hitting it is
// in the rim. Two hard bands with a hard day/night split read as illustration,
// not scattering. Space is flat graphic dark: no stars, no nebulae.
//
// The background only shows where no geometry is drawn, so the globe paints
// over every ray that hits it. The rim needs no inner edge, and the globe's
// ink ID inks the limb against it. Below the rim height the same test fills
// the upward sky; it fades in with descent so crossing the shell doesn't flash.

import { Color, Vector3, type ColorRepresentation } from 'three';
import type { Node } from 'three/webgpu';
import { dot, float, mix, normalWorldGeometry, select, smoothstep, sqrt, step, uniform } from 'three/tsl';
import { WGS84_A } from '../../camera/geodesy.ts';

export const ATMOSPHERE_PALETTE = {
  space: 0x07080c,
  innerDay: 0x8fd0f2,
  outerDay: 0x4f97cf,
  innerNight: 0x23365c,
  outerNight: 0x141f38,
} as const;

export interface AtmosphereOptions {
  /** Rim thickness above the equatorial radius, metres. Stylized, not physical. */
  height?: number;
  /** Fraction of the rim taken by the bright inner band. */
  innerBand?: number;
  palette?: Partial<Record<keyof typeof ATMOSPHERE_PALETTE, ColorRepresentation>>;
}

export interface Atmosphere {
  /** Assign to scene.backgroundNode. */
  readonly node: Node<'vec3'>;
  /** Per frame: the eye in world metres (doubles) and the unit direction to the sun. */
  update: (eye: Vector3, sunDirection: Vector3) => void;
  readonly height: number;
}

export function createAtmosphere(options: AtmosphereOptions = {}): Atmosphere {
  const height = options.height ?? WGS84_A * 0.035;
  const innerBand = options.innerBand ?? 0.45;
  // Linear-space components of each palette colour, as vec3 uniforms.
  const colour = (k: keyof typeof ATMOSPHERE_PALETTE): Node<'vec3'> => {
    const c = new Color(options.palette?.[k] ?? ATMOSPHERE_PALETTE[k]);
    return uniform(new Vector3(c.r, c.g, c.b));
  };

  // Earth centre relative to the camera (the floating origin puts the camera at 0).
  const centre = uniform(new Vector3());
  const sun = uniform(new Vector3(0, 1, 0));
  const altitude = uniform(0);
  const radius = float(WGS84_A);
  const top = float(WGS84_A + height);

  const dir = normalWorldGeometry.normalize();
  const t = dot(centre, dir);
  // Closest approach of the ray to the centre. |C|² − t² cancels at ~4e13 m²;
  // f32 leaves ~0.2 m of error, far below a pixel of a 220 km rim.
  const closest = sqrt(dot(centre, centre).sub(t.mul(t)).max(0));
  const inRim = t.greaterThan(0).and(closest.lessThan(top));
  const isInner = closest.lessThan(radius.add(float(height * innerBand)));

  // Day or night where the ray grazes, judged at its closest point.
  const grazePoint = dir.mul(t).sub(centre).normalize();
  const day = step(0, dot(grazePoint, sun));
  const inner = mix(colour('innerNight'), colour('innerDay'), day);
  const outer = mix(colour('outerNight'), colour('outerDay'), day);
  const rim = select(isInner, inner, outer);

  // Sky from inside: the outer band, lit by the sun at the camera, fading in below the top.
  const up = centre.negate().normalize();
  const sky = mix(colour('outerNight'), colour('outerDay'), step(0, dot(up, sun)));
  const inside = smoothstep(float(height), float(height * 0.6), altitude);
  const space = colour('space');
  const outsideColour = select(inRim, rim, space);
  const node = mix(outsideColour, sky, inside);

  return {
    node,
    height,
    update: (eye, sunDirection) => {
      centre.value.copy(eye).negate();
      sun.value.copy(sunDirection).normalize();
      altitude.value = eye.length() - WGS84_A;
    },
  };
}
