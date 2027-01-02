import type { ResourceDefinition, Row } from "@bod/core";

import { request } from "@bod/core";

// pred prvnim zapisem over celou sadu. api uklada kazdy den samostatne.
export function prepareDaysOff(
  resource: ResourceDefinition,
  plan: Row,
  dates: string[],
  reason: (date: string) => string,
) {
  return dates.map((date) =>
    resource.parseCreate({
      teaching_plan_id: plan.id,
      calendar_date: date,
      is_teaching_day: false,
      reason: reason(date).trim(),
    }),
  );
}

export async function saveDaysOff(
  resource: ResourceDefinition,
  bodies: ReturnType<typeof prepareDaysOff>,
  onSaved: () => void,
) {
  for (const body of bodies) {
    await request("POST", resource.path, { body });
    onSaved();
  }
}
