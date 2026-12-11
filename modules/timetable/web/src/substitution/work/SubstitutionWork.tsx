import {
  ButtonLink,
  DateText,
  DetailList,
  EmptyState,
  ErrorState,
  LoadingState,
  Pagination,
  Panel,
  PanelHeader,
  RecordRow,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { useSubstitutionWork } from "./api";
export function SubstitutionWork({ from, to }: { from: string; to: string }) {
  const { t } = useTranslation("timetable");
  const [offset, setOffset] = useState(0);
  const query = useSubstitutionWork(from, to, offset);
  const data = query.data;
  const href = `/app/timetable?view=changes&changesTab=extra&changesFrom=${from}&changesTo=${to}`;
  return (
    <Panel>
      <PanelHeader title={t("work.title")} description={t("work.hint")} />
      {query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : (
        data && (
          <div className="ui-stack">
            <DetailList
              items={[
                { key: "lessons", label: t("work.lessons"), value: data.total_lessons },
                { key: "extras", label: t("work.extras"), value: data.total_extra_lessons },
                {
                  key: "unavailable",
                  label: t("work.unavailable"),
                  value: data.total_unavailability,
                },
              ]}
            />
            {data.total_lessons === 0 && data.total_extra_lessons === 0 && (
              <EmptyState title={t("work.clear")} />
            )}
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
                          <ButtonLink variant="secondary" href={href}>
                            {t("work.reviewExtra")}
                          </ButtonLink>
                        )
                      }
                    >
                      <p>
                        {row.group_name}
                        {", "}
                        {row.teacher_name}
                      </p>
                      <DateText value={row.starts_at} includeTime />
                      <p>
                        {row.unresolved_reasons.map((reason) => t(`work.${reason}`)).join(", ")}
                      </p>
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
              pending={query.isFetching}
              onChange={setOffset}
            />
          </div>
        )
      )}
    </Panel>
  );
}
