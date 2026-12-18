import type { FormVersionRead, MissingRespondent } from "@bod/api-client";

import { collectPages, ErrorState, LoadingState, useTranslation } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { formApi } from "../../library/api";
import { FormBuilder } from "../views/FormBuilder";

export function FormDraftEditor({ form, onClose }: { form: FormVersionRead; onClose: () => void }) {
  const { t } = useTranslation("forms");
  const recipients = useQuery({
    queryKey: ["forms", "draft-recipients", form.id, form.revision],
    queryFn: ({ signal }) =>
      collectPages<MissingRespondent>(async (offset) => {
        const page = await formApi.progress(form.id, offset, signal);
        if (page.submitted_count !== 0 || page.missing_count !== page.expected_count)
          throw new Error(t("draftChanged"));
        return page.missing;
      }, signal),
  });
  if (recipients.isPending) return <LoadingState />;
  if (recipients.isError)
    return <ErrorState error={recipients.error} onRetry={recipients.refetch} />;
  return (
    <FormBuilder
      previous={form}
      editing
      recipients={recipients.data.map((person) => person.id)}
      onClose={onClose}
    />
  );
}
