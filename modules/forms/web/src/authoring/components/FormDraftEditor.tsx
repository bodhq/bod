import type { FormVersionRead, MissingRespondent } from "@bod/api-client";

import { collectPages, Dialog, ErrorState, LoadingState, useTranslation } from "@bod/core";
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
  if (recipients.isPending)
    return (
      <Dialog showCancel open size="wide" title={form.title} onClose={onClose}>
        <LoadingState />
      </Dialog>
    );
  if (recipients.isError)
    return (
      <Dialog showCancel open size="wide" title={form.title} onClose={onClose}>
        <ErrorState error={recipients.error} onRetry={recipients.refetch} />
      </Dialog>
    );
  return (
    <FormBuilder
      previous={form}
      editing
      recipients={recipients.data.map((person) => person.id)}
      onClose={onClose}
    />
  );
}
