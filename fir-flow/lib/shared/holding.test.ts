import { describe, expect, it } from "vitest";
import { FIR_ENTRY_POINTS } from "./aviation";
import { distanceNm, isInsideFinlandFir } from "./geo";
import { HOLD, holdingPatternAt, isHolding, nearestOnHold, pointOnHold } from "./holding";

const pattern = holdingPatternAt("ORVIK")!;

describe("holding pattern", () => {
  it("moves an aircraft forward by small steps without snapping back", () => {
    let along = 3;
    for (let i = 0; i < 20; i++) along = nearestOnHold(pattern, pointOnHold(pattern, along + 0.05).position).alongNm;
    expect(along).toBeCloseTo(3 + 20 * 0.05, 2);
  });

  it("has the length of a racetrack: two legs and two half circles", () => {
    expect(pattern.lengthNm).toBeCloseTo(2 * HOLD.legNm + 2 * Math.PI * HOLD.turnRadiusNm, 0);
  });

  it("starts and ends at the fix", () => {
    expect(distanceNm(pointOnHold(pattern, 0).position, pattern.fix)).toBeLessThan(0.05);
    expect(distanceNm(pointOnHold(pattern, pattern.lengthNm - 0.01).position, pattern.fix)).toBeLessThan(0.05);
  });

  it("reaches one leg plus one turn radius behind the fix", () => {
    const distances = pattern.samples.map((s) => distanceNm(s.position, pattern.fix));
    expect(Math.max(...distances)).toBeCloseTo(Math.hypot(HOLD.legNm + HOLD.turnRadiusNm, HOLD.turnRadiusNm), 0);
  });

  it("turns right at the fix and flies the outbound leg the opposite way", () => {
    const outbound = pointOnHold(pattern, Math.PI * HOLD.turnRadiusNm + HOLD.legNm / 2);
    const difference = (outbound.headingDeg - pattern.inboundCourseDeg + 360) % 360;
    expect(difference).toBeCloseTo(180, 0);
  });

  it("extends away from Finland: the far end is outside the FIR for every entry point", () => {
    for (const p of FIR_ENTRY_POINTS) {
      const hold = holdingPatternAt(p.name)!;
      const farEnd = pointOnHold(hold, Math.PI * HOLD.turnRadiusNm + HOLD.legNm).position;
      expect(isInsideFinlandFir(farEnd), p.name).toBe(false);
    }
  });

  it("finds an aircraft on the pattern and ignores one far away", () => {
    const onPattern = pointOnHold(pattern, 10).position;
    expect(isHolding(pattern, onPattern)).toBe(true);
    expect(nearestOnHold(pattern, onPattern).alongNm).toBeCloseTo(10, 2);
    expect(nearestOnHold(pattern, onPattern).offNm).toBeLessThan(0.01);
    expect(isHolding(pattern, [pattern.fix[0] - 1, pattern.fix[1] - 1])).toBe(false);
  });
});
