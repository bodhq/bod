import type { ProfileDescription } from "@bod/api-client/types.gen";

import {
  addDays,
  Badge,
  Button,
  Checkbox,
  DataTable,
  DateText,
  DetailList,
  DetailSection,
  DisclosureSummary,
  dateLabel,
  ErrorState,
  FormActions,
  LoadingState,
  LoadMore,
  NavigationLink,
  Stack,
  StepProgress,
  TaskPage,
  Textarea,
  useTranslation,
} from "@bod/core";
import { type ReactNode, useState } from "react";

import { LinkedValidation } from "../../classes/components/LinkedValidation";
import { schoolLimits as limits } from "../../limits";
import { SchoolYearScope } from "../../years/components/SchoolYearScope";
import { ImportChanges } from "../components/ImportChanges";
import { ImportData } from "../components/ImportData";
import { ImportIssues } from "../components/ImportIssues";
import { RecentImports } from "../components/RecentImports";
import { useCanImportStudents } from "../hooks/useCanImportStudents";
import { useStudentImport } from "../hooks/useStudentImport";
import { isImportField } from "../model";

// pro import zaku do vybraneho roku, pred zapisem ukaz dopady.
export function StudentImport({ registry = false }: { registry?: boolean }) {
  const { t } = useTranslation("school");
  const allowed = useCanImportStudents(registry);
  const [open, setOpen] = useState(false);
  if (!allowed) return null;
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t(registry ? "import.registry" : "import.open")}
      </Button>
      {open &&
        (registry ? (
          <SchoolYearScope compact inline>
            {(selector) => (
              <StudentImportPage registry selector={selector} onClose={() => setOpen(false)} />
            )}
          </SchoolYearScope>
        ) : (
          <StudentImportPage registry={false} onClose={() => setOpen(false)} />
        ))}
    </>
  );
}

