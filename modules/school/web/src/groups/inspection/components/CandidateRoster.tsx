import type { Row } from "@bod/core";

import { zCandidatesApiV1SchoolTeachingGroupsGroupIdCandidatesGetQuery as candidateQuery } from "@bod/api-client/zod.gen";
import {
  addDays,
  ChoiceGroup,
  DataTable,
  DatePicker,
  EmptyState,
  ErrorState,
  FormGrid,
  Input,
  LoadingState,
  LoadMore,
  recordQueries,
  rowLabel,
  Stack,
  today,
  usePagedRows,
  useRecordCatalog,
  useRecordScope,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { groupInspectionQueries } from "../api";

export function CandidateRoster({ group }: { group: Row }) {
  const { t } = useTranslation("school");
  const scope = useRecordScope();
  const { getResource } = useRecordCatalog();
  const divisions = useQuery({
    ...recordQueries.all(getResource("group_divisions")),
    enabled: !!group.division_id,
  });
  const division = divisions.data?.find((row) => row.id === group.division_id);
  const min =
    [scope?.interval.start ?? "", division ? String(division.effective_from) : ""].sort().at(-1) ||
    today();
  const max = scope?.interval.end ? addDays(scope.interval.end, -1) : today();
  const [selectedDay, setDay] = useState("");
  const day = selectedDay || (today() < min ? min : today() > max ? max : today());
  const [search, setSearch] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [mode, setMode] = useState("all");

  useEffect(() => {
    const timer = setTimeout(() => {
      setSubmitted(search);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);
  const ready = !group.division_id || !!division;
  const query = usePagedRows(
    (offset) =>
      groupInspectionQueries.candidates(
        String(group.id),
        day,
        submitted,
        mode === "new",
        offset,
        ready,
      ),
    20,
  );
  return (
    <Stack>
      <p>{t("inspection.candidatesHint")}</p>
      {group.division_id && divisions.isPending ? (
        <LoadingState />
      ) : group.division_id && (divisions.isError || !division) ? (
        <ErrorState
          title={t("inspection.divisionUnavailable")}
          error={divisions.error}
          onRetry={() => divisions.refetch()}
        />
      ) : (
        <>
          <FormGrid layout="filters">
            <DatePicker
              required
              label={t("inspection.day")}
              value={day}
              min={min}
              max={max}
              onChange={(value) => {
                setDay(value);
              }}
            />
            <Input
              type="search"
              label={t("inspection.search")}
              value={search}
              maxLength={candidateQuery.shape.q.unwrap().unwrap().maxLength ?? undefined}
              onChange={(event) => setSearch(event.target.value)}
            />
            <ChoiceGroup
              variant="filter"
              layout="grid"
              label={t("inspection.filter")}
              value={mode}
              onChange={(value) => {
                setMode(value);
              }}
              options={[
                { value: "all", label: t("inspection.all") },
                { value: "new", label: t("inspection.notMembers") },
              ]}
            />
          </FormGrid>
          {query.error ? (
            <ErrorState error={query.error} onRetry={() => query.refetch()} />
          ) : (
            <DataTable
              label={t("inspection.candidates")}
              rows={query.data ?? []}
              pending={query.isPending}
              getKey={(row) => row.student_id}
              columns={[
                {
                  key: "student",
                  label: t("inspection.student"),
                  render: (row) => {
                    const name = rowLabel({ ...row, id: row.student_id });
                    return (
                      <div>
                        <p>{name}</p>
                        {name !== row.username && (
                          <ValueText className="text-sm font-normal text-(--color-muted-foreground)">
                            {row.username}
                          </ValueText>
                        )}
                      </div>
                    );
                  },
                },
                { key: "class", label: t("inspection.class"), render: (row) => row.class_name },
                {
                  key: "member",
                  label: t("inspection.member"),
                  render: (row) => (
                    <ValueText>{t(row.is_member ? "inspection.yes" : "inspection.no")}</ValueText>
                  ),
                },
              ]}
            />
          )}
          {!query.isPending && !query.isError && !query.data?.length && (
            <EmptyState title={t("inspection.empty")} />
          )}
          <LoadMore {...query.continuation} />
        </>
      )}
    </Stack>
  );
}
