import { geoOrthographic, geoPath } from 'd3-geo';
import type { Country } from './geo.ts';
import { project } from './view.ts';
import type { Pose } from './view.ts';

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const ACCENT = '70,194,180';
const RAD = 180 / Math.PI;

export interface Picked {
  selected: Country | null;
  hover: Country | null;
}

/**
 * The d3 projection that puts the globe where the scene puts it, so an outline drawn with it sits exactly on the
 * borders in the picture. The turn is `yaw`, then the tip is `tilt`, as in view.ts: d3 turns the globe by minus the
 * longitude and minus the latitude of the place that faces you.
 */
export function orthographicFor(pose: Pose, k: number) {
  return geoOrthographic()
    .rotate([90 + pose.yaw * RAD, -pose.tilt * RAD, 0])
    .translate([pose.cx * k, pose.cy * k])
    .scale(pose.radius * k)
    .clipAngle(90)
    .precision(0.6);
}

/**
 * Picks a country out on the globe. Everything else is dimmed a little, the country is edged in light and its place is
 * marked with a ripple. A hovered country gets a lighter edge. Drawn in pixels: `k` is pixels per picture height.
 * Returns where the marker is, if it is on the near side, so a line can be run from it to the card.
 */
export function drawHighlight(ctx: Ctx2D, pose: Pose, k: number, picked: Picked, timeMs: number, reduceMotion: boolean): { x: number; y: number } | null {
  const path = geoPath(orthographicFor(pose, k), ctx as CanvasRenderingContext2D);
  const cx = pose.cx * k;
  const cy = pose.cy * k;
  const r = pose.radius * k;
  const sel = picked.selected;
  const hov = picked.hover && picked.hover !== sel ? picked.hover : null;
  ctx.save();
  ctx.lineJoin = 'round';

  if (sel) {
    // Dim everything but the country: the disc with the country cut out of it.
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    path(sel.feature);
    ctx.fillStyle = 'rgba(2,10,24,0.4)';
    ctx.fill('evenodd');
    ctx.beginPath();
    path(sel.feature);
    ctx.fillStyle = `rgba(${ACCENT},0.16)`;
    ctx.fill();
    const breathe = reduceMotion ? 1 : 0.82 + 0.18 * Math.sin(timeMs / 420);
    ctx.lineWidth = Math.max(7, r * 0.03);
    ctx.strokeStyle = `rgba(${ACCENT},${0.14 * breathe})`;
    ctx.stroke();
    ctx.lineWidth = Math.max(3.5, r * 0.014);
    ctx.strokeStyle = `rgba(${ACCENT},${0.4 * breathe})`;
    ctx.stroke();
    ctx.lineWidth = Math.max(1.6, r * 0.005);
    ctx.strokeStyle = 'rgba(214,252,246,0.95)';
    ctx.stroke();
  }

  if (hov) {
    ctx.beginPath();
    path(hov.feature);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fill();
    ctx.lineWidth = Math.max(1.4, r * 0.0045);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.stroke();
  }

  let marker: { x: number; y: number } | null = null;
  if (sel) {
    const at = project(pose, sel.centre[0], sel.centre[1]);
    if (at.depth > 0.1) {
      const x = at.x * k;
      const y = at.y * k;
      marker = { x, y };
      // Two ripples going out from it, half a cycle apart.
      if (!reduceMotion) {
        for (const phase of [0, 0.5]) {
          const u = ((timeMs / 1700 + phase) % 1 + 1) % 1;
          ctx.beginPath();
          ctx.arc(x, y, r * (0.018 + 0.1 * u), 0, Math.PI * 2);
          ctx.lineWidth = Math.max(1.5, r * 0.006);
          ctx.strokeStyle = `rgba(${ACCENT},${0.7 * (1 - u)})`;
          ctx.stroke();
        }
      }
      ctx.beginPath();
      ctx.arc(x, y, Math.max(3.5, r * 0.016), 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = Math.max(2, r * 0.007);
      ctx.strokeStyle = 'rgba(2,10,24,0.55)';
      ctx.stroke();
    }
  }
  ctx.restore();
  return marker;
}
