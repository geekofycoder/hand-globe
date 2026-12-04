// The maths between a point on the screen and a point on the globe, in the order the scene turns it: about its own axis by
// `yaw`, then tipped toward the viewer by `tilt`. Pure functions with no imports, so the gestures, the scene, the tests and
// the video path all share one set of conventions. Erasable TypeScript only.

const DEG = Math.PI / 180;

/**
 * Where the globe is on the screen and how it is turned. Lengths are in picture heights with y down, the same as the
 * gestures use. `yaw` turns the globe about its own axis, then `tilt` tips that axis toward the viewer: the order the
 * scene applies them in.
 */
export interface Pose {
  cx: number;
  cy: number;
  radius: number;
  yaw: number;
  tilt: number;
}

/** A point on the unit sphere as the scene's texture lays it out: longitude across, latitude up, longitude -90 facing the viewer at yaw 0. */
function onSphere(lon: number, lat: number): [number, number, number] {
  const phi = (lon + 180) * DEG;
  const theta = (90 - lat) * DEG;
  return [-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta)];
}

/** Where a point of the globe is on the screen. `depth` is above 0 on the side facing the viewer. */
export function project(p: Pose, lon: number, lat: number): { x: number; y: number; depth: number } {
  const [x0, y0, z0] = onSphere(lon, lat);
  const cy = Math.cos(p.yaw);
  const sy = Math.sin(p.yaw);
  const x1 = x0 * cy + z0 * sy;
  const z1 = -x0 * sy + z0 * cy;
  const ct = Math.cos(p.tilt);
  const st = Math.sin(p.tilt);
  const y2 = y0 * ct - z1 * st;
  const z2 = y0 * st + z1 * ct;
  return { x: p.cx + p.radius * x1, y: p.cy - p.radius * y2, depth: z2 };
}

/** The longitude and latitude of the point of the globe at this place on the screen, or null if it is off the globe. */
export function lonLatAt(p: Pose, x: number, y: number): [number, number] | null {
  const dx = (x - p.cx) / p.radius;
  const dy = -(y - p.cy) / p.radius;
  const rest = 1 - dx * dx - dy * dy;
  if (rest < 0) return null;
  const z2 = Math.sqrt(rest);
  const ct = Math.cos(p.tilt);
  const st = Math.sin(p.tilt);
  const y1 = dy * ct + z2 * st;
  const z1 = -dy * st + z2 * ct;
  const cy = Math.cos(p.yaw);
  const sy = Math.sin(p.yaw);
  const x0 = dx * cy - z1 * sy;
  const z0 = dx * sy + z1 * cy;
  const lat = Math.asin(Math.max(-1, Math.min(1, y1))) / DEG;
  const phi = Math.atan2(z0, -x0);
  let lon = phi / DEG - 180;
  if (lon < -180) lon += 360;
  return [lon, lat];
}

/** The turn and tilt that bring this longitude and latitude to the middle of the face of the globe. */
export function facing(lon: number, lat: number): { yaw: number; tilt: number } {
  return { yaw: -(lon + 90) * DEG, tilt: lat * DEG };
}
