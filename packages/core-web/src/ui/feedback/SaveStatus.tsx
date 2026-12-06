import { useTranslation } from "../../i18n/runtime";
/** Keep save feedback visible after transient notifications disappear. */
export function SaveStatus({
  dirty = false,
  pending = false,
  saved = false,
  error = false,
  idle,
}: {
  dirty?: boolean;
  pending?: boolean;
  saved?: boolean;
  error?: boolean;
  idle?: string;
}) {
  const { t } = useTranslation();
  const state = pending ? "pending" : error ? "error" : dirty ? "dirty" : saved ? "saved" : "idle";
  const text = {
    pending: t("save.pending"),
    error: t("save.error"),
    dirty: t("save.dirty"),
    saved: t("save.saved"),
    idle: idle ?? t("save.idle"),
  }[state];
  return (
    <p className="ui-save-status" role="status" aria-atomic="true" data-state={state}>
      {text}
    </p>
  );
}
