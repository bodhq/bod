import type { ReadGrantRead } from "@bod/api-client";

import {
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  LoadMore,
  NavigationButton,
  RecordRow,
  useConfirm,
  usePermissions,
  useTranslation,
  useWorkspaceRefresh,
  ValueText,
} from "@bod/core";
import { ShieldCheck } from "lucide-react";
import { useState } from "react";

import { useReadGrantActions, useReadGrants } from "../api";
import { GrantDetails } from "../components/GrantDetails";
import { GrantForm } from "../components/GrantForm";
import { grantState, useGrantWindow } from "../hooks/useGrantWindow";

// pro vstup do prehledu opravneni ke cteni, upravu res v GrantForm.
export function ReadGrantsButton() {
  const { t } = useTranslation("timetable");
  const can = usePermissions();
  const [dialog, open] = useState<"list" | "create">();
  const manage = can("timetable.edit");
  const create = manage && can("users.manage");
  if (!manage && !can("timetable.read")) return null;
  return (
    <>
      <NavigationButton size="default" onClick={() => open("list")}>
        <ShieldCheck size={18} aria-hidden="true" />
        {t("access.title")}
      </NavigationButton>
      {dialog &&
        (dialog === "create" && create ? (
          <GrantForm onClose={() => open("list")} />
        ) : (
          <ReadGrants
            key={manage ? "manage" : "own"}
            manage={manage}
            onClose={() => open(undefined)}
            onCreate={create ? () => open("create") : undefined}
          />
        ))}
    </>
  );
}

function ReadGrants({
  manage,
  onClose,
  onCreate,
}: {
  manage: boolean;
  onClose: () => void;
  onCreate?: () => void;
}) {
  const { t } = useTranslation("timetable");
  const list = useReadGrants();
  const now = useGrantWindow(list.data);
  const command = useReadGrantActions();
  const refresh = useWorkspaceRefresh();
  const confirm = useConfirm();
  function revoke(row: ReadGrantRead) {
    confirm({
      title: t("access.revoke"),
      description: t("access.revokeHint"),
      details: <GrantDetails row={row} identify />,
      confirmLabel: t("access.revoke"),
      destructive: true,
      onConfirm: () => command.revoke(row).then(() => refresh()),
    });
  }
  return (
    <Dialog
      open
      size="wide"
      title={t("access.title")}
      description={t("access.hint")}
      onClose={onClose}
      busy={command.isPending}
      showCancel
    >
      <div className="ui-stack">
        {onCreate ? (
          <div className="page-actions">
            <NavigationButton size="default" onClick={onCreate}>
              {t("access.create")}
            </NavigationButton>
          </div>
        ) : (
          manage && <p className="panel-description">{t("access.directoryUnavailable")}</p>
        )}
        {list.isPending ? (
          <LoadingState />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={list.refetch} />
        ) : !list.data.length ? (
          <EmptyState title={t("access.empty")} />
        ) : (
          <ul className="ui-plain-list">
            {list.data.map((row) => {
              const state = grantState(row, now);
              return (
                <RecordRow
                  key={row.id}
                  title={row.group_name || row.group_id}
                  metadata={
                    <ValueText
                      emphasis
                      tone={
                        state === "current" ? "success" : state === "planned" ? "info" : "neutral"
                      }
                    >
                      {t(`access.${state}`)}
                    </ValueText>
                  }
                  actions={
                    manage &&
                    (state === "current" || state === "planned") && (
                      <Button
                        variant="secondary"
                        tone="danger"
                        disabled={command.isPending}
                        onClick={() => revoke(row)}
                      >
                        {t("access.revoke")}
                      </Button>
                    )
                  }
                >
                  {manage && <strong>{row.recipient_name || row.user_id}</strong>}
                  <GrantDetails row={row} />
                </RecordRow>
              );
            })}
          </ul>
        )}
        {list.isSuccess && <LoadMore {...list.continuation} />}
      </div>
    </Dialog>
  );
}
