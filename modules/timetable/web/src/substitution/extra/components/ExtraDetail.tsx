import type { ExtraDecision } from "@bod/api-client";

import {
  Badge,
  ChoiceGroup,
  DateText,
  DetailList,
  DetailSection,
  Dialog,
  DialogActions,
  ErrorState,
  FormActions,
  Inline,
  LoadingState,
  NavigationButton,
  personIdFor,
  rowLabel,
  Stack,
  SupportingText,
  Textarea,
  useAuthStore,
  useAuthUser,
  useDiscardChanges,
  usePermissions,
  useReferenceNames,
  useTranslation,
  useUnsavedChanges,
  useWorkspaceRefresh,
  workspaceKey,
} from "@bod/core";
import { schoolRole } from "@bod/school";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { PlanningIssues } from "../../../planning/analysis/components/PlanningIssues";
import { usePlanningCommand } from "../../../workspace/hooks/usePlanningCommand";
import { useTeachingChoices } from "../../../workspace/hooks/useTeachingChoices";
import { extraApi, extraLimits } from "../api";

// pro podrobnosti mimoradne hodiny, nezamenuj s pravidelnou vyukou.
type ExtraDetailProps = { id: string; onClose: () => void };

export function ExtraDetail(props: ExtraDetailProps) {
  const session = useAuthStore((state) => state.sessionVersion);
  return <ExtraDecisionDialog key={`${session}:${props.id}`} {...props} session={session} />;
}

