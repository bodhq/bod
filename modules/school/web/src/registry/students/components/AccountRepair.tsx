import type { PersonChoice, RegistryStudentRead, RepairPlan, RepairRequest } from "@bod/api-client";
import type { ApiError } from "@bod/core";

import {
  Button,
  Checkbox,
  ChoiceGroup,
  CommandForm,
  DetailSection,
  ErrorState,
  Input,
  LoadingState,
  LoadMore,
  RecordRow,
  Textarea,
  usePageSeries,
  useRouter,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { schoolLimits as limits } from "../../../limits";
import { peopleQueries } from "../../../people/api";
import { personHref, registryHref } from "../../../workspace/school-navigation";
import { previewRepair, useRegistryActions } from "../../api";

function identity(row: PersonChoice | RegistryStudentRead) {
  return [row.first_name, row.last_name, row.record_code].filter(Boolean).join(" ");
}

function TargetPicker({
  target,
  choose,
}: {
  target?: PersonChoice;
  choose: (person?: PersonChoice) => void;
}) {
  const { t } = useTranslation("school");
  const [search, setSearch] = useState("");

  const term = search.trim();
  const query = usePageSeries(
    (offset) => ({
      ...peopleQueries.list(term, offset, "registry", "student"),
      enabled: !!term && !target,
    }),
    {
      size: 30,
      count: (p) => p.items.length,
      total: (p) => p.total,
      merge: (pages) => ({ ...pages[0], items: pages.flatMap((p) => p.items) }),
    },
  );
  if (target)
    return (
      <ul className="ui-plain-list">
        <RecordRow
          title={identity(target)}
          actions={
            <Button variant="secondary" onClick={() => choose()}>
              {t("repair.change")}
            </Button>
          }
        />
      </ul>
    );
  const candidates = query.data?.items ?? [];
  return (
    <>
      <Input
        type="search"
        label={t("registry.search")}
        value={search}
        onChange={(event) => {
          setSearch(event.target.value);
        }}
      />
      {term &&
        (query.isError ? (
          <ErrorState error={query.error} onRetry={query.refetch} />
        ) : query.isPending ? (
          <LoadingState layout="inline" />
        ) : (
          <>
            {candidates.length === 0 && <p>{t("registry.noMatch")}</p>}
            <ul className="ui-plain-list">
              {candidates.map((person) => (
                <RecordRow
                  key={person.person_id}
                  title={identity(person)}
                  actions={
                    person.is_active && person.account_status === "missing" ? (
                      <Button variant="secondary" onClick={() => choose(person)}>
                        {t("people.use")}
                      </Button>
                    ) : (
                      <ValueText>{t("repair.unavailable")}</ValueText>
                    )
                  }
                />
              ))}
            </ul>
            <LoadMore {...query.continuation} />
          </>
        ))}
    </>
  );
}

const blockedReasons = {
  registry_different_person_requires_separate_account: "correction.separate",
  registry_repair_not_applicable: "repair.unchanged",
  registry_repair_target_conflict: "repair.conflict",
  registry_repair_protected_account: "repair.protected",
  student_role_missing: "repair.student",
} as const;

function RepairHistory({ entry }: { entry: RepairPlan["source"] }) {
  const { t } = useTranslation("school");
  return (
    <>
      <p>{t("repair.history", { ...entry })}</p>
      {entry.reports > 0 && <p>{t("repair.reportingRecords", { count: entry.reports })}</p>}
    </>
  );
}

function RepairSummary({
  plan,
  row,
  target,
}: {
  plan: RepairPlan;
  row: RegistryStudentRead;
  target?: PersonChoice;
}) {
  const { t } = useTranslation("school");
  const history = plan.account_history;
  const calendars =
    history && "active_calendar_subscriptions" in history
      ? history.active_calendar_subscriptions
      : undefined;
  const grants =
    history && "unexpired_timetable_grants" in history
      ? history.unexpired_timetable_grants
      : undefined;
  const reason = Object.entries(blockedReasons).find(([key]) => key === plan.reason)?.[1];
  return (
    <>
      <DetailSection title={t(target ? "repair.source" : "repair.record")}>
        <strong>{identity(row)}</strong>
        <RepairHistory entry={plan.source} />
      </DetailSection>
      {target && (
        <DetailSection title={t("repair.target")}>
          <strong>{identity(target)}</strong>
          <RepairHistory entry={plan.target} />
        </DetailSection>
      )}
      {plan.account_history && (
        <p>
          {t("correction.accountHistory", {
            active_teams: plan.account_history.active_teams ?? 0,
            direct_conversations: plan.account_history.direct_conversations ?? 0,
            authored_messages: plan.account_history.authored_messages ?? 0,
            uploaded_files: plan.account_history.uploaded_files ?? 0,
          })}
        </p>
      )}
      {typeof calendars === "number" && (
        <p>{t("correction.calendarCount", { count: calendars })}</p>
      )}
      {typeof grants === "number" && <p>{t("correction.timetableCount", { count: grants })}</p>}
      {plan.history_stays_with_account && <p>{t("correction.retained")}</p>}
      {plan.requires_personal_activation && <p role="alert">{t("correction.activation")}</p>}
      {plan.issue_separate_account && <p>{t("correction.separate")}</p>}
      {!plan.issue_separate_account && !plan.confirmation_available && (
        <p role="alert">{t(reason ?? "repair.unavailable")}</p>
      )}
    </>
  );
}

export function AccountRepair({ row, onClose }: { row: RegistryStudentRead; onClose: () => void }) {
  const { t } = useTranslation("school");
  const actions = useRegistryActions();
  const router = useRouter();
  const [mode, setMode] = useState(row.link_state === "confirmed" ? "move" : "restore");
  const [person, choose] = useState<PersonChoice>();
  const [reason, setReason] = useState("");
  const [verified, verify] = useState(false);
  const [stale, setStale] = useState(false);
  const moving = mode === "move";
  const target = moving ? person : undefined;
  const targetId = moving ? target?.person_id : row.person_id;
  const preview = useMutation({
    retry: false,
    onSuccess: () => setStale(false),
    gcTime: 0,
    mutationFn: async (body: RepairRequest) => {
      actions.checkSession();
      const plan = await previewRepair(row.id, body);
      actions.checkSession();
      return { plan, body };
    },
  });
  const review = () => {
    if (targetId)
      preview.mutate({
        target_person_id: targetId,
        reason: reason.trim(),
        same_person_confirmed: moving && verified,
      });
  };
  const snapshot = stale ? undefined : preview.data;
  const ready =
    !!snapshot &&
    snapshot.body.target_person_id === targetId &&
    snapshot.body.reason === reason.trim() &&
    snapshot.plan.confirmation_available &&
    (!moving || (verified && snapshot.body.same_person_confirmed === true));
  return (
    <CommandForm
      title={t("repair.title")}
      onClose={onClose}
      values={{ mode, targetId, reason, verified }}
      onSaved={() => {
        onClose();
        if (target && snapshot?.plan.requires_personal_activation)
          router.push(
            target.registry_student_id
              ? registryHref(target.registry_student_id)
              : personHref(target.person_id),
          );
      }}
      recoverable
      errorKey={String(preview.submittedAt)}
      busy={preview.isPending}
      submitTone="danger"
      submitLabel={t(moving ? "repair.move" : "repair.restore")}
      onSubmit={async () => {
        if (!ready) throw new Error(t("registry.stale"));
        try {
          return await actions.repair(row.id, {
            ...snapshot.body,
            expected_revision: snapshot.plan.preview_revision,
          });
        } catch (error) {
          const failure = error as ApiError | null;
          if (failure?.status === 409 || failure?.code === "RESOURCE_CONFLICT") setStale(true);
          throw error;
        }
      }}
      steps={[
        {
          title: t("repair.record"),
          complete: !!targetId && !!reason.trim() && (!moving || verified),
          content: (
            <>
              <strong>{identity(row)}</strong>
              {row.link_state === "confirmed" ? (
                <p>{t("repair.move")}</p>
              ) : (
                <ChoiceGroup
                  label={t("repair.title")}
                  value={mode}
                  onChange={(value) => {
                    verify(false);
                    setMode(value);
                  }}
                  options={[
                    { value: "restore", label: t("repair.restore") },
                    { value: "move", label: t("repair.move") },
                  ]}
                />
              )}
              <p>{t(moving ? "repair.warning" : "repair.restoreHint")}</p>
              {moving && (
                <TargetPicker
                  target={person}
                  choose={(value) => {
                    verify(false);
                    choose(value);
                  }}
                />
              )}
              {moving && target && (
                <Checkbox
                  label={t("repair.verified")}
                  checked={verified}
                  onChange={(event) => verify(event.target.checked)}
                />
              )}
              <Textarea
                required
                label={t("registry.reason")}
                maxLength={limits.repairReason}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
              <p>{t("registry.reasonHint")}</p>
            </>
          ),
        },
        {
          title: t("repair.review"),
          onEnter: review,
          complete: ready,
          content: preview.isError ? (
            <ErrorState error={preview.error} onRetry={review} />
          ) : preview.isPending ? (
            <LoadingState />
          ) : (
            <>
              {snapshot && (
                <>
                  <RepairSummary plan={snapshot.plan} row={row} target={target} />
                  <p>{reason}</p>
                </>
              )}

              <Button variant="secondary" onClick={review}>
                {t("repair.refresh")}
              </Button>
            </>
          ),
        },
      ]}
    />
  );
}
