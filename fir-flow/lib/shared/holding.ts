/**
 * Holding pattern at a FIR entry point (project work part 1, table 4: HELD =
 * "aircraft waits at the boundary").
 *
 * A standard holding pattern is a racetrack: the aircraft flies the inbound
 * leg towards the fix (the entry point), turns right 180°, flies the outbound
 * leg, turns right 180° again and is back on the inbound leg.
 *
 *          outbound leg  ←
 *       ╭──────────────────╮
 *       │                  │   right turns
 *       ╰──────────────────╯
 *          inbound leg   →  ● fix (entry point)  → towards Finland
 *
 * The same geometry is used by the worker (the aircraft flies it) and by the
 * map (it is drawn), so the drawing shows exactly what the aircraft will fly.
 */
import { FIR_ENTRY_POINTS } from "./aviation";
import { type LonLat, bearingDeg, isInsideFinlandFir } from "./geo";

/** Typical high-level hold: 1.5-minute legs at 265 kt with 25° bank turns. */
export const HOLD = {
  speedKt: 265,
  legNm: 6.6,
  turnRadiusNm: 2.2,
} as const;

/** The inbound leg points roughly towards the middle of Finland, so the pattern lies outside the FIR. */
const FINLAND_CENTRE: LonLat = [26, 64.5];
const COURSE_SEARCH_DEG = 60;
const SAMPLE_SPACING_NM = 0.25;

export type HoldingPattern = {
  fix: LonLat;
  inboundCourseDeg: number;
  /** Points along the pattern, starting at the fix, every ~0.25 NM. */
  samples: { position: LonLat; headingDeg: number; distanceNm: number }[];
  lengthNm: number;
};

const toRad = (deg: number) => (deg * Math.PI) / 180;

/**
 * Chooses the inbound course for a fix: towards the middle of Finland, turned
 * up to ±60° if that keeps more of the pattern outside the FIR. The boundary
 * is not straight, so "towards the centre" alone can put a pattern inside.
 */
function chooseInboundCourse(fix: LonLat): number {
  const towardsCentre = bearingDeg(fix, FINLAND_CENTRE);
  let best = { course: towardsCentre, inside: Infinity };
  for (let offset = 0; offset <= COURSE_SEARCH_DEG; offset += 5) {
    for (const course of offset === 0 ? [towardsCentre] : [towardsCentre - offset, towardsCentre + offset]) {
      const inside = buildHoldingPattern(fix, course).samples.filter((s) => isInsideFinlandFir(s.position)).length;
      if (inside < best.inside) best = { course: (course + 360) % 360, inside }; // smaller turn wins a tie
    }
  }
  return best.course;
}

/** Builds the racetrack for a fix. Flat-earth maths is accurate enough for a pattern ~10 NM long. */
export function buildHoldingPattern(fix: LonLat, course: number): HoldingPattern {
  const { legNm: leg, turnRadiusNm: r } = HOLD;

  // Local coordinates in NM: x east, y north, fix at (0, 0).
  const unit = (bearing: number): [number, number] => [Math.sin(toRad(bearing)), Math.cos(toRad(bearing))];
  const [fx, fy] = unit(course); // forward (inbound course)
  const [rx, ry] = unit(course + 90); // to the right of it
  const toLonLat = (x: number, y: number): LonLat => [
    fix[0] + x / (60 * Math.cos(toRad(fix[1]))),
    fix[1] + y / 60,
  ];

  const points: { x: number; y: number; heading: number }[] = [];
  const turn = (cx: number, cy: number, fromHeading: number) => {
    const steps = Math.ceil((Math.PI * r) / SAMPLE_SPACING_NM);
    for (let i = 0; i < steps; i++) {
      const heading = fromHeading + (180 * i) / steps;
      const [ux, uy] = unit(heading - 90); // from the turn centre to the aircraft
      points.push({ x: cx + r * ux, y: cy + r * uy, heading });
    }
  };
  const straight = (x0: number, y0: number, heading: number) => {
    const steps = Math.ceil(leg / SAMPLE_SPACING_NM);
    const [dx, dy] = unit(heading);
    for (let i = 0; i < steps; i++) points.push({ x: x0 + (dx * leg * i) / steps, y: y0 + (dy * leg * i) / steps, heading });
  };

  turn(r * rx, r * ry, course); // 1. right turn at the fix
  straight(2 * r * rx, 2 * r * ry, course + 180); // 2. outbound leg
  turn(r * rx - leg * fx, r * ry - leg * fy, course + 180); // 3. right turn back
  straight(-leg * fx, -leg * fy, course); // 4. inbound leg, ends at the fix

  let travelled = 0;
  const samples = points.map((p, i) => {
    if (i > 0) travelled += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y);
    return { position: toLonLat(p.x, p.y), headingDeg: ((p.heading % 360) + 360) % 360, distanceNm: travelled };
  });
  const last = points[points.length - 1];
  const lengthNm = travelled + Math.hypot(last.x, last.y); // closing segment back to the fix

  return { fix, inboundCourseDeg: course, samples, lengthNm };
}

