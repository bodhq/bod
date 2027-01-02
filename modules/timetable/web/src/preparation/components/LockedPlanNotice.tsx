import type { Row } from "@bod/core";

import { Button, InlineNotice, rowLabel, useTranslation } from "@bod/core";

import { CopyPublishedVersion } from "../../planning/versions/components/CopyPublishedVersion";

export function LockedPlanNotice({
  published,
  onCopied,
  onPrepare,
}: {
  published?: Row;
  onCopied?: (created: Row) => void;
  onPrepare: (step: string) => void;
}) {
  const { t } = useTranslation("timetable");
  return (
    <InlineNotice
      kind="locked"
      title={t("planner.readOnlyInputs")}
      description={
        published
          ? t("planner.frozenInputs", { name: rowLabel(published) })
          : t("planner.lockedHint")
      }
      actions={
        <>
          <Button variant="secondary" onClick={() => onPrepare("versions")}>
            {t("planner.openTimetable")}
          </Button>
          {published && onCopied && (
            <CopyPublishedVersion
              key={String(published.id)}
              version={published}
              onComplete={onCopied}
            />
          )}
        </>
      }
    />
  );
}
