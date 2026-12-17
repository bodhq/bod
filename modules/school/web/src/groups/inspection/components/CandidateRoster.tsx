import type { Row } from "@bod/core";

import {
  addDays,
  Button,
  ChoiceGroup,
  DataTable,
  DatePicker,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Pagination,
  recordQueries,
  rowLabel,
  today,
  useRecordCatalog,
  useRecordScope,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { groupInspectionQueries } from "../api";

export function GroupCandidatesButton({ group }: { group: Row }) {
  const { t } = useTranslation("school");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t("inspection.candidates")}
      </Button>
      {open && (
        <Dialog open size="wide" title={rowLabel(group)} onClose={() => setOpen(false)} showCancel>
          <CandidateRoster group={group} />
        </Dialog>
      )}
    </>
  );
}
function CandidateRoster({ group }: { group: Row }) {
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
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSubmitted(search);
      setOffset(0);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);
  const ready = !group.division_id || !!division;
  const query = useQuery(
    groupInspectionQueries.candidates(
      String(group.id),
      day,
      submitted,
      mode === "new",
      offset,
      ready,
    ),
  );
  return (
    <div className="ui-stack">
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
          <div className="ui-form-grid" data-layout="filters">
            <DatePicker
              required
              label={t("inspection.day")}
              value={day}
              min={min}
              max={max}
              onChange={(value) => {
                setDay(value);
                setOffset(0);
              }}
            />
            <Input
              label={t("inspection.search")}
              value={search}
              maxLength={100}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <ChoiceGroup
            variant="filter"
            stretch={false}
            label={t("inspection.filter")}
            value={mode}
            onChange={(value) => {
              setMode(value);
              setOffset(0);
            }}
            options={[
              { value: "all", label: t("inspection.all") },
              { value: "new", label: t("inspection.notMembers") },
            ]}
          />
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
          <Pagination
            offset={offset}
            pageSize={20}
            count={query.data?.length ?? 0}
            pending={query.isFetching}
            onChange={setOffset}
          />
        </>
      )}
    </div>
  );
}
