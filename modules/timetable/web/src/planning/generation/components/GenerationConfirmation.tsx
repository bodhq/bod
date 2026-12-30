import type { generationImpact } from "../review";

import { DetailList, Stack, SupportingText, useTranslation } from "@bod/core";

export function GenerationConfirmation({
  impact,
  missingRooms,
  conditions,
  warning,
}: {
  impact: ReturnType<typeof generationImpact>;
  missingRooms: number;
  conditions: string;
  warning: boolean;
}) {
  const { t } = useTranslation("timetable");
  const counts = [
    { key: "changed", label: t("generator.impactChanged"), value: impact.changed },
    { key: "added", label: t("generator.impactAdded"), value: impact.added },
    { key: "removed", label: t("generator.impactRemoved"), value: impact.removed },
  ].filter((row) => row.value > 0);
  return (
    <Stack spacing="compact">
      {counts.length ? (
        <DetailList items={counts} />
      ) : (
        <SupportingText>{t("generator.noPlacementChanges")}</SupportingText>
      )}
      {missingRooms > 0 && (
        <SupportingText tone="warning">
          {t("generator.roomsWarning", { count: missingRooms })}
        </SupportingText>
      )}
      <SupportingText tone={warning ? "warning" : undefined}>{conditions}</SupportingText>
    </Stack>
  );
}
