import {
  Button,
  ButtonLink,
  Checkbox,
  DataTable,
  DateText,
  DetailList,
  DetailSection,
  Dialog,
  ErrorState,
  FormActions,
  LoadingState,
  Pagination,
  StepProgress,
  Textarea,
  usePermissions,
  useRecordScope,
  useTranslation,
} from "@bod/core";
import { type ReactNode, useState } from "react";

import { LinkedValidation } from "../../classes/components/LinkedValidation";
import { SchoolYearScope } from "../../years/components/SchoolYearScope";
import { ImportChanges } from "../components/ImportChanges";
import { ImportData } from "../components/ImportData";
import { RecentImports } from "../components/RecentImports";
import { useStudentImport } from "../hooks/useStudentImport";
import { isImportField } from "../model";

export function StudentImport({ registry = false }: { registry?: boolean }) {
  const { t } = useTranslation("school");
  const can = usePermissions();
  const scope = useRecordScope();
  const [open, setOpen] = useState(false);
  if (
    !can("school.manage") ||
    !can(registry ? "people.manage" : "users.manage") ||
    (!registry && !scope)
  )
    return null;
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t(registry ? "import.registry" : "import.open")}
      </Button>
      {open &&
        (registry ? (
          <SchoolYearScope compact inline>
            {(selector) => (
              <StudentImportDialog registry selector={selector} onClose={() => setOpen(false)} />
            )}
          </SchoolYearScope>
        ) : (
          <StudentImportDialog registry={false} onClose={() => setOpen(false)} />
        ))}
    </>
  );
}

