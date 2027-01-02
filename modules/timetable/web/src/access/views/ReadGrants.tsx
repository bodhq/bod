import type { ReadGrantRead } from "@bod/api-client";

import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  LoadMore,
  NavigationButton,
  RecordRow,
  Stack,
  useConfirm,
  usePermissions,
  useTranslation,
  useWorkspaceRefresh,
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
  const [open, setOpen] = useState(false);
  const manage = can("timetable.edit");
  const create = manage && can("users.manage");
  if (!manage && !can("timetable.read")) return null;
  return (
    <>
      <NavigationButton size="default" onClick={() => setOpen(true)}>
        <ShieldCheck size={18} aria-hidden="true" />
        {t("access.title")}
      </NavigationButton>
      {open && (
        <ReadGrants
          key={manage ? "manage" : "own"}
          manage={manage}
          canCreate={create}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function ReadGrants({
  manage,
  onClose,
  canCreate,
}: {
  manage: boolean;
  onClose: () => void;
  canCreate: boolean;
}) {
  const { t } = useTranslation("timetable");
  const [creating, setCreating] = useState(false);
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
      feedback: "revoked",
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
      <Stack>
        {canCreate ? (
          <div className="page-actions">
            <Button onClick={() => setCreating(true)}>{t("access.create")}</Button>
          </div>
        ) : (
          manage && <p className="panel-description">{t("access.directoryUnavailable")}</p>
        )}
        {list.isPending ? (
          <LoadingState layout="list" />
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
                    <Badge
                      kind="status"
                      tone={
                        state === "current" ? "success" : state === "planned" ? "info" : "neutral"
                      }
                    >
                      {t(`access.${state}`)}
                    </Badge>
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
      </Stack>
      {canCreate && creating && <GrantForm onClose={() => setCreating(false)} />}
    </Dialog>
  );
}
