import type { RecordSourceChoiceProps } from "@bod/core";

import {
  dateLabel,
  RecordSourceSelect,
  useAuthUser,
  usePermissions,
  useTranslation,
} from "@bod/core";

import { useForms } from "../../library/api";

export function FormReferenceChoice(props: RecordSourceChoiceProps) {
  const can = usePermissions();
  return ["forms.read", "forms.write", "forms.respond", "forms.manage"].some(can) ? (
    <FormChoices {...props} />
  ) : null;
}

function FormChoices(props: RecordSourceChoiceProps) {
  const { t } = useTranslation("forms");
  const user = useAuthUser();
  const query = useForms();
  return (
    <RecordSourceSelect
      {...props}
      query={query}
      options={(query.data ?? []).map((row) => ({
        sourceId: row.id,
        title: row.title,
        description: [t("version", { number: row.number }), dateLabel(row.due_at, true)].join(", "),
        status: row.status,
        isOwner: row.author_id === user?.id,
      }))}
    />
  );
}
