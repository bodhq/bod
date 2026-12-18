import { ChoiceGroup, ErrorState, LoadingState, useTranslation } from "@bod/core";

import { type ThreadAlerts, useThreadSettings } from "../hooks/useThreadSettings";

export function ThreadControls({
  conversationId,
  rootId,
  through,
}: {
  conversationId: string;
  rootId: string;
  through: number;
}) {
  const { t } = useTranslation("communication");
  const { current, busy, change, refresh, error } = useThreadSettings(
    conversationId,
    rootId,
    through,
  );
  if (error) return <ErrorState error={error} onRetry={refresh} />;
  if (!current) return <LoadingState layout="inline" />;
  return (
    <div className="communication-unread-actions">
      <ChoiceGroup<ThreadAlerts>
        label={t("threadAlerts")}
        optionContext={t("threadAlerts")}
        showLabel
        layout="wrap"
        variant="filter"
        disabled={busy}
        value={current.muted ? "muted" : current.following ? "all" : "default"}
        onChange={change}
        options={[
          { value: "default", label: t("threadDefault") },
          { value: "all", label: t("threadAll") },
          { value: "muted", label: t("threadMuted") },
        ]}
      />
    </div>
  );
}
