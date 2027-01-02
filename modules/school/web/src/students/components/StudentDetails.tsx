import {
  AccountMessageAction,
  AsyncList,
  addDays,
  Badge,
  Button,
  DatePicker,
  DateText,
  DetailList,
  DetailSection,
  Dialog,
  DialogActions,
  dateLabel,
  EmptyState,
  ErrorState,
  LoadingState,
  LoadMore,
  ProfilePreview,
  queryContent,
  RecordRow,
  Stack,
  today,
  useAuthStore,
  usePagedRows,
  useRecordScope,
  useReferenceNames,
  useTranslation,
  ViewSwitcher,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { Contact, School, Users } from "lucide-react";
import { type ReactNode, useState } from "react";

import { SchoolYearScope } from "../../years/components/SchoolYearScope";
import { studentQueries } from "../api";

// pro otevreni detailu zaka, zachovej navrat na puvodni radek.
type StudentDetailsProps = {
  student: string;
  accountId: string | null;
  name: string;
  username?: string;
  avatarUrl?: string | null;
  active?: boolean;
  onDate?: string;
};

export function StudentDetailsButton(props: StudentDetailsProps) {
  const session = useAuthStore((state) => state.sessionVersion);
  return (
    <StudentDialog key={JSON.stringify([session, props.student, props.accountId])} {...props} />
  );
}

function StudentDialog({
  student,
  accountId,
  name,
  username,
  avatarUrl,
  active,
  onDate,
}: StudentDetailsProps) {
  const { t } = useTranslation("school");
  const scope = useRecordScope();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="secondary"
        onClick={() => setOpen(true)}
        aria-label={t("student.openNamed", { name })}
      >
        {t("student.open")}
      </Button>
      <Dialog
        placement="end"
        open={open}
        title={<ProfilePreview name={name} username={username} avatarUrl={avatarUrl} />}
        onClose={() => setOpen(false)}
        showCancel
      >
        {scope ? (
          <StudentDetails student={student} onDate={onDate} />
        ) : (
          <SchoolYearScope>
            {(selector) => <StudentDetails student={student} onDate={onDate} filters={selector} />}
          </SchoolYearScope>
        )}
        {active !== false && accountId && (
          <DialogActions>
            <AccountMessageAction
              userId={accountId}
              name={name}
              onNavigate={() => setOpen(false)}
            />
          </DialogActions>
        )}
      </Dialog>
    </>
  );
}

function StudentDetails({
  student,
  onDate,
  filters,
}: {
  student: string;
  onDate?: string;
  filters?: ReactNode;
}) {
  const { t } = useTranslation("school");
  const scope = useRecordScope();
  const year = String(scope?.defaults.school_year_id ?? "");
  const [view, setView] = useState("overview");
  const [chosenDay, setDay] = useState(onDate ?? today());
  const min = scope?.interval.start ?? today();
  const max = scope?.interval.end ? addDays(scope.interval.end, -1) : today();
  const day = chosenDay < min ? min : chosenDay > max ? max : chosenDay;
  if (!year) return <EmptyState title={t("classes.needYear")} />;
  return (
    <Stack>
      <ViewSwitcher
        label={t("student.navigation")}
        value={view}
        onChange={setView}
        items={[
          { id: "overview", title: t("student.overview"), icon: Contact },
          { id: "classes", title: t("student.classes"), icon: School },
          { id: "groups", title: t("student.groups"), icon: Users },
        ]}
      />
      {filters}
      {view === "overview" ? (
        <StudentOverview student={student} day={day} onDayChange={setDay} />
      ) : (
        <StudentHistory
          key={view}
          student={student}
          kind={view === "classes" ? "classes" : "groups"}
        />
      )}
    </Stack>
  );
}

