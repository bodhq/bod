import { useTranslation } from "../../i18n/runtime";
// viditelna zpetna vazba patri prubehu a vysledku ulozeni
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
    dirty: "",
    saved: t("save.saved"),
    idle: idle ?? "",
  }[state];
  return (
    <p
      className={text ? "ui-save-status" : "sr-only"}
      role="status"
      aria-atomic="true"
      data-state={state}
    >
      {text}
    </p>
  );
}