// Built once: 13 entry points, a few thousand point-in-polygon checks.
const PATTERNS = new Map(
  FIR_ENTRY_POINTS.map((p) => [p.name, buildHoldingPattern(p.position, chooseInboundCourse(p.position))]),
);

/** The holding pattern of a FIR entry point, or null for an unknown name. */
export function holdingPatternAt(entryPoint: string): HoldingPattern | null {
  return PATTERNS.get(entryPoint) ?? null;
}

/** Position and heading after flying `distance` NM along the pattern from the fix. */
export function pointOnHold(pattern: HoldingPattern, distance: number): { position: LonLat; headingDeg: number } {
  const d = ((distance % pattern.lengthNm) + pattern.lengthNm) % pattern.lengthNm;
  const { samples } = pattern;
  let i = 0;
  while (i < samples.length - 1 && samples[i + 1].distanceNm <= d) i++;
  const a = samples[i];
  const b = samples[i + 1] ?? { position: pattern.fix, distanceNm: pattern.lengthNm };
  const t = (d - a.distanceNm) / (b.distanceNm - a.distanceNm || 1);
  return {
    position: [a.position[0] + (b.position[0] - a.position[0]) * t, a.position[1] + (b.position[1] - a.position[1]) * t],
    headingDeg: a.headingDeg,
  };
}

/**
 * The closest point of the pattern: how far along it is and how far away the
 * position is from it. Projects onto the segments between the samples, so the
 * result is exact and an aircraft moved a little along the pattern is found a
 * little further along (not snapped back to the previous sample).
 */
export function nearestOnHold(pattern: HoldingPattern, position: LonLat): { alongNm: number; offNm: number } {
  const kx = 60 * Math.cos(toRad(pattern.fix[1])); // NM per degree of longitude here
  const toNm = ([lon, lat]: LonLat) => [lon * kx, lat * 60];
  const [px, py] = toNm(position);
  const { samples } = pattern;
  let best = { alongNm: 0, offNm: Infinity };
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i];
    const bPosition = samples[i + 1]?.position ?? pattern.fix; // the last segment closes the loop
    const bDistance = samples[i + 1]?.distanceNm ?? pattern.lengthNm;
    const [ax, ay] = toNm(a.position);
    const [bx, by] = toNm(bPosition);
    const lengthSquared = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
    const t = Math.min(1, Math.max(0, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / lengthSquared));
    const off = Math.hypot(px - (ax + t * (bx - ax)), py - (ay + t * (by - ay)));
    if (off < best.offNm) best = { alongNm: a.distanceNm + t * (bDistance - a.distanceNm), offNm: off };
  }
  return best;
}

/** True when the aircraft is flying the pattern (not still on its way to the fix). */
export const isHolding = (pattern: HoldingPattern, position: LonLat) => nearestOnHold(pattern, position).offNm < 0.5;
