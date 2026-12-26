import type { GradeRead } from "@bod/api-client";

import { DateText } from "@bod/core";

import { lastPeriodDay } from "../period";

// pro zobrazeni obdobi hodnoceni v detailu a v akademickych nastrojich.
export function GradePeriodText({
  grade,
}: {
  grade: Pick<GradeRead, "period_from" | "period_to">;
}) {
  return (
    <>
      <DateText value={grade.period_from} />
      {" – "}
      <DateText value={lastPeriodDay(grade)} />
    </>
  );
}