function StudentOverview({
  student,
  day,
  onDayChange,
}: {
  student: string;
  day: string;
  onDayChange: (day: string) => void;
}) {
  const { t } = useTranslation("school");
  const scope = useRecordScope();
  const min = scope?.interval.start ?? today();
  const max = scope?.interval.end ? addDays(scope.interval.end, -1) : today();
  const query = useQuery(
    studentQueries.context(student, String(scope?.defaults.school_year_id ?? ""), day),
  );
  const names = useReferenceNames(["study_fields", "specializations"]);
  const row = query.data;
  return (
    <Stack>
      <DatePicker
        fieldWidth="standard"
        label={t("student.day")}
        value={day}
        onChange={onDayChange}
        min={min}
        max={max}
        required
      />
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : (
        row && (
          <>
            <DetailList
              layout="pairs"
              items={[
                {
                  key: "class",
                  kind: "group" as const,
                  label: t("student.class"),
                  value: row.enrollment?.class_name ?? t("student.unassigned"),
                },
                {
                  key: "status",
                  kind: "label" as const,
                  label: t("student.status"),
                  value: (
                    <Badge kind="status">
                      {t(row.is_active ? "student.active" : "student.inactive")}
                    </Badge>
                  ),
                },
                ...(row.enrollment
                  ? [
                      {
                        key: "period",
                        fullWidth: true,
                        label: t("student.period"),
                        value: row.enrollment.valid_to
                          ? t("student.range", {
                              from: dateLabel(row.enrollment.valid_from),
                              to: dateLabel(addDays(row.enrollment.valid_to, -1)),
                            })
                          : t("student.from", { date: dateLabel(row.enrollment.valid_from) }),
                      },
                    ]
                  : []),
                ...(row.enrollment?.study_field_id
                  ? [
                      {
                        key: "field",
                        label: t("student.studyField"),
                        value:
                          names.study_fields?.[row.enrollment.study_field_id] ??
                          t("student.unavailable"),
                      },
                    ]
                  : []),
                ...(row.enrollment?.specialization_id
                  ? [
                      {
                        key: "specialization",
                        label: t("student.specialization"),
                        value:
                          names.specializations?.[row.enrollment.specialization_id] ??
                          t("student.unavailable"),
                      },
                    ]
                  : []),
              ]}
            />
            <DetailSection title={t("student.teachingGroups")}>
              {row.groups.length ? (
                <p>{row.groups.map((group) => group.name).join(", ")}</p>
              ) : (
                <p>{t("student.noGroups")}</p>
              )}
            </DetailSection>
            <DetailSection title={t("student.contacts")}>
              <p className="panel-description">{t("student.contactsHint")}</p>
              {row.authorized_contacts.length ? (
                <ul className="ui-plain-list">
                  {row.authorized_contacts.map((contact) => (
                    <RecordRow key={contact.id} title={contact.name}>
                      {contact.email && (
                        <p>
                          <a className="ui-link" href={`mailto:${contact.email}`}>
                            {contact.email}
                          </a>
                        </p>
                      )}
                      {contact.phone && (
                        <p>
                          <a className="ui-link" href={`tel:${contact.phone}`}>
                            {contact.phone}
                          </a>
                        </p>
                      )}
                      <DetailList
                        layout="pairs"
                        items={[
                          {
                            key: "read",
                            label: t("student.canRead"),
                            value: t(contact.can_read ? "student.yes" : "student.no"),
                          },
                          {
                            key: "excuse",
                            label: t("student.canExcuse"),
                            value: t(contact.can_request_excuse ? "student.yes" : "student.no"),
                          },
                        ]}
                      />
                    </RecordRow>
                  ))}
                </ul>
              ) : (
                <p>{t("student.noContacts")}</p>
              )}
            </DetailSection>
          </>
        )
      )}
    </Stack>
  );
}

function StudentHistory({ student, kind }: { student: string; kind: "classes" | "groups" }) {
  const { t } = useTranslation("school");

  const query = usePagedRows((offset) => studentQueries.retired(student, kind, offset), 20);
  const names = useReferenceNames([kind === "classes" ? "classes" : "teaching_groups"]);
  return (
    <Stack>
      <p>{t("student.historyHint")}</p>
      <AsyncList
        state={queryContent(query)}
        label={t(kind === "classes" ? "student.classes" : "student.groups")}
        onRetry={() => query.refetch()}
        getKey={(row) => row.id}
        className="ui-plain-list"
        empty={<EmptyState title={t("student.noHistory")} />}
      >
        {(item) =>
          item.status === "loading" ? (
            <RecordRow pending />
          ) : (
            <RecordRow
              title={
                names[kind === "classes" ? "classes" : "teaching_groups"]?.[
                  "class_id" in item.data ? item.data.class_id : item.data.group_id
                ] ?? t("student.unavailable")
              }
            >
              <DetailList
                items={[
                  {
                    key: "effective",
                    kind: "date" as const,
                    label: t("student.effective"),
                    value: <DateText value={item.data.effective_on} />,
                  },
                  {
                    key: "retired",
                    kind: "date" as const,
                    label: t("student.archived"),
                    value: <DateText value={item.data.retired_at} includeTime />,
                  },
                ]}
              />
            </RecordRow>
          )
        }
      </AsyncList>
      <LoadMore {...query.continuation} />
    </Stack>
  );
}