function ExtraDecisionDialog({ id, onClose, session }: ExtraDetailProps & { session: number }) {
  const { t } = useTranslation("timetable");
  const can = usePermissions();
  const { t: coreT } = useTranslation();
  const user = useAuthUser();
  const names = useReferenceNames(["teaching_groups", "subjects", "users", "rooms"]);
  const teaching = useTeachingChoices(schoolRole(user) === "teacher");
  const command = usePlanningCommand();
  const refresh = useWorkspaceRefresh();
  const [note, setNote] = useState("");
  const [decision, setDecision] = useState<ExtraDecision["decision"] | null>(null);
  const context = useQuery({
    queryKey: [...workspaceKey, "extra-context", id, session],
    queryFn: async ({ signal }) => {
      const data = await extraApi.context(id, signal);
      if (data.request.id !== id) throw new Error(t("commands.changed"));
      return data;
    },
  });
  const save = useMutation({
    retry: false,
    mutationFn: async () => {
      if (
        session !== useAuthStore.getState().sessionVersion ||
        !context.isSuccess ||
        !chosen ||
        !allowed.includes(chosen) ||
        context.fetchStatus !== "idle" ||
        (chosen === "publish" && blocked)
      )
        throw new Error(t("commands.changed"));
      await command(
        `extra-decision:${id}`,
        context.data.revision,
        { decision: chosen, note: note.trim() || null },
        (body) => extraApi.decide(id, body),
      );
    },
    onSuccess: async () => {
      await refresh();
      onClose();
    },
  });
  const dirty = !!note || decision !== null;
  const close = useDiscardChanges(dirty, save.isPending, onClose);
  useUnsavedChanges(dirty && !save.isSuccess);
  const row = context.data?.request;
  const allowed: ExtraDecision["decision"][] =
    row?.status === "proposed"
      ? [
          ...(can("timetable.extra.review") ? (["publish", "reject"] as const) : []),
          ...(can("timetable.extra.request") && row.created_by === user?.id
            ? (["withdraw"] as const)
            : []),
        ]
      : row?.status === "published" &&
          can("timetable.extra.review") &&
          Date.parse(row.starts_at) > Date.now()
        ? ["cancel"]
        : [];
  const chosen = decision ?? (allowed.length === 1 ? (allowed[0] ?? null) : null);
  const blocked = context.data?.findings.some((issue) => issue.severity === "error");
  return (
    <Dialog open size="wide" title={t("extra.detail")} onClose={close} busy={save.isPending}>
      <Stack>
        {context.isPending ? (
          <LoadingState />
        ) : context.isError ? (
          <ErrorState error={context.error} onRetry={context.refetch} />
        ) : (
          row && (
            <>
              <DetailList
                items={[
                  {
                    key: "subject",
                    kind: "subject" as const,
                    label: t("extra.subject"),
                    value:
                      names.subjects?.[row.subject_id] ||
                      teaching.subjects[row.subject_id] ||
                      t("daily.unavailableName"),
                  },
                  {
                    key: "group",
                    kind: "group" as const,
                    label: t("extra.group"),
                    value:
                      names.teaching_groups?.[row.group_id] ||
                      teaching.groups[row.group_id] ||
                      t("daily.unavailableName"),
                  },
                  {
                    key: "teacher",
                    kind: "person" as const,
                    label: t("extra.teacher"),
                    value:
                      user && personIdFor(user) === row.teacher_id
                        ? rowLabel(user)
                        : names.users?.[row.teacher_id] || t("daily.unavailableName"),
                  },
                  {
                    key: "room",
                    kind: "room" as const,
                    label: t("extra.room"),
                    value: row.room_id
                      ? names.rooms?.[row.room_id] ||
                        teaching.rooms.find(([id]) => id === row.room_id)?.[1] ||
                        t("daily.unavailableName")
                      : t("extra.noRoom"),
                  },
                  {
                    key: "status",
                    kind: "label" as const,
                    label: t("extra.status"),
                    value: <Badge kind="status">{t(`extra.status.${row.status}`)}</Badge>,
                  },
                  {
                    key: "starts",
                    kind: "time" as const,
                    label: t("extra.starts"),
                    value: <DateText value={row.starts_at} includeTime />,
                  },
                  {
                    key: "ends",
                    kind: "time" as const,
                    label: t("extra.ends"),
                    value: <DateText value={row.ends_at} includeTime />,
                  },
                  {
                    key: "note",
                    fullWidth: true,
                    label: t("extra.note"),
                    value: row.note || t("extra.noNote"),
                  },
                  ...(row.decision_note
                    ? [
                        {
                          key: "decision",
                          fullWidth: true,
                          label: t("extra.decisionNote"),
                          value: row.decision_note,
                        },
                      ]
                    : []),
                ]}
              />
              {!!context.data?.findings.length && (
                <DetailSection title={t("extra.checks")}>
                  <PlanningIssues issues={context.data.findings} />
                </DetailSection>
              )}
              {!!context.data?.history?.length && (
                <DetailSection title={t("extra.history")}>
                  <ul className="ui-plain-list">
                    {context.data.history?.map((item) => (
                      <li key={item.id}>
                        <Inline>
                          <Badge
                            kind="status"
                            tone={item.decision === "publish" ? "success" : "neutral"}
                          >
                            {t(`extra.history.${item.decision}`)}
                          </Badge>
                          <DateText value={item.created_at} includeTime />
                        </Inline>
                        {item.note && <p>{item.note}</p>}
                      </li>
                    ))}
                  </ul>
                </DetailSection>
              )}
              {!!allowed.length && (
                <>
                  {can("timetable.extra.review") && (
                    <Textarea
                      label={t("extra.decisionNote")}
                      value={note}
                      maxLength={extraLimits.decision}
                      onChange={(event) => setNote(event.target.value)}
                      disabled={save.isPending}
                    />
                  )}
                  {allowed.length > 1 && (
                    <ChoiceGroup
                      label={t("extra.confirm")}
                      value={decision ?? ""}
                      onChange={(value) => setDecision(value || null)}
                      disabled={save.isPending || context.isFetching}
                      options={allowed.map((value) => ({
                        value,
                        label: t(`extra.decision.${value}`),
                      }))}
                    />
                  )}
                  {decision && allowed.length > 1 && (
                    <SupportingText>
                      {t("extra.confirmHint", { action: t(`extra.decision.${decision}`) })}
                    </SupportingText>
                  )}
                </>
              )}
            </>
          )
        )}
        {save.isError && (
          <ErrorState
            error={save.error}
            onRetry={() => {
              setDecision(null);
              save.reset();
              void context.refetch();
            }}
          />
        )}
        {allowed.length ? (
          <FormActions
            onCancel={close}
            cancelLabel={coreT("common.close")}
            dirty={dirty}
            pending={save.isPending}
            submitLabel={chosen ? t(`extra.decision.${chosen}`) : t("extra.confirm")}
            submitTone={chosen && chosen !== "publish" ? "danger" : undefined}
            disabled={
              !chosen ||
              !context.isSuccess ||
              context.fetchStatus !== "idle" ||
              !row ||
              !allowed.includes(chosen) ||
              (chosen === "publish" && blocked)
            }
            onSubmit={() => save.mutate()}
          />
        ) : (
          <DialogActions>
            <NavigationButton size="default" onClick={close}>
              {coreT("common.close")}
            </NavigationButton>
          </DialogActions>
        )}
      </Stack>
    </Dialog>
  );
}
