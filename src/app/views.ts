// The journey's camera targets, one per leg (src/app/journey.ts Leg), as
// anchors for camera/descent.ts. Pure; tested by tools/app/descent.mts.
//
//   approach → aerial   over the site, inside the approach-lighting radius
//                       (250 km, placement.ts), tilted a little toward north
//   descend  → ground   the witness bench's camera: 1.7 m, 48 m south, level, north
//   transfer → lift     high and well south of the site, looking north across
//                       it, so the bodies' rise to the 500 km ring is in view
//   ascend   → orbit    straight down on the site from 20,000 km (the earth
//                       bench's exit altitude): the ring circles the globe
// All four are look calls for the user's eye (tasks/m1-thread-2026-11-03.md).

import { anchorFromPose, groundAnchor, nadirAnchor, obliqueAnchor, poseFromAnchor, type CameraPose, type FlightAnchor } from '../camera/descent.ts';
import type { Leg } from './journey.ts';

export const APP_VIEWS = {
  aerial: { distance: 120_000, tilt: 0.45, heading: 0 },
  lift: { distance: 1_400_000, tilt: 1.1, heading: 0 },
  orbit: { altitude: 20_000_000 },
} as const;

export interface Site {
  readonly lon: number;
  readonly lat: number;
}

export function legTarget(leg: Leg, site: Site): FlightAnchor {
  switch (leg) {
    case 'approach':
      return obliqueAnchor(site.lon, site.lat, APP_VIEWS.aerial.distance, APP_VIEWS.aerial.tilt, APP_VIEWS.aerial.heading);
    case 'descend':
      return groundAnchor(site.lon, site.lat);
    case 'transfer':
      return obliqueAnchor(site.lon, site.lat, APP_VIEWS.lift.distance, APP_VIEWS.lift.tilt, APP_VIEWS.lift.heading);
    case 'ascend':
      return nadirAnchor(site.lon, site.lat, APP_VIEWS.orbit.altitude);
  }
}

/**
 * Where a cut lands (still and number modes: no flights). The aerial view of
 * the site, or the orbit view over the site, or, with no site, straight up
 * over the current ground point.
 */
export function cutPose(to: 'orbit' | 'aerial', site: Site | null, current: CameraPose): CameraPose {
  if (to === 'aerial' && site) return poseFromAnchor(legTarget('approach', site));
  if (site) return poseFromAnchor(legTarget('ascend', site));
  const here = anchorFromPose(current);
  return poseFromAnchor(nadirAnchor(here.lon, here.lat, APP_VIEWS.orbit.altitude));
}
