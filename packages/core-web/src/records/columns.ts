import type { ResourceDefinition, Row } from "./types";

export function resourceColumns(resource: ResourceDefinition, bound: Row = {}) {
  if (resource.listFields)
    return resource.listFields
      .filter((name) => !Object.hasOwn(bound, name))
      .flatMap((name) => resource.readFields.filter((field) => field.name === name));
  return resource.readFields
    .filter(
      (field) =>
        !Object.hasOwn(bound, field.name) &&
        ![
          "id",
          "created_by",
          "updated_by",
          "created_at",
          "updated_at",
          "signed_by",
          "signed_at",
          "frozen_at",
          "recorded_by",
          "parameters",
        ].includes(field.name),
    )
    .sort(
      (a, b) =>
        Number(["name", "code", "topic", "reason"].includes(b.name)) -
        Number(["name", "code", "topic", "reason"].includes(a.name)),
    );
}