function StudentImportDialog({
  onClose,
  registry,
  selector,
}: {
  onClose: () => void;
  registry: boolean;
  selector?: ReactNode;
}) {
  const { t } = useTranslation("school");
  const m = useStudentImport(onClose, registry);
  const title = t(registry ? "import.registry" : "import.open");
  const plan = m.current;
  const [issueOffset, setIssueOffset] = useState(0);
  const blocked = m.expired || !plan?.can_confirm || !!m.state.error || m.state.isFetching;
  return (
    <Dialog
      open
      title={m.completed ? t("import.doneTitle") : m.plan ? t("import.reviewTitle") : title}
      onClose={m.close}
      busy={m.pending}
      size="wide"
      contentKey={m.completed ? "result" : (m.plan?.id ?? "data")}
    >
      <div className="ui-stack">
        <StepProgress
          compactOnNarrow
          label={title}
          steps={[t("import.step.data"), t("import.step.review"), t("import.step.result")]}
          current={m.completed ? 2 : m.plan ? 1 : 0}
          completed={[!!m.plan, m.completed, false]}
        />
        {!m.plan ? (
          <>
            {selector}
            <ImportData model={m} />
            <RecentImports />
          </>
        ) : m.completed ? (
          <>
            <p role="status">{t("import.doneDescription")}</p>
            <DetailSection title={t("import.results")}>
              {m.results.isPending ? (
                <LoadingState>{t("import.loading")}</LoadingState>
              ) : m.results.error ? (
                <ErrorState error={m.results.error} onRetry={() => m.results.refetch()} />
              ) : (
                <>
                  <DataTable
                    label={t("import.results")}
                    rows={m.results.data?.entries ?? []}
                    getKey={(row) => row.key}
                    columns={[
                      {
                        key: "reference",
                        label: t(
                          m.kind === "parent_link" ? "import.row" : "import.field.external_id",
                        ),
                        render: (row) => row.reference,
                      },
                      {
                        key: "status",
                        label: t("import.resultStatus"),
                        render: (row) => t(row.created ? "import.created" : "import.retained"),
                      },
                      ...(m.kind === "student" || registry
                        ? [
                            {
                              key: "enrollment",
                              label: t("import.enrollment"),
                              render: (row: { enrollment: boolean }) =>
                                t(
                                  row.enrollment
                                    ? "import.enrollmentIncluded"
                                    : "import.enrollmentUnchanged",
                                ),
                            },
                          ]
                        : []),
                      ...(m.kind === "parent_link" || registry
                        ? []
                        : [
                            {
                              key: "credentials",
                              label: t("import.credentials"),
                              render: (row: { credentials: boolean }) =>
                                t(
                                  row.credentials
                                    ? "import.issueCredentials"
                                    : "import.credentialsRetained",
                                ),
                            },
                          ]),
                    ]}
                  />
                  <Pagination
                    offset={m.offset}
                    pageSize={m.pageSize}
                    count={m.results.data?.entries.length ?? 0}
                    total={m.results.data?.total_rows ?? 0}
                    pending={m.results.isFetching}
                    onChange={m.setOffset}
                  />
                </>
              )}
            </DetailSection>
            {m.kind !== "parent_link" && !registry && (
              <div className="ui-stack">
                <p>{t("import.credentialsHint")}</p>
                <div>
                  <ButtonLink variant="secondary" href="/app/settings/access?section=accounts">
                    {t("import.manageAccess")}
                  </ButtonLink>
                </div>
              </div>
            )}
          </>
        ) : (
          plan && (
            <>
              <DetailList
                items={[
                  { key: "source", label: t("import.source"), value: m.source },
                  {
                    key: "rows",
                    label: t("import.rows"),
                    value: String(
                      plan.total_rows +
                        (plan.total_parent_rows ?? 0) +
                        (plan.total_parent_links ?? 0),
                    ),
                  },
                  {
                    key: "accounts",
                    label: t(registry ? "import.newStudents" : "import.newAccounts"),
                    value: String(
                      registry
                        ? (plan.create_person_count ?? 0)
                        : plan.create_account_count + (plan.create_parent_account_count ?? 0),
                    ),
                  },
                  {
                    key: "expires",
                    label: t("import.expires"),
                    value: <DateText value={plan.expires_at} includeTime />,
                  },
                ]}
              />
              <DetailSection title={t("import.mapping")}>
                <DetailList
                  items={Object.entries(m.mapping).map(([field, column]) => ({
                    key: field,
                    label: isImportField(field) ? t(`import.field.${field}`) : field,
                    value: column,
                  }))}
                />
                {m.plan.classCounts && (
                  <>
                    <p>
                      {t("import.classPeriod", {
                        start: m.year?.interval.start ?? "",
                        end: m.year?.interval.end ?? "",
                      })}
                    </p>
                    <DetailList
                      items={Array.from(m.plan.classCounts, ([name, count]) => ({
                        key: name,
                        label: name,
                        value: String(count),
                      }))}
                    />
                  </>
                )}
                {m.classId && !m.mapping.class_id && !m.mapping.class_name && (
                  <p>
                    {t("import.assignedClass", {
                      name: String(
                        m.availableClasses.find((row) => row.id === m.classId)?.name ?? m.classId,
                      ),
                      start: m.year?.interval.start ?? "",
                      end: m.year?.interval.end ?? "",
                    })}
                  </p>
                )}
              </DetailSection>
              <Textarea label={t("import.data")} readOnly value={m.text} rows={4} />
              <ImportChanges plan={plan} />
              <p>{t("import.atomicHint")}</p>
              {!!m.plan.ignored_source_columns?.length && (
                <p role="status">
                  {t("import.ignored", { columns: m.plan.ignored_source_columns.join(", ") })}
                </p>
              )}
              {!!plan.issues.length && (
                <DetailSection title={t("import.fixIssues")}>
                  <DataTable
                    label={t("import.fixIssues")}
                    rows={plan.issues.slice(issueOffset, issueOffset + m.pageSize)}
                    getKey={(issue) => `${issue.section}:${issue.row}:${issue.field}:${issue.code}`}
                    columns={[
                      {
                        key: "row",
                        label: t("import.row"),
                        render: (issue) => String(issue.row + 1),
                      },
                      {
                        key: "field",
                        label: t("import.field"),
                        render: (issue) =>
                          issue.field && isImportField(issue.field)
                            ? t(`import.field.${issue.field}`)
                            : (issue.field ?? t("import.wholeRow")),
                      },
                      {
                        key: "problem",
                        label: t("import.problem"),
                        render: (issue) =>
                          t(
                            issue.code === "invalid_field"
                              ? "import.invalidField"
                              : issue.code === "AUTH_FORBIDDEN"
                                ? "import.permissionIssue"
                                : "import.invalidRow",
                          ),
                      },
                    ]}
                  />
                  <Pagination
                    offset={issueOffset}
                    pageSize={m.pageSize}
                    count={plan.issues.slice(issueOffset, issueOffset + m.pageSize).length}
                    total={plan.issues.length}
                    onChange={setIssueOffset}
                  />
                </DetailSection>
              )}
              {!!plan.validation_issues?.length && (
                <LinkedValidation issues={plan.validation_issues} />
              )}
              {m.expired && <ErrorState message={t("import.expired")} />}
              {!!m.state.error && (
                <ErrorState error={m.state.error} onRetry={() => m.state.refetch()} />
              )}
              {m.attempted && m.execute.isError && <p role="status">{t("import.retryHint")}</p>}
              <Checkbox
                label={t("import.acknowledge")}
                checked={m.acknowledged}
                onChange={(event) => m.setAcknowledged(event.target.checked)}
                disabled={blocked || m.pending}
              />
            </>
          )
        )}
        {m.preview.error && <ErrorState error={m.preview.error} />}
        {!m.completed && m.execute.error && <ErrorState error={m.execute.error} />}
        {m.completed ? (
          <FormActions onSubmit={m.close} submitLabel={t("import.finish")} />
        ) : (
          <FormActions
            onCancel={m.close}
            dirty={m.dirty}
            onBack={m.plan && !m.attempted ? m.edit : undefined}
            backLabel={t("import.edit")}
            pending={m.pending}
            status={m.pending ? <p role="status">{t("import.loading")}</p> : undefined}
            onSubmit={m.submit}
            disabled={
              m.plan
                ? blocked || !m.acknowledged
                : !m.text.trim() ||
                  m.namesBlocked ||
                  !m.source.trim() ||
                  !m.headers.length ||
                  !Object.keys(m.mapping).length
            }
            submitLabel={t(m.plan ? "import.confirm" : "import.preview")}
          />
        )}
      </div>
    </Dialog>
  );
}
