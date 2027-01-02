import {
  Button,
  Dialog,
  dateLabel,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  NavigationButton,
  RecordRow,
  Stack,
  useAuthStore,
  useAuthUser,
  useConfirm,
  usePermissions,
  useTranslation,
  workspaceKey,
} from "@bod/core";
import { schoolRole } from "@bod/school";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarSync } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";

import { exportApi } from "../api";

export function CalendarSubscriptionAction({
  studentId,
  name,
}: {
  studentId: string;
  name: string;
}) {
  const { t } = useTranslation("timetable");
  const [open, setOpen] = useState(false);
  const session = useAuthStore((state) => state.sessionVersion);
  const user = useAuthUser();
  const can = usePermissions();
  const role = schoolRole(user);
  const child = role === "parent" ? studentId : "";
  const available =
    role && user?.active_role && can("timetable.read") && (role !== "parent" || child);

  return (
    <>
      <NavigationButton size="default" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <CalendarSync size={18} />
        {t("export.subscription")}
      </NavigationButton>
      {open && (
        <Dialog open title={t("export.subscription")} onClose={() => setOpen(false)} showCancel>
          {available ? (
            <Stack>
              <p>{t("export.subscriptionHint", { name })}</p>
              <CalendarSubscriptions key={`${session}:${child}`} studentId={child} />
            </Stack>
          ) : (
            <p>{t("export.subscriptionUnavailable")}</p>
          )}
        </Dialog>
      )}
    </>
  );
}

function CalendarSubscriptions({ studentId }: { studentId: string }) {
  const { t } = useTranslation("timetable");
  const confirm = useConfirm();
  // The confirmation provider can outlive the account or child that opened it.
  const active = useRef(false);
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const client = useQueryClient();
  const user = useAuthUser();
  const can = usePermissions();
  const manage = can("profile.self.read");
  const key = [...workspaceKey, "calendar-subscriptions", user?.id];
  const list = useQuery({
    queryKey: key,
    enabled: manage,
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
    onSuccess: (_, id) => {
      if (create.data?.id === id) {
        create.reset();
        setCopied(false);
        setCopyError(null);
      }
      void client.invalidateQueries({ queryKey: key });
    },
  });
  const visible =
    list.data?.filter(
      (item) =>
        !item.revoked_at &&
        item.role_code === user?.active_role &&
        (!studentId || item.student_id === studentId),
    ) ?? [];
  return (
    <Stack>
      {!manage ? (
        <p>{t("export.subscriptionAccess")}</p>
      ) : list.isPending ? (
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
              title={t("export.createdAt", { date: dateLabel(item.created_at, true) })}
              actions={
                <Button
                  variant="secondary"
                  tone="danger"
                  disabled={revoke.isPending}
                  onClick={() =>
                    confirm({
                      title: t("export.revoke"),
                      description: t("export.revokeHint", {
                        date: dateLabel(item.created_at, true),
                      }),
                      confirmLabel: t("export.revoke"),
                      destructive: true,
                      onConfirm: () => (active.current ? revoke.mutateAsync(item.id) : undefined),
                    })
                  }
                >
                  {t("export.revoke")}
                </Button>
              }
            />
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
        <Stack>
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
                setCopyError(null);
                setCopied(true);
              } catch {
                setCopied(false);
                setCopyError(new Error(t("export.copyFailed")));
              }
            }}
          >
            {t(copied ? "export.copied" : "export.copy")}
          </Button>
        </Stack>
      )}
      {(create.error != null || revoke.error != null || copyError != null) && (
        <ErrorState error={create.error ?? revoke.error ?? copyError} />
      )}
    </Stack>
  );
}
