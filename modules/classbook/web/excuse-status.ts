import type { FieldDefinition, Row } from "@bod/core";

export const excuseRequestStates = {
  open: { label: "Čeká na vyřízení", tone: "warning" },
  closed: { label: "Vyřízená žádost", tone: "neutral" },
  withdrawn: { label: "Stažená žádost", tone: "neutral" },
} as const;
export const excuseDecisionStates = {
  pending: { label: "Čeká na rozhodnutí", tone: "warning" },
  approved: { label: "Omluveno", tone: "success" },
  rejected: { label: "Zamítnuto", tone: "danger" },
} as const;

export function excuseRequestValue(field: FieldDefinition, row: Row) {
  const status = row.status;
  if (
    field.name !== "status" ||
    (status !== "open" && status !== "closed" && status !== "withdrawn")
  )
    return undefined;
  return excuseRequestStates[status];
}
