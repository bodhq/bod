import type { CollectionRead, ReportIssue } from "@bod/api-client";
import type { CollectionReview, Repair } from "../hooks/useCollectionReview";

import {
  DateText,
  EmptyState,
  ErrorState,
  LoadingState,
  NavigationButton,
  Panel,
  PanelHeader,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { reportIssueKey } from "../../../i18n/report-issues";
import { StudyHistory } from "../../history/views/StudyHistory";
import { reporting } from "../api";
import { ReportRecordRepair } from "./ReportingRecords";

function studyContext(issue: ReportIssue) {
  const { event_id, event_ids, full_months, touched_months } = issue.context ?? {};
  const ids = [event_id, ...(Array.isArray(event_ids) ? event_ids : [])];
  const events = new Set(ids.filter((id): id is string => typeof id === "string" && !!id));
  const months =
    issue.code === "registry_study_interruption_months_review" &&
    typeof full_months === "number" &&
    Number.isSafeInteger(full_months) &&
    full_months >= 0 &&
    typeof touched_months === "number" &&
    Number.isSafeInteger(touched_months) &&
    touched_months >= full_months
      ? { full: full_months, touched: touched_months }
      : null;
  return { events, months };
}

export function ReportRepair({
  collection,
  review,
  target,
}: {
  collection: CollectionRead;
  review: CollectionReview;
  target: Repair;
}) {
  const { t } = useTranslation("school");
  const { issue, student, name } = target;
  const { events, months } = studyContext(issue);
  const profiles = useQuery({ ...reporting.profiles(), enabled: target.source === "record" });
  const plan = review.preview.data;
  const profile = profiles.data?.find(
    (row) => row.id === collection.profile_id && row.revision === plan?.profile_revision,
  );
  const back = (
    <NavigationButton size="default" onClick={review.close}>
      {t("review.back")}
    </NavigationButton>
  );
  return (
    <div className="ui-stack">
      <Panel className="ui-stack">
        <PanelHeader
          title={
            <span ref={review.heading} tabIndex={-1}>
              {name}
            </span>
          }
          eyebrow={collection.collection_code}
          description={t(reportIssueKey(issue.code))}
        />
        <div className="page-actions">
          <DateText value={collection.reference_date} />
          {issue.field && <strong>{issue.field}</strong>}
        </div>
        {months && <p>{t("review.interruptionMonths", months)}</p>}
      </Panel>
      {target.source === "study" ? (
        <StudyHistory
          institution={collection.institution_id}
          review={{ student, events, onClose: review.close, onSaved: review.saved }}
        />
      ) : profiles.isError ? (
        <Panel>
          <ErrorState error={profiles.error} onRetry={profiles.refetch} />
          {back}
        </Panel>
      ) : profiles.isPending ? (
        <LoadingState />
      ) : !profile || plan?.collection_id !== collection.id || plan.profile_id !== profile.id ? (
        <Panel>
          <EmptyState title={t("review.changed")} action={back} />
        </Panel>
      ) : (
        <ReportRecordRepair
          profile={profile}
          institution={collection.institution_id}
          target={target}
          part={collection.school_part ?? ""}
          close={review.close}
          onSaved={review.saved}
        />
      )}
    </div>
  );
}
