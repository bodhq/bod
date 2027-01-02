import { Distribution } from "@application/overview/widgets/Distribution";
import { buckets } from "@application/overview/widgets/data";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { mustExist } from "../must-exist";

afterEach(cleanup);
const rows = [
  { key: "1", title: "A", group: "Lab", quantity: 20 },
  { key: "2", title: "B", group: "Lab", quantity: 10 },
  { key: "3", title: "C", group: "Hall", quantity: 70 },
];
it("distinguishes seats from rooms and keeps zero capacity", () => {
  expect(buckets(rows)).toEqual([
    ["Hall", 70],
    ["Lab", 30],
  ]);
  expect(buckets(rows.map((row) => ({ ...row, quantity: undefined })))).toEqual([
    ["Lab", 2],
    ["Hall", 1],
  ]);
  expect(buckets([{ ...mustExist(rows[0]), quantity: 0 }])).toEqual([["Lab", 0]]);
});
it.each(["stacked", "ring"] as const)("shows quantities without relying on color in %s", (mode) => {
  const { rerender } = render(<Distribution mode={mode} total={100} groups={buckets(rows)} />);
  expect(screen.getAllByRole("listitem").map((el) => el.textContent)).toEqual(["Hall70", "Lab30"]);
  rerender(<Distribution mode={mode} total={0} groups={[]} />);
  expect(screen.queryByRole("list")).toBeNull();
});
