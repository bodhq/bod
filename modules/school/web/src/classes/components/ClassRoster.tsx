import type { Row } from "@bod/core";

import {
  addDays,
  Badge,
  Button,
  ButtonLink,
  Checkbox,
  DatePicker,
  DateRangePicker,
  Dialog,
  DialogActions,
  DisclosureSummary,
  dateLabel,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Pagination,
  Panel,
  PanelHeader,
  ProfilePreview,
  RecordDialog,
  RecordRow,
  RecordScopeProvider,
  RowActions,
  request,
  resourcePath,
  rowLabel,
  Select,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useState } from "react";

import { StudentFamilies } from "../../families/components/StudentFamilies";
import { PersonCode } from "../../people/components/PersonCode";
import { StudentDetailsButton } from "../../students/components/StudentDetails";
import { registryHref } from "../../workspace/school-navigation";
import { useClassRoster } from "../hooks/useClassRoster";
import { EnrollmentDialog } from "./EnrollmentDialog";

export function ClassRoster({
  classroom,
  initialSearch,
  initialDay,
}: {
  classroom: Row;
  initialSearch?: string;
  initialDay?: string;
}) {
  const { t } = useTranslation("school");
  const [transferStudent, setTransferStudent] = useState<{
    id: string;
    name: string;
    classId: string;
  } | null>(null);
  const [enrolling, setEnrolling] = useState(false);
  const [familyStudent, setFamilyStudent] = useState<string | null>(null);
  const {
    can,
    context,
    day,
    setDay,
    offset,
    setOffset,
    pageSize,
    directory,
    group,
    groups,
    studentSearch,
    filterGroup,
    filterStudents,
    matched,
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
    registry,
    years,
    enrollments,
    year,
    rows,
    yearStart,
    yearEnd,
    candidates,
    pool,
    assign,
  } = useClassRoster({ classroom, initialSearch, initialDay });
  if (years.isPending)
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
  if (years.isError)
    return (
      <ErrorState
        error={context.error ?? years.error}
        onRetry={() => {
          void context.refetch();
          void years.refetch();
        }}
      />
    );
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={t("roster.title")}
        actions={
          <>
            {can("school.manage") && (
              <Button disabled={!year} onClick={() => setEnrolling(true)}>
                {t("roster.add")}
              </Button>
            )}
            {can("school.manage") && (
              <Button
                variant="secondary"
                disabled={!year || enrollments.isPending || enrollments.isError}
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
                {t("enrollment.customPeriod")}
              </Button>
            )}
          </>
        }
      />
      <div className="ui-form-grid" data-layout="filters">
        <DatePicker
          label={t("student.day")}
          value={day}
          min={yearStart}
          max={yearEnd ? addDays(yearEnd, -1) : undefined}
          onChange={setDay}
          required
        />
        <Input
          type="search"
          label={t("roster.find")}
          value={studentSearch}
          onChange={(event) => filterStudents(event.target.value)}
        />
        {(groups.size > 0 || group) && (
          <Select searchable label={t("roster.group")} value={group} onValueChange={filterGroup}>
            <option value="">{t("roster.anyGroup")}</option>
            {[...groups].map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        )}
      </div>
      {context.data && <p role="status">{t("roster.count", { count: matched })}</p>}
      {((can("users.manage") && accounts.isError) || enrollments.isError || registry?.isError) && (
        <ErrorState
          error={accounts.error ?? enrollments.error ?? registry?.error}
          onRetry={() => {
            if (can("users.manage")) void accounts.refetch();
            if (registry?.isError) void registry.refetch();
            void enrollments.refetch();
          }}
        />
      )}
      {context.isPending ? (
        <LoadingState
          placeholder={
            <ul className="ui-plain-list">
              <RecordRow pending />
              <RecordRow pending />
              <RecordRow pending />
            </ul>
          }
        />
      ) : context.isError ? (
        <ErrorState error={context.error} onRetry={() => context.refetch()} />
      ) : !rows.length && (studentSearch || group) ? (
        <EmptyState
          title={t("roster.noMatch")}
          action={
            <Button
              variant="secondary"
              onClick={() => {
                filterGroup("");
                filterStudents("");
              }}
            >
              {t("roster.reset")}
            </Button>
          }
        />
      ) : !rows.length ? (
        <EmptyState title={t("roster.empty")}>{t("roster.emptyHint")}</EmptyState>
      ) : (
        <ul className="ui-plain-list">
          {rows.map((row) => {
            const student = directory.get(row.student_id);
            const name = row.name;
            return (
              <RecordRow
                key={String(row.id)}
                title={
                  <ProfilePreview
                    name={name}
                    avatarUrl={student?.avatar_url}
                    username={student?.username}
                  />
                }
                metadata={
                  <Badge kind="date">
                    {row.valid_from !== yearStart || row.valid_to !== yearEnd
                      ? row.valid_to
                        ? t("student.range", {
                            from: dateLabel(row.valid_from),
                            to: dateLabel(addDays(row.valid_to, -1)),
                          })
                        : t("student.from", { date: dateLabel(row.valid_from) })
                      : t("roster.wholeYear")}
                  </Badge>
                }
                actions={
                  <>
                    <StudentDetailsButton
                      student={String(row.student_id)}
                      accountId={
                        registry && row.registry_student_id && !student?.registryId
                          ? null
                          : (student?.messageAccountId ?? null)
                      }
                      username={student?.username}
                      avatarUrl={student?.avatar_url}
                      active={student?.is_active}
                      name={name}
                      onDate={day}
                    />
                    {can("registry.manage") && row.registry_student_id && (
                      <ButtonLink variant="secondary" href={registryHref(row.registry_student_id)}>
                        {t("registry.navigation")}
                      </ButtonLink>
                    )}
                    {can("school.manage") && (
                      <RowActions
                        label={name}
                        primary={{
                          label: t("enrollment.transfer"),
                          onClick: () =>
                            setTransferStudent({
                              id: String(row.student_id),
                              name,
                              classId: String(classroom.id),
                            }),
                        }}
                        actions={[
                          {
                            label: t("roster.editEnrollment"),
                            onClick: () => setEditingRange(row),
                          },
                          ...(can("users.manage")
                            ? [
                                {
                                  label: t("roster.family"),
                                  onClick: () => setFamilyStudent(String(row.student_id)),
                                },
                              ]
                            : []),
                        ]}
                      />
                    )}
                  </>
                }
              >
                {!!row.groups.length && (
                  <ValueText>{row.groups.map((item) => item.name).join(", ")}</ValueText>
                )}
              </RecordRow>
            );
          })}
        </ul>
      )}
      <Pagination
        offset={offset}
        pageSize={pageSize}
        count={rows.length}
        total={matched}
        pending={context.isFetching}
        onChange={setOffset}
      />
      {enrolling && (
        <EnrollmentDialog
          target={String(classroom.id)}
          date={yearStart}
          onClose={() => setEnrolling(false)}
        />
      )}
      {transferStudent && (
        <EnrollmentDialog
          student={transferStudent}
          date={day}
          onClose={() => setTransferStudent(null)}
        />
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
                min={yearStart}
                max={yearEnd ? addDays(yearEnd, -1) : undefined}
                value={{ from: periodStart, to: periodEnd ? addDays(periodEnd, -1) : "" }}
                disabled={assign.isPending}
                onChange={({ from, to }) => {
                  setSelected([]);
                  setPeriodStart(from);
                  setPeriodEnd(to ? addDays(to, 1) : "");
                }}
              />
            </div>
          </details>
          <p className="text-sm text-(--color-muted-foreground)">{t("roster.candidatesHint")}</p>
          {pool.isError ? (
            <ErrorState error={pool.error} onRetry={pool.refetch} />
          ) : pool.isPending ? (
            <LoadingState layout="inline" />
          ) : (
            <div className="max-h-72 space-y-1 overflow-y-auto">
              {candidates.map((user) => (
                <Checkbox
                  key={user.id}
                  label={
                    <span className="ui-stack gap-1">
                      <span>{user.name}</span>
                      <PersonCode code={user.record_code} />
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
          )}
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
                disabled={!selected.length || !pool.isSuccess || pool.isFetching}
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
