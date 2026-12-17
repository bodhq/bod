import type { ExcuseDetail } from "@bod/api-client";

import { Button, ErrorState, useConfirm, usePermissions, useTranslation } from "@bod/core";

import { useNoticeActions } from "../api";
export function CloseNotice({
  request,
  onClosed,
  disabled = false,
  onRefresh,
}: {
  request: ExcuseDetail;
  onClosed: () => void;
  disabled?: boolean;
  onRefresh: () => void;
}) {
  const { t } = useTranslation("classbook");
  const can = usePermissions();
  const confirm = useConfirm();
  const actions = useNoticeActions();
  if (
    !request.announced_to ||
    request.status !== "open" ||
    (!can("attendance.excuse") && !can("classbook.manage"))
  )
    return null;
  const waiting =
    Date.parse(request.announced_to) > Date.now() ||
    request.items.some((item) => item.item.decision === "pending");
  return (
    <div className="ui-stack">
      {waiting ? (
        <p>{t("notice.closeWaiting")}</p>
      ) : (
        <Button
          variant="secondary"
          disabled={disabled}
          isLoading={actions.isPending}
          onClick={() =>
            confirm({
              title: t("notice.close"),
              description: t("notice.closeHint"),
              confirmLabel: t("notice.close"),
              onConfirm: () =>
                actions
                  .close(request.id, { expected_updated_at: request.updated_at })
                  .then(onClosed),
            })
          }
        >
          {t("notice.close")}
        </Button>
      )}
      {actions.isError && <ErrorState error={actions.error} onRetry={onRefresh} />}
    </div>
  );
}
