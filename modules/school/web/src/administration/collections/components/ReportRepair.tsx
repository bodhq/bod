import type { CollectionRead } from "@bod/api-client";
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
      </Panel>
      {target.source === "study" ? (
        <StudyHistory
          institution={collection.institution_id}
          review={{ student, onClose: review.close, onSaved: review.saved }}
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
