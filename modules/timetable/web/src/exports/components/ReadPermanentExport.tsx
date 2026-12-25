import {
  Dialog,
  EmptyState,
  ErrorState,
  FormActions,
  LoadingState,
  NavigationButton,
  rowLabel,
  useAuthUser,
  useTranslation,
} from "@bod/core";
import { Printer } from "lucide-react";
import { useState } from "react";

import {
  type PublishedSelection,
  usePublishedSchedule,
  usePublishedTemplate,
} from "../hooks/usePublishedSchedule";
import { useTimetablePrint } from "../hooks/useTimetablePrint";
import { PermanentTimetableSheet } from "./PermanentTimetableSheet";
import { PublishedControls } from "./PublishedControls";

type Props = PublishedSelection & { name: string; className?: string };
export function ReadPermanentExport({ disabled, ...props }: Props & { disabled?: boolean }) {
  const { t } = useTranslation("timetable");
  const [open, setOpen] = useState(false);
  return (
    <>
      <NavigationButton
        aria-label={t("permanent.open")}
        title={t("permanent.open")}
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <Printer size={18} />
      </NavigationButton>
      {open && <ReadDialog {...props} onClose={() => setOpen(false)} />}
    </>
  );
}
function ReadDialog({ name, className, onClose, ...selection }: Props & { onClose: () => void }) {
  const { t } = useTranslation("timetable");
  const user = useAuthUser();
  const state = usePublishedTemplate(selection);
  const model = usePublishedSchedule(state, selection);
  const { scope, template, ready, query, sheet } = model;
  const label = name || (user ? rowLabel(user) : t("permanent.title"));
  const { content, pending, error, print } = useTimetablePrint(
    `${t("permanent.title")} ${label}`,
    ready,
  );
  return (
    <Dialog
      dismissOnBackdrop
      open
      size="wide"
      title={t("permanent.open")}
      description={t("permanent.hint")}
      onClose={onClose}
      busy={pending}
    >
      <div className="ui-stack">
        <PublishedControls model={model} settings disabled={pending} />
        {query.isPending ? (
          <LoadingState layout="canvas" />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={query.refetch} />
        ) : !template || !sheet || !ready ? (
          <EmptyState title={t("permanent.empty")} />
        ) : (
          <PermanentTimetableSheet
            content={content}
            sheet={sheet}
            scope={scope}
            name={label}
            className={className}
            validFrom={template.version.valid_from}
            validTo={template.version.valid_to}
          />
        )}
        {error != null && <ErrorState error={error} onRetry={() => void print()} />}
        <FormActions
          onCancel={onClose}
          cancelLabel={t("copy.close")}
          submitLabel={t("export.print")}
          onSubmit={() => void print()}
          disabled={!ready}
          pending={pending}
        />
      </div>
    </Dialog>
  );
}
