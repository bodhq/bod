import type { Row } from "@bod/core";

import {
  Avatar,
  addDays,
  Badge,
  BadgeGroup,
  Button,
  Checkbox,
  DateRangePicker,
  Dialog,
  DialogActions,
  DisclosureSummary,
  dateLabel,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Panel,
  PanelHeader,
  RecordDialog,
  RecordRow,
  RecordScopeProvider,
  RowActions,
  request,
  resourcePath,
  rowLabel,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useState } from "react";

import { StudentFamilies } from "../families/StudentFamilies";
import { useClassRoster } from "./useClassRoster";

export function ClassRoster({ classroom }: { classroom: Row }) {
  const { t } = useTranslation("school");
  const [familyStudent, setFamilyStudent] = useState<string | null>(null);
  const {
    can,
    refresh,
    editingRange,
    setEditingRange,
    adding,
    setAdding,
    search,
    setSearch,
    selected,
    setSelected,
    periodStart,
    setPeriodStart,
    periodEnd,
    setPeriodEnd,
    saved,
    setSaved,
    resource,
    accounts,
    years,
    enrollments,
    year,
    rows,
    yearStart,
    yearEnd,
    candidates,
    assign,
  } = useClassRoster({ classroom });
  if (!can("users.manage"))
    return <EmptyState title={t("roster.noAccess")} description={t("roster.accessHint")} />;
  if (accounts.isPending || years.isPending || enrollments.isPending)
    return (
      <Panel className="ui-stack">
        <PanelHeader title={t("roster.title")} />
        <LoadingState
          placeholder={
            <ul className="ui-plain-list">
              <RecordRow pending />
              <RecordRow pending />
              <RecordRow pending />
            </ul>
          }
        />
      </Panel>
    );
  if (accounts.isError || years.isError || enrollments.isError)
    return <ErrorState error={accounts.error ?? years.error ?? enrollments.error} />;
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={t("roster.title")}
        actions={
          <Button
            disabled={!year}
            onClick={() => {
              setPeriodStart(yearStart);
              setPeriodEnd(yearEnd);
              setAdding(true);
              setSelected([]);
              setSaved(0);
              setSearch("");
              assign.reset();
            }}
          >
            {t("roster.add")}
          </Button>
        }
      />
      <BadgeGroup>
        <Badge kind="group">{t("roster.count", { count: rows.length })}</Badge>
        {year && <Badge kind="date">{String(year.name)}</Badge>}
      </BadgeGroup>
      {!rows.length ? (
        <EmptyState title={t("roster.empty")}>{t("roster.emptyHint")}</EmptyState>
      ) : (
        <ul className="ui-plain-list">
          {rows.map((row) => {
            const student = accounts.data.find((user) => user.id === row.student_id);
            const name = student ? rowLabel(student) : t("roster.unavailable");
            return (
              <RecordRow
                key={String(row.id)}
                title={
                  <span className="flex items-center gap-3">
                    <Avatar name={name} src={student?.avatar_url} />
                    <span className="ui-stack gap-1">
                      <span>{name}</span>
                      {student?.username && student.username !== name && (
                        <ValueText className="text-sm font-normal text-(--color-muted-foreground)">
                          {student.username}
                        </ValueText>
                      )}
                    </span>
                  </span>
                }
                metadata={
                  <Badge kind="date">
                    {row.valid_from !== yearStart || row.valid_to !== yearEnd
                      ? `${dateLabel(String(row.valid_from))}–${dateLabel(addDays(String(row.valid_to), -1))}`
                      : t("roster.wholeYear")}
                  </Badge>
                }
                actions={
                  <RowActions
                    label={name}
                    primary={{
                      label: t("roster.editEnrollment"),
                      onClick: () => setEditingRange(row),
                    }}
                    actions={[
                      {
                        label: t("roster.family"),
                        onClick: () => setFamilyStudent(String(row.student_id)),
                      },
                    ]}
                  />
                }
              />
            );
          })}
        </ul>
      )}
      {familyStudent && (
        <Dialog
          open
          title={t("roster.familyTitle", { name: rowLabel(classroom) })}
          onClose={() => setFamilyStudent(null)}
          size="wide"
          showCancel
        >
          <StudentFamilies key={familyStudent} studentId={familyStudent} />
        </Dialog>
      )}
      {editingRange && (
        <RecordScopeProvider value={null}>
          <RecordDialog
            title={t("roster.enrollmentTitle")}
            description={t("roster.enrollmentHint", { name: rowLabel(classroom) })}
            editing
            initial={editingRange}
            useScopeDefaults={false}
            fields={resource.fields
              .filter((field) =>
                ["valid_from", "valid_to", "study_field_id", "specialization_id"].includes(
                  field.name,
                ),
              )
              .map((field) => ({
                ...field,
                label:
                  field.name === "valid_from"
                    ? t("roster.firstDay")
                    : field.name === "valid_to"
                      ? t("roster.lastDay")
                      : field.label,
              }))}
            onClose={() => setEditingRange(null)}
            onSave={async (body) => {
              if (!resource.parsePatch) return;
              await request("PATCH", resourcePath(resource, editingRange), {
                body: resource.parsePatch(body),
              });
              await refresh();
              setEditingRange(null);
            }}
          />
        </RecordScopeProvider>
      )}
      <Dialog
        open={adding}
        title={t("roster.add")}
        onClose={() => {
          if (!assign.isPending) setAdding(false);
        }}
        description={t(
          periodStart === yearStart && periodEnd === yearEnd
            ? "roster.addYearHint"
            : "roster.addPeriodHint",
          { name: rowLabel(classroom), year: String(year?.name ?? "") },
        )}
      >
        <div className="ui-stack">
          <Input
            label={t("selection.search")}
            placeholder={t("selection.searchPlaceholder")}
            value={search}
            disabled={assign.isPending}
            onChange={(event) => setSearch(event.target.value)}
          />
          <details>
            <DisclosureSummary tabIndex={0}>{t("roster.otherPeriod")}</DisclosureSummary>
            <div className="mt-4">
              <DateRangePicker
                allowOpenEnd
                min={yearStart}
                max={yearEnd ? addDays(yearEnd, -1) : undefined}
                value={{ from: periodStart, to: periodEnd ? addDays(periodEnd, -1) : "" }}
                disabled={assign.isPending}
                onChange={({ from, to }) => {
                  setPeriodStart(from);
                  setPeriodEnd(to ? addDays(to, 1) : "");
                }}
              />
            </div>
          </details>
          <p className="text-sm text-(--color-muted-foreground)">{t("roster.candidatesHint")}</p>
          <div className="max-h-72 space-y-1 overflow-y-auto">
            {candidates.map((user) => (
              <Checkbox
                key={user.id}
                label={
                  <span className="ui-stack gap-1">
                    <span>{rowLabel(user)}</span>
                    <ValueText className="text-sm text-(--color-muted-foreground)">
                      {user.username}
                    </ValueText>
                  </span>
                }
                checked={selected.includes(user.id)}
                disabled={assign.isPending}
                onChange={(event) =>
                  setSelected((previous) =>
                    event.target.checked
                      ? [...previous, user.id]
                      : previous.filter((id) => id !== user.id),
                  )
                }
              />
            ))}
            {!candidates.length && (
              <p className="py-5 text-sm text-(--color-muted-foreground)">
                {t("roster.noCandidates")}
              </p>
            )}
          </div>
          {assign.isError && (
            <ErrorState
              title={saved ? t("roster.partial") : t("roster.failed")}
              error={assign.error}
            />
          )}
          <DialogActions>
            <div className="form-actions">
              <Button
                variant="secondary"
                disabled={assign.isPending}
                onClick={() => setAdding(false)}
              >
                {t("roster.cancel")}
              </Button>
              <Button
                isLoading={assign.isPending}
                disabled={!selected.length}
                onClick={() => assign.mutate()}
              >
                {t("roster.assign", { count: selected.length })}
              </Button>
            </div>
          </DialogActions>
        </div>
      </Dialog>
    </Panel>
  );
}
