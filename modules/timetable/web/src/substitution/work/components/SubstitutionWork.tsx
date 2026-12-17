import {
  Button,
  DateText,
  DisclosureSummary,
  ErrorState,
  LoadingState,
  Pagination,
  RecordRow,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { ExtraDetail } from "../../extra/components/ExtraDetail";
import { useSubstitutionWork } from "../api";
export function SubstitutionWork({ from, to }: { from: string; to: string }) {
  const { t } = useTranslation("timetable");
  const [offset, setOffset] = useState(0);
  const [extraId, setExtraId] = useState("");
  const query = useSubstitutionWork(from, to, offset);
  const data = query.data;
  if (query.isPending) return <LoadingState layout="inline">{t("work.title")}</LoadingState>;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  if (!data) return null;
  const total = Math.max(data.total_extra_lessons, data.total_unavailability);
  if (!total && !extraId) return null;
  return (
    <details>
      <DisclosureSummary>
        {t("work.summary", {
          extras: data.total_extra_lessons,
          unavailable: data.total_unavailability,
        })}
      </DisclosureSummary>
      {data.extra_lessons.length > 0 && (
        <>
          <h3>{t("work.extras")}</h3>
          <ul className="ui-plain-list">
            {data.extra_lessons.map((row) => (
              <RecordRow
                key={row.id}
                title={row.subject_name}
                actions={
                  row.allowed_actions.includes("review") && (
                    <Button variant="secondary" onClick={() => setExtraId(row.id)}>
                      {t("work.reviewExtra")}
                    </Button>
                  )
                }
              >
                <p>
                  {row.group_name}
                  {", "}
                  {row.teacher_name}
                </p>
                <DateText value={row.starts_at} includeTime />
                <p>{row.unresolved_reasons.map((reason) => t(`work.${reason}`)).join(", ")}</p>
              </RecordRow>
            ))}
          </ul>
        </>
      )}
      {data.unavailability.length > 0 && (
        <>
          <h3>{t("work.unavailable")}</h3>
          <ul className="ui-plain-list">
            {data.unavailability.map((row) => (
              <RecordRow key={`${row.kind}:${row.id}`} title={row.resource_name}>
                <p>{t(row.kind === "teacher" ? "work.teacher" : "work.room")}</p>
                <DateText value={row.starts_at} includeTime />
                {" – "}
                <DateText value={row.ends_at} includeTime />
              </RecordRow>
            ))}
          </ul>
        </>
      )}
      <Pagination
        offset={offset}
        pageSize={10}
        count={Math.max(data.extra_lessons.length, data.unavailability.length)}
        total={total}
        pending={query.isFetching}
        onChange={setOffset}
      />
      {extraId && <ExtraDetail id={extraId} onClose={() => setExtraId("")} />}
    </details>
  );
}
