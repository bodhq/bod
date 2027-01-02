import type { Row } from "@bod/core";

import {
  addDays,
  Button,
  Checkbox,
  DatePicker,
  DateRangePicker,
  Dialog,
  DialogActions,
  dateLabel,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  MoreRows,
  NavigationLink,
  observeScrollEdges,
  Panel,
  PanelHeader,
  PanelToolbar,
  ProfilePreview,
  RecordDialog,
  RecordRow,
  RecordScopeProvider,
  RowActions,
  request,
  resourcePath,
  rowLabel,
  Select,
  Stack,
  SupportingText,
  TaskPage,
  useAuthStore,
  useTranslation,
  ValueText,
} from "@bod/core";
import { type ReactNode, useState } from "react";

import { StudentFamilies } from "../../families/components/StudentFamilies";
import { PersonCode } from "../../people/components/PersonCode";
import { StudentDetailsButton } from "../../students/components/StudentDetails";
import { registryHref } from "../../workspace/school-navigation";
import { useClassRoster } from "../hooks/useClassRoster";
import { EnrollmentPage } from "./EnrollmentPage";

function RosterLoading() {
  return (
    <LoadingState
      placeholder={
        <ul className="ui-plain-list">
          <RecordRow pending />
          <RecordRow pending />
          <RecordRow pending />
        </ul>
      }
    />
  );
}

type RosterProps = {
  filters?: ReactNode;
  classroom: Row;
  initialSearch?: string;
  initialDay?: string;
};

export function ClassRoster(props: RosterProps) {
  const session = useAuthStore((state) => state.sessionVersion);
  return <RosterContent key={session} {...props} />;
}

function RosterContent({ filters, classroom, initialSearch, initialDay }: RosterProps) {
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
    directoryQuery,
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
      <Panel stack>
        <PanelHeader title={t("roster.title")} />
        <RosterLoading />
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
    <Panel stack>
      <PanelHeader
        title={t("roster.title")}
        description={
          context.data && <span role="status">{t("roster.count", { count: matched })}</span>
        }
      />
      <PanelToolbar
        align="end"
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
      >
        {filters}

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
      </PanelToolbar>

      {(directoryQuery.isError || enrollments.isError) && (
        <ErrorState
          error={directoryQuery.error ?? enrollments.error}
          onRetry={() => {
            if (directoryQuery.isError) void directoryQuery.refetch();
            void enrollments.refetch();
          }}
        />
      )}
      {context.isPending ? (
        <RosterLoading />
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
            const otherGroups = row.groups.filter((item) => item.name !== rowLabel(classroom));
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
                  <ValueText kind="date">
                    {row.valid_from !== yearStart || row.valid_to !== yearEnd
                      ? row.valid_to
                        ? t("student.range", {
                            from: dateLabel(row.valid_from),
                            to: dateLabel(addDays(row.valid_to, -1)),
                          })
                        : t("student.from", { date: dateLabel(row.valid_from) })
                      : t("roster.wholeYear")}
                  </ValueText>
                }
                actions={
                  <>
                    <StudentDetailsButton
                      student={String(row.student_id)}
                      accountId={student?.messageAccountId ?? null}
                      username={student?.username}
                      avatarUrl={student?.avatar_url}
                      active={student?.is_active}
                      name={name}
                      onDate={day}
                    />
                    {can("registry.manage") && row.registry_student_id && (
                      <NavigationLink href={registryHref(row.registry_student_id)}>
                        {t("registry.navigation")}
                      </NavigationLink>
                    )}
                    {can("school.manage") && (
                      <RowActions
                        label={name}
                        actions={[
                          {
                            label: t("enrollment.transfer"),
                            onClick: () =>
                              setTransferStudent({
                                id: String(row.student_id),
                                name,
                                classId: String(classroom.id),
                              }),
                          },
                          {
                            label: t("roster.editEnrollment"),
                            onClick: () => setEditingRange(row),
                          },
                          {
                            label: t("roster.family"),
                            onClick: () => setFamilyStudent(String(row.student_id)),
                          },
                        ]}
                      />
                    )}
                  </>
                }
              >
                {!!otherGroups.length && (
                  <ValueText>{otherGroups.map((item) => item.name).join(", ")}</ValueText>
                )}
              </RecordRow>
            );
          })}
        </ul>
      )}
      <MoreRows offset={offset} pageSize={pageSize} total={matched} onChange={setOffset} />
      {enrolling && (
        <EnrollmentPage
          target={String(classroom.id)}
          date={yearStart}
          onClose={() => setEnrolling(false)}
        />
      )}
      {transferStudent && (
        <EnrollmentPage
          student={transferStudent}
          date={day}
          onClose={() => setTransferStudent(null)}
        />
      )}
      {familyStudent && (
        <TaskPage
          open
          title={t("roster.familyTitle", { name: rowLabel(classroom) })}
          onClose={() => setFamilyStudent(null)}
        >
          <StudentFamilies key={familyStudent} studentId={familyStudent} />
        </TaskPage>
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
        <Stack>
          <Input
            type="search"
            label={t("selection.search")}
            placeholder={t("selection.searchPlaceholder")}
            value={search}
            disabled={assign.isPending}
            onChange={(event) => setSearch(event.target.value)}
          />
          <DateRangePicker
            label={t("roster.otherPeriod")}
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

          <SupportingText>{t("roster.candidatesHint")}</SupportingText>
          {pool.isError ? (
            <ErrorState error={pool.error} onRetry={pool.refetch} />
          ) : pool.isPending ? (
            <LoadingState layout="inline" />
          ) : (
            <div
              ref={observeScrollEdges}
              className="ui-picker-options max-h-72 space-y-1 overflow-y-auto"
            >
              {candidates.map((user) => (
                <Checkbox
                  key={user.id}
                  label={
                    <span className="ui-stack" data-spacing="label">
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
                <SupportingText className="py-5">{t("roster.noCandidates")}</SupportingText>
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
        </Stack>
      </Dialog>
    </Panel>
  );
}
