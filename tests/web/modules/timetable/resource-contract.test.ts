import * as schemas from "@bod/api-client/zod.gen";
import { resources, workflows } from "@modules/timetable/workspace/resources";
import { expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";

// A reduced deployment limit must reach the forms without changing their definitions.
vi.mock("@bod/api-client/zod.gen", async (importOriginal) => {
  const api = await importOriginal<typeof import("@bod/api-client/zod.gen")>();
  return {
    ...api,
    zTimetableVersionsCreate: api.zTimetableVersionsCreate.extend({
      name: api.zTimetableVersionsCreate.shape.name.max(71),
    }),
    zCloneCommand: api.zCloneCommand.extend({
      name: api.zCloneCommand.shape.name.max(73),
      plan_name: api.zCloneCommand.shape.plan_name.max(63),
    }),
  };
});

it("applies separate API name limits to drafts and cloned plans", () => {
  const draft = mustExist(resources.find((row) => row.id === "timetable_versions"));
  expect(draft.fields.find((field) => field.name === "name")?.maxLength).toBe(71);
  const clone = mustExist(workflows.find((row) => row.id === "clone"));
  expect(
    Object.fromEntries(clone.fields.map((field) => [field.name, field.maxLength])),
  ).toMatchObject({ name: 73, plan_name: 63 });
});

it("offers exactly the supported preference codes, version states and change types", () => {
  for (const [resource, field, options] of [
    ["timetable_preferences", "code", schemas.zTimetablePreferencesCreate.shape.code.options],
    [
      "timetable_versions",
      "status",
      schemas.zTimetableVersionsCreate.shape.status.unwrap().unwrap().options,
    ],
    ["lesson_changes", "change_type", schemas.zLessonChangesCreate.shape.change_type.options],
  ] as const) {
    const definition = resources
      .find((row) => row.id === resource)
      ?.fields.find((item) => item.name === field);
    expect(definition?.options?.slice().sort(), resource).toEqual([...options].sort());
  }
});
