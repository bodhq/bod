import { useQueryValue, useSearchParams } from "@bod/core";

import { defaultPlannerStep, sections } from "../planner-navigation";

export function usePlannerStep() {
  const params = useSearchParams();
  const [requestedStep, setStep] = useQueryValue(
    "step",
    Object.entries(sections).find(([, section]) =>
      section.ids.includes(params.get("evidence") ?? ""),
    )?.[0] ?? "",
  );
  const step = Object.hasOwn(sections, requestedStep) ? requestedStep : defaultPlannerStep;
  return { step, setStep };
}
