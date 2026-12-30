import { spring } from "@core/ui/panel-motion";
import { expect, it } from "vitest";

it("mirrors panel travel without overshoot and settles at the exact edge", () => {
  const opening = spring(0, 0, 1, 300);
  const closing = spring(1, 0, 0, 300);
  for (let t = 0; t <= 300; t += 10) {
    expect(opening(t).position + closing(t).position).toBeCloseTo(1);
    expect(opening(t).velocity).toBeGreaterThanOrEqual(0);
    expect(closing(t).velocity).toBeLessThanOrEqual(0);
  }
  expect(opening(300)).toEqual({ position: 1, velocity: 0 });
  expect(closing(300)).toEqual({ position: 0, velocity: 0 });
});

it("preserves position and velocity when reversing mid-flight", () => {
  const mid = spring(0, 0, 1, 300)(80);
  const reverse = spring(mid.position, mid.velocity, 0, 300);
  expect(reverse(0).position).toBeCloseTo(mid.position);
  expect(reverse(0).velocity).toBeCloseTo(mid.velocity);
  expect(reverse(80).velocity).toBeLessThan(0);
  expect(reverse(300)).toEqual({ position: 0, velocity: 0 });
});
