import {
  Button,
  DateText,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  RecordRow,
  useConfirm,
  useTranslation,
  workspaceKey,
} from "@bod/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { exportApi } from "../api";

export function CalendarSubscriptions({ studentId }: { studentId: string }) {
  const { t } = useTranslation("timetable");
  const confirm = useConfirm();
  const client = useQueryClient();
  const key = [...workspaceKey, "calendar-subscriptions"];
  const list = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => exportApi.subscriptions(signal),
  });
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<unknown>(null);
  const create = useMutation({
    mutationFn: () => exportApi.subscribe(studentId),
    retry: false,
    onSettled: () => {
      void client.invalidateQueries({ queryKey: key });
    },
  });
  const revoke = useMutation({
    mutationFn: exportApi.revoke,
    retry: false,
    onSuccess: () => {
      create.reset();
      setCopied(false);
      void client.invalidateQueries({ queryKey: key });
    },
  });
  const visible =
    list.data?.filter(
      (item) => !item.revoked_at && (!studentId || item.student_id === studentId),
    ) ?? [];
  return (
    <div className="ui-stack">
      <p>{t("export.subscriptionHint")}</p>
      {list.isPending ? (
        <LoadingState />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={list.refetch} />
      ) : !visible.length ? (
        <EmptyState title={t("export.noSubscriptions")} />
      ) : (
        <ul className="ui-plain-list">
          {visible.map((item) => (
            <RecordRow
              key={item.id}
              title={t("export.subscription")}
              actions={
                <Button
                  variant="secondary"
                  tone="danger"
                  disabled={revoke.isPending}
                  onClick={() =>
                    confirm({
                      title: t("export.revoke"),
                      description: t("export.revokeHint"),
                      confirmLabel: t("export.revoke"),
                      destructive: true,
                      onConfirm: () => revoke.mutateAsync(item.id),
                    })
                  }
                >
                  {t("export.revoke")}
                </Button>
              }
            >
              <DateText value={item.created_at} includeTime />
            </RecordRow>
          ))}
        </ul>
      )}
      <Button
        variant="secondary"
        isLoading={create.isPending}
        disabled={revoke.isPending}
        onClick={() => {
          setCopied(false);
          setCopyError(null);
          create.mutate();
        }}
      >
        {t("export.createSubscription")}
      </Button>
      {create.data && (
        <div className="ui-stack">
          <p>{t("export.secretHint")}</p>
          <Input
            label={t("export.subscriptionUrl")}
            type="password"
            readOnly
            value={create.data.url}
          />
          <Button
            variant="secondary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(create.data.url);
                setCopied(true);
              } catch {
                setCopyError(new Error(t("export.copyFailed")));
              }
            }}
          >
            {t(copied ? "export.copied" : "export.copy")}
          </Button>
        </div>
      )}
      {(create.error != null || revoke.error != null || copyError != null) && (
        <ErrorState error={create.error ?? revoke.error ?? copyError} />
      )}
    </div>
  );
}
