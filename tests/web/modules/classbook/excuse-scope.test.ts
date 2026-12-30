import { delegationScope } from "@modules/classbook/workspace/hooks/useExcuseScope";
import { expect, it } from "vitest";

it("ignores inactive grants and distinguishes viewing a reason from deciding", () => {
  const read = { active: true, can_view_reason: true, can_decide: false };
  const decide = { active: true, can_view_reason: false, can_decide: true };
  expect(delegationScope([])).toBe("none");
  expect(delegationScope([{ ...decide, active: false }])).toBe("none");
  expect(delegationScope([read, { ...decide, active: false }])).toBe("read");
  expect(delegationScope([read, decide])).toBe("decide");
});
