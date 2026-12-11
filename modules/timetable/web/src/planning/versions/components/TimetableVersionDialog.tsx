import type { Row } from "@bod/core";

import { RecordDialog, useRecordCatalog, useTranslation } from "@bod/core";

export function TimetableVersionDialog({
  version,
  onSave,
  onClose,
}: {
  version?: Row;
  onSave: (body: Row) => Promise<unknown>;
  onClose: () => void;
}) {
  const { t } = useTranslation("timetable");
  const { getResource } = useRecordCatalog();
  const resource = getResource("timetable_versions");
  const labels = {
    name: t("version.name"),
    time_grid_id: t("version.bellSchedule"),
    valid_from: t("version.from"),
    valid_to: t("version.to"),
    distance_model_id: t("version.distanceModel"),
  };
  return (
    <RecordDialog
      title={t(version ? "studio.versionSettings" : "planner.newDraft")}
      description={t("version.description")}
      editing={!!version}
      initial={version}
      fields={resource.fields
        .filter(
          (field) =>
            !["status", "teaching_plan_id", "based_on_version_id"].includes(field.name) &&
            (!version || resource.patchFields.includes(field.name)),
        )
        .map((field) => ({
          ...field,
          label: labels[field.name as keyof typeof labels] ?? field.label,
        }))}
      advancedFields={["distance_model_id"]}
      onClose={onClose}
      onSave={onSave}
    />
  );
}