// pro otevreni importu z aktualniho kontextu, zachovej rozsah roku.
export function StudentImportPage({
  onClose,
  registry,
  selector,
  profile,
}: {
  onClose: () => void;
  registry: boolean;
  selector?: ReactNode;
  profile?: ProfileDescription;
}) {
  const { t } = useTranslation("school");
  const m = useStudentImport(onClose, registry, profile);
  const title = t(profile ? "profiles.person" : registry ? "import.registry" : "import.open");
  const plan = m.current;
  const year = m.plan?.year;
  const blocked =
    m.yearChanged ||
    m.expired ||
    m.revoked ||
    !plan?.can_confirm ||
    !!m.state.error ||
    m.state.isFetching;
  return (
    <TaskPage
      open
      title={m.completed ? t("import.doneTitle") : m.plan ? t("import.reviewTitle") : title}
      onClose={m.close}
      busy={m.pending}
      contentKey={m.completed ? "result" : (m.plan?.id ?? "data")}
    >
      <Stack>
        <StepProgress
          compactOnNarrow
          label={title}
          steps={[t("import.step.data"), t("import.step.review"), t("import.step.result")]}
          current={m.completed ? 2 : m.plan ? 1 : 0}
          completed={[!!m.plan, m.completed, false]}
        />
        {!m.plan && profile ? (
          <Textarea
            label={t("import.data")}
            rows={6}
            value={m.text}
            maxLength={limits.profileContent}
            description={t("profiles.columns", {
              columns: Object.values(profile.profile.columns).join(";"),
            })}
            error={m.text && m.invalidHeaders ? t("profiles.headers") : undefined}
            disabled={m.pending}
            onChange={(event) => {
              m.setText(event.target.value);
              m.preview.reset();
            }}
          />
        ) : !m.plan ? (
          <>
            <ImportData model={m} selector={selector} />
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
                        render: (row) => (
                          <Badge kind="status" variant="plain">
                            {t(row.created ? "import.created" : "import.retained")}
                          </Badge>
                        ),
                      },
                      ...(m.kind === "student" || m.kind === "person"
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
                      ...(m.kind === "parent_link" || m.kind === "person" || registry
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
                  <LoadMore {...m.results.continuation} />
                </>
              )}
            </DetailSection>
            {!registry && m.kind !== "parent_link" && m.kind !== "person" && (
              <Stack>
                <p>{t("import.credentialsHint")}</p>
                <div>
                  <NavigationLink href="/app/settings/access?section=accounts">
                    {t("import.manageAccess")}
                  </NavigationLink>
                </div>
              </Stack>
            )}
          </>
        ) : (
          plan && (
            <>
              <DetailList
                items={[
                  ...(registry && !profile
                    ? [
                        {
                          key: "kind",
                          label: t("import.type"),
                          value: t(
                            m.kind === "person" ? "import.type.student" : `import.type.${m.kind}`,
                          ),
                        },
                      ]
                    : []),
                  { key: "source", label: t("import.source"), value: m.source.trim() },
                  ...(m.fileName
                    ? [{ key: "file", label: t("import.fileName"), value: m.fileName }]
                    : []),
                  ...(year ? [{ key: "year", label: t("scope.year"), value: year.label }] : []),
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
                    label: t(profile || registry ? "profiles.people" : "import.newAccounts"),
                    value: String(
                      m.kind === "person" || registry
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
              {!!plan.issues.length && <ImportIssues key={plan.id} issues={plan.issues} />}
              {m.yearChanged && <ErrorState message={t("import.yearChanged")} />}
              {!!plan.validation_issues?.length && (
                <LinkedValidation issues={plan.validation_issues} />
              )}
              {m.revoked ? (
                <p role="status">{t("import.revokedHint")}</p>
              ) : (
                m.expired && <ErrorState message={t("import.expired")} />
              )}
              {!!m.state.error && (
                <ErrorState error={m.state.error} onRetry={() => m.state.refetch()} />
              )}
              {!m.revoked && m.attempted && m.execute.isError && (
                <p role="status">{t("import.retryHint")}</p>
              )}
              <ImportChanges key={plan.id} plan={plan} />
              <DetailSection title={t("import.mapping")}>
                <DetailList
                  items={Object.entries(m.mapping).map(([field, column]) => ({
                    key: field,
                    label:
                      field === "role"
                        ? t("profiles.role")
                        : isImportField(field)
                          ? t(`import.field.${field}`)
                          : field,
                    value: column,
                  }))}
                />
                {m.plan.classCounts && (
                  <>
                    <p>
                      {t("import.classPeriod", {
                        start: year ? dateLabel(year.start) : "",
                        end: year ? dateLabel(addDays(year.end, -1)) : "",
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
                {m.plan.className && (
                  <p>
                    {t("import.assignedClass", {
                      name: m.plan.className,
                      start: year ? dateLabel(year.start) : "",
                      end: year ? dateLabel(addDays(year.end, -1)) : "",
                    })}
                  </p>
                )}
              </DetailSection>
              <details>
                <DisclosureSummary>{t("import.data")}</DisclosureSummary>
                <Textarea label={t("import.data")} readOnly value={m.text} rows={4} />
              </details>
              <p>{t("import.atomicHint")}</p>
              {!!m.plan.ignored_source_columns?.length && (
                <p role="status">
                  {t("import.ignored", { columns: m.plan.ignored_source_columns.join(", ") })}
                </p>
              )}
              {m.revoke && !m.expired && (
                <div>
                  <Button type="button" variant="secondary" disabled={m.pending} onClick={m.revoke}>
                    {t("import.revoke")}
                  </Button>
                </div>
              )}
              {!m.revoked && (
                <Checkbox
                  label={t("import.acknowledge")}
                  checked={m.acknowledged}
                  onChange={(event) => m.setAcknowledged(event.target.checked)}
                  disabled={blocked || m.pending}
                />
              )}
            </>
          )
        )}
        {m.preview.error && <ErrorState error={m.preview.error} />}
        {!m.completed && !m.revoked && m.execute.error && <ErrorState error={m.execute.error} />}
        {m.revoked ? (
          <FormActions
            onCancel={m.close}
            dirty={m.dirty}
            onSubmit={m.edit}
            submitLabel={t("import.edit")}
          />
        ) : m.completed ? (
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
            disabled={m.plan ? blocked || !m.acknowledged : m.previewBlocked}
            submitLabel={t(m.plan ? "import.confirm" : "import.preview")}
          />
        )}
      </Stack>
    </TaskPage>
  );
}
