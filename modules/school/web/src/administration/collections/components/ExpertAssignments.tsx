import type { ExpertAssignmentRead, InstitutionChoice } from "@bod/api-client";

import {
  type AccountChoice,
  ActiveAccountSearch,
  accountIdentityQuery,
  CommandForm,
  DisclosureSummary,
  ErrorState,
  LoadingState,
  NavigationButton,
  RecordRow,
  TextContent,
  toast,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { reporting, useReportingActions } from "../api";

type Decision = { account: AccountChoice; active: boolean; version: number };

export function ExpertAssignments({ institution }: { institution: InstitutionChoice }) {
  const { t } = useTranslation("school");
  const [expanded, setExpanded] = useState(false);
  return (
    <details onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <DisclosureSummary>{t("report.experts")}</DisclosureSummary>
      {expanded && <Assignments key={institution.id} institution={institution} />}
    </details>
  );
}

function Assignments({ institution }: { institution: InstitutionChoice }) {
  const { t } = useTranslation("school");
  const assignments = useQuery(reporting.experts(institution.id));
  const [decision, review] = useState<Decision>();
  const actions = useReportingActions();
  if (assignments.isError)
    return <ErrorState error={assignments.error} onRetry={assignments.refetch} />;
  if (assignments.isPending) return <LoadingState />;
  const active = assignments.data.filter((row) => row.active);
  return (
    <div className="ui-stack">
      <p className="panel-description">{t("report.expertsHint")}</p>
      {active.length ? (
        <ul className="ui-plain-list">
          {active.map((row) => (
            <AssignedExpert key={row.user_id} row={row} review={review} />
          ))}
        </ul>
      ) : (
        <p>{t("report.noExperts")}</p>
      )}
      <Candidates assignments={assignments.data} review={review} />
      {decision && (
        <CommandForm
          recoverable
          presentation="dialog"
          values={decision}
          title={t(decision.active ? "report.assign" : "report.revoke")}
          submitLabel={t(decision.active ? "report.assign" : "report.revoke")}
          submitTone={decision.active ? undefined : "danger"}
          onSaved={() => {
            review(undefined);
            toast.success(t(decision.active ? "report.granted" : "report.revoked"));
          }}
          onClose={() => review(undefined)}
          onSubmit={() =>
            actions.assignExpert(institution.id, {
              user_id: decision.account.id,
              active: decision.active,
              expected_version: decision.version,
            })
          }
        >
          <TextContent>
            {t("report.institution", { name: institution.name, izo: institution.izo })}
          </TextContent>
          <strong>{decision.account.name}</strong>
          <TextContent>{decision.account.username}</TextContent>
          <p>{t(decision.active ? "report.grantHint" : "report.revokeHint")}</p>
        </CommandForm>
      )}
    </div>
  );
}

function AssignedExpert({
  row,
  review,
}: {
  row: ExpertAssignmentRead;
  review: (item: Decision) => void;
}) {
  const { t } = useTranslation("school");
  const identity = useQuery(accountIdentityQuery(row.user_id));
  if (identity.isError)
    return (
      <RecordRow>
        <ErrorState error={identity.error} onRetry={identity.refetch} />
      </RecordRow>
    );
  const account = identity.data;
  return (
    <RecordRow
      pending={identity.isPending}
      title={identity.isPending ? undefined : (account?.name ?? t("report.unnamedExpert"))}
      actions={
        account && (
          <NavigationButton
            size="default"
            onClick={() => review({ account, active: false, version: row.version })}
          >
            {t("report.revoke")}
          </NavigationButton>
        )
      }
    >
      {account && <TextContent>{account.username}</TextContent>}
    </RecordRow>
  );
}

function Candidates({
  assignments,
  review,
}: {
  assignments: ExpertAssignmentRead[];
  review: (item: Decision) => void;
}) {
  const { t } = useTranslation("school");
  const byUser = new Map(assignments.map((row) => [row.user_id, row]));
  return (
    <ActiveAccountSearch
      label={t("report.expertSearch")}
      action={t("report.assign")}
      empty={t("report.noCandidates")}
      include={(account) => !byUser.get(account.id)?.active}
      onSelect={(account) =>
        review({ account, active: true, version: byUser.get(account.id)?.version ?? 0 })
      }
    />
  );
}
