import type { SchoolMembership } from "@bod/api-client";

import {
  addDays,
  Button,
  ButtonLink,
  DateText,
  DetailList,
  DetailSection,
  EmptyState,
  ErrorState,
  LoadingState,
  PanelHeader,
  RecordRow,
  today,
  usePermissions,
  useRecordScope,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";

import { EnrollmentDialog } from "../../../classes/components/EnrollmentDialog";
import { StudentDetailsButton } from "../../../students/components/StudentDetails";
import { familyHref } from "../../../workspace/school-navigation";
import { SchoolYearScope } from "../../../years/components/SchoolYearScope";
import { registryQueries } from "../../api";
export function Memberships({
  student,
  accountId,
  person,
  name,
}: {
  student: string;
  accountId: string | null;
  person?: string | null;
  name: string;
}) {
  const { t } = useTranslation("school");
  const can = usePermissions();
  const query = useQuery(registryQueries.memberships(student, can("school.manage")));
  if (!can("school.manage")) return null;
  return (
    <>
      <PanelHeader
        title={t("registry.memberships")}
        actions={
          person && (
            <>
              <StudentDetailsButton student={person} accountId={accountId} name={name} />
              {can("registry.manage") && (
                <ButtonLink variant="secondary" href={familyHref(person)}>
                  {t("families.edit")}
                </ButtonLink>
              )}
            </>
          )
        }
      />
      {query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <>
          {person && (
            <SchoolYearScope compact inline fallback={<LoadingState />}>
              {(selector) => (
                <EnrollmentAction
                  selector={selector}
                  enrollments={query.data.class_enrollments}
                  person={person}
                  name={name}
                />
              )}
            </SchoolYearScope>
          )}
          {!query.data.class_enrollments.length &&
            !query.data.explicit_group_memberships.length &&
            !query.data.derived_class_memberships.length && (
              <EmptyState title={t("registry.noMemberships")} />
            )}
          {(
            [
              ["registry.classes", query.data.class_enrollments],
              ["registry.groups", query.data.explicit_group_memberships],
              ["registry.derived", query.data.derived_class_memberships],
            ] as const
          ).map(
            ([label, rows]) =>
              !!rows.length && (
                <DetailSection key={label} title={t(label)}>
                  <ul className="ui-plain-list">
                    {rows.map((row) => (
                      <RecordRow key={[row.target_id, row.id].join(":")} title={row.target_name}>
                        <DetailList
                          layout="columns"
                          items={[
                            {
                              key: "from",
                              label: t("registry.from"),
                              value: <DateText value={row.valid_from} />,
                            },
                            ...(row.valid_to
                              ? [
                                  {
                                    key: "to",
                                    label: t("registry.to"),
                                    value: <DateText value={addDays(row.valid_to, -1)} />,
                                  },
                                ]
                              : []),
                          ]}
                        />
                      </RecordRow>
                    ))}
                  </ul>
                </DetailSection>
              ),
          )}
        </>
      )}
    </>
  );
}

function EnrollmentAction({
  person,
  name,
  selector,
  enrollments,
}: {
  enrollments: SchoolMembership[];
  person: string;
  name: string;
  selector: ReactNode;
}) {
  const { t } = useTranslation("school");
  const scope = useRecordScope();
  const [open, setOpen] = useState(false);
  if (!scope) return <p>{t("registry.yearRequired")}</p>;
  const day = today();
  return (
    <div className="page-actions">
      {selector}
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t("registry.enroll")}
      </Button>
      {open && (
        <EnrollmentDialog
          key={String(scope.defaults.school_year_id)}
          student={{ id: person, name, enrollments }}
          date={
            day >= scope.interval.start && day < scope.interval.end ? day : scope.interval.start
          }
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}
