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

it("settles continuously even just before the last animation frame", () => {
  const opening = spring(0, 0, 1, 380);
  const last = opening(379.99);
  expect(last.position).toBeCloseTo(1, 7);
  expect(last.velocity).toBeCloseTo(0, 4);
  for (let t = 1; t < 380; t++) {
    const derivative = (opening(t + 0.01).position - opening(t - 0.01).position) / 0.00002;
    expect(opening(t).velocity).toBeCloseTo(derivative, 5);
  }
});

it("desktop sidebar settles after one small overshoot and carries momentum through reversal", () => {
  const opening = spring(0, 0, 1, 380, "sidebar");
  const closing = spring(1, 0, 0, 380, "sidebar");
  const positions = Array.from({ length: 381 }, (_, t) => opening(t).position);
  expect(positions[76]).toBeGreaterThan(0.45);
  expect(Math.max(...positions)).toBeGreaterThan(1.01);
  expect(Math.max(...positions)).toBeLessThan(1.02);
  expect(positions.filter((x, i) => x > 1 && (positions[i - 1] ?? 0) <= 1)).toHaveLength(1);
  for (const t of [50, 120, 245, 330]) {
    const mid = opening(t);
    expect(mid.position + closing(t).position).toBeCloseTo(1);
    const reverse = spring(mid.position, mid.velocity, 0, 380, "sidebar");
    expect(reverse(0).position).toBeCloseTo(mid.position);
    expect(reverse(0).velocity).toBeCloseTo(mid.velocity);
    expect(reverse(380)).toEqual({ position: 0, velocity: 0 });
  }
});
