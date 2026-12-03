// Ember Ridge Rally — the circuit. The control points are smoothed with a
// Catmull-Rom spline, then resampled to evenly spaced points so a car's
// progress is just its nearest sample index. The same samples drive lap
// counting, checkpoints, boost pads, the AI racing line and the minimap.
import { CONTROL_POINTS, TRACK_WIDTH } from './config.js';

const SAMPLES_PER_SEGMENT = 48;
const TARGET_SPACING = 5;

// One Catmull-Rom point between p1 and p2, with p0 before and p3 after.
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function rawSamples() {
  const pts = CONTROL_POINTS;
  const out = [];
  for (let i = 0; i < pts.length; i += 1) {
    const p0 = pts[(i - 1 + pts.length) % pts.length];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    const p3 = pts[(i + 2) % pts.length];
    for (let s = 0; s < SAMPLES_PER_SEGMENT; s += 1) {
      out.push(catmullRom(p0, p1, p2, p3, s / SAMPLES_PER_SEGMENT));
    }
  }
  return out;
}

// Walk the raw spline and keep points TARGET_SPACING apart, so every
// sample is the same distance along the track.
function resample(raw) {
  const out = [raw[0]];
  let prev = raw[0];
  let acc = 0;
  for (let i = 1; i <= raw.length; i += 1) {
    const cur = raw[i % raw.length];
    const dx = cur[0] - prev[0];
    const dy = cur[1] - prev[1];
    const len = Math.hypot(dx, dy);
    let d = TARGET_SPACING - acc;
    while (d <= len) {
      const t = d / len;
      out.push([prev[0] + dx * t, prev[1] + dy * t]);
      d += TARGET_SPACING;
    }
    acc = len - (d - TARGET_SPACING);
    prev = cur;
  }
  return out;
}

function buildTrack() {
  const points = resample(rawSamples());
  const n = points.length;
  // Heading of the track at each sample, from the next sample.
  const headings = points.map((p, i) => {
    const q = points[(i + 1) % n];
    return Math.atan2(q[1] - p[1], q[0] - p[0]);
  });
  // Curvature ahead: how much the heading turns over the next 40 samples.
  const curvature = points.map((p, i) => {
    const a = headings[i];
    const b = headings[(i + 40) % n];
    let diff = b - a;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    return Math.abs(diff);
  });
  let length = 0;
  for (let i = 0; i < n; i += 1) {
    const q = points[(i + 1) % n];
    length += Math.hypot(q[0] - points[i][0], q[1] - points[i][1]);
  }
  return {
    points, headings, curvature, length, count: n, halfWidth: TRACK_WIDTH / 2,
    // Boost pads: orange chevron strips across the asphalt.
    boostPads: [0.16, 0.47, 0.78].map((f) => Math.floor(f * n)),
    // Checkpoints a lap must pass, in order, before the start line counts.
    checkpoints: [0.25, 0.5, 0.75].map((f) => Math.floor(f * n)),
    startIndex: 0,
  };
}

export const TRACK = buildTrack();

// Nearest sample to (x, y), searching only near the last known index so a
// car never jumps to the far side of the circuit.
export function nearestSample(track, x, y, hint) {
  let best = hint;
  let bestDist = Infinity;
  const n = track.count;
  for (let d = -60; d <= 60; d += 1) {
    const i = (hint + d + n) % n;
    const p = track.points[i];
    const dist = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y);
    if (dist < bestDist) { bestDist = dist; best = i; }
  }
  // If the hint was stale (a respawn, a big slide), scan the whole track.
  if (bestDist > 120 * 120) {
    for (let i = 0; i < n; i += 1) {
      const p = track.points[i];
      const dist = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y);
      if (dist < bestDist) { bestDist = dist; best = i; }
    }
  }
  return { index: best, distance: Math.sqrt(bestDist) };
}

// A point on the track `ahead` samples past `index`, pushed sideways by
// `lateral` units (positive = left of the direction of travel).
export function pointAhead(track, index, ahead, lateral) {
  const i = (Math.floor(index) + Math.floor(ahead) + track.count) % track.count;
  const p = track.points[i];
  const h = track.headings[i];
  return [p[0] + Math.cos(h + Math.PI / 2) * lateral, p[1] + Math.sin(h + Math.PI / 2) * lateral, h];
}
