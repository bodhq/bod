import {
  Button,
  DataTable,
  DetailList,
  DetailSection,
  Dialog,
  DisclosureSummary,
  ErrorState,
  FormActions,
  IssuedCredentials,
  rowLabel,
  StepProgress,
  Textarea,
  usePermissions,
  useRecordScope,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { Download } from "lucide-react";
import { useState } from "react";

import { importColumnKeys, importExample } from "./student-import";
import { useStudentImport } from "./useStudentImport";

export function StudentImport() {
  const { t } = useTranslation("school");
  const can = usePermissions();
  const scope = useRecordScope();
  const [open, setOpen] = useState(false);
  if (!can("school.manage") || !can("users.manage") || !scope) return null;
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t("import.open")}
      </Button>
      {open && <StudentImportDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function StudentImportDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("school");
  const model = useStudentImport(onClose);
  const { plan } = model;
  function downloadTemplate() {
    const url = URL.createObjectURL(
      new Blob(
        ["\uFEFF", importColumnKeys.map((key) => t(key)).join("\t"), "\r\n", importExample],
        { type: "text/tab-separated-values;charset=utf-8" },
      ),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "student-import.tsv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  function accountCell(username: string, newLink = false) {
    const account = plan?.accounts.get(username);
    if (!account) return <ValueText>{t("import.noParent")}</ValueText>;
    const name = account.existing
      ? rowLabel(account.existing)
      : [account.first_name, account.last_name].filter(Boolean).join(" ") || username;
    const email = account.existing ? account.existing.email : account.email;
    const phone = account.existing ? account.existing.phone : account.phone;
    return (
      <div>
        <p className="font-semibold">{name}</p>
        <p className="text-sm text-(--color-muted-foreground)">{username}</p>
        {email && <p className="text-sm text-(--color-muted-foreground) break-all">{email}</p>}
        {phone && <p className="text-sm text-(--color-muted-foreground)">{phone}</p>}
        <ValueGroup>
          <ValueText tone={account.existing ? "neutral" : "info"}>
            {t(account.existing ? "import.existingAccount" : "import.createAccount")}
          </ValueText>
          {newLink && <ValueText tone="info">{t("import.createLink")}</ValueText>}
        </ValueGroup>
      </div>
    );
  }
  return (
    <Dialog
      open
      title={t(model.finished ? "import.doneTitle" : plan ? "import.reviewTitle" : "import.open")}
      onClose={model.close}
      busy={model.pending}
      size="wide"
    >
      <div className="ui-stack">
        <StepProgress
          label={t("import.open")}
          steps={[t("import.step.data"), t("import.step.review"), t("import.step.result")]}
          current={model.finished ? 2 : plan ? 1 : 0}
          completed={[!!plan, model.finished, false]}
        />
        <ValueGroup>
          <ValueText>{model.year.label}</ValueText>
          {plan && <ValueText>{t("import.rowCount", { count: plan.lines.length })}</ValueText>}
          {plan &&
            !model.finished &&
            (["accounts", "classes", "enrollments", "links"] as const).map((key) => (
              <ValueText key={key}>
                {t(`import.summary.${key}`, { count: plan.counts[key] })}
              </ValueText>
            ))}
        </ValueGroup>
        <IssuedCredentials
          accounts={model.issued}
          onDismiss={model.dismissCredentials}
          onDownload={model.markExported}
        />
        {!!model.recoveries.length && (
          <ErrorState
            title={t("import.credentialsMissingTitle")}
            message={t("import.credentialsMissing", { usernames: model.recoveries.join(", ") })}
          />
        )}
        {model.finished ? (
          <>
            <p role="status">
              {t(model.progress.total ? "import.doneDescription" : "import.noChanges")}
            </p>
            <DetailList
              items={(Object.keys(model.saved) as (keyof typeof model.saved)[]).map((key) => ({
                key,
                label: t(`import.saved.${key}`),
                value: <ValueText>{model.saved[key]}</ValueText>,
              }))}
            />
            <p className="text-sm text-(--color-muted-foreground)">{t("import.afterImport")}</p>
          </>
        ) : !plan ? (
          <>
            <p>{t("import.description")}</p>
            <div>
              <Button variant="secondary" onClick={downloadTemplate}>
                <Download size={16} aria-hidden="true" />
                {t("import.template")}
              </Button>
            </div>
            <Textarea
              label={t("import.data")}
              description={t("import.dataHint")}
              value={model.text}
              disabled={model.pending}
              onChange={(event) => model.setText(event.target.value)}
              rows={7}
              maxLength={100000}
              placeholder={importExample}
            />
            <details>
              <DisclosureSummary>{t("import.instructions")}</DisclosureSummary>
              <div className="ui-stack">
                <p className="text-sm text-(--color-muted-foreground)">{t("import.columns")}</p>
                <p className="text-sm text-(--color-muted-foreground)">{t("import.parentHint")}</p>
              </div>
            </details>
          </>
        ) : (
          <>
            <p className="text-sm text-(--color-muted-foreground)">{t("import.existingHint")}</p>
            {!!plan.issues.length && (
              <DetailSection title={t("import.fixIssues")}>
                <ul className="ui-stack">
                  {plan.issues.map((issue) => (
                    <li key={`${issue.line}:${issue.code}:${issue.value}`}>
                      <ValueGroup>
                        {issue.line > 0 && (
                          <ValueText>{t("import.line", { line: issue.line })}</ValueText>
                        )}
                      </ValueGroup>
                      <p role="alert" className="text-sm text-(--color-destructive)">
                        {t(`import.issue.${issue.code}`, { value: issue.value })}
                      </p>
                    </li>
                  ))}
                </ul>
              </DetailSection>
            )}
            <DataTable
              label={t("import.reviewTitle")}
              rows={plan.lines}
              getKey={(line) => String(line.line)}
              columns={[
                {
                  key: "student",
                  label: t("import.student"),
                  render: (line) => accountCell(line.student),
                },
                {
                  key: "class",
                  label: t("import.class"),
                  render: (line) => (
                    <ValueGroup>
                      <ValueText>{plan.classrooms.get(line.classroom)?.name}</ValueText>
                      {line.newEnrollment && (
                        <ValueText tone="info">{t("import.createEnrollment")}</ValueText>
                      )}
                      {!plan.classrooms.get(line.classroom)?.existing && (
                        <ValueText tone="info">{t("import.createClass")}</ValueText>
                      )}
                    </ValueGroup>
                  ),
                },
                {
                  key: "parent",
                  label: t("import.parent"),
                  render: (line) => accountCell(line.parent, line.newLink),
                },
              ]}
            />{" "}
            {!!plan.newClasses.length && (
              <p className="text-sm text-(--color-muted-foreground)">{t("import.newClassHint")}</p>
            )}
          </>
        )}
        {model.preview.isError && <ErrorState error={model.preview.error} />}
        {model.execute.isError && (
          <>
            <ErrorState error={model.execute.error} />
            <p className="text-sm text-(--color-muted-foreground)">{t("import.partialHint")}</p>
          </>
        )}
        {model.finished ? (
          <FormActions onSubmit={model.close} submitLabel={t("import.finish")} />
        ) : (
          <FormActions
            onCancel={model.close}
            dirty={model.dirty}
            onBack={plan ? model.edit : undefined}
            backLabel={t("import.edit")}
            pending={model.pending}
            status={
              model.pending && (
                <p role="status">
                  {model.execute.isPending && model.started
                    ? t("import.progress", model.progress)
                    : t("import.loading")}
                </p>
              )
            }
            onSubmit={() => (plan && !model.needsReview ? model.save() : model.review())}
            disabled={!model.text.trim() || (!!plan && !model.needsReview && !!plan.issues.length)}
            submitLabel={t(
              !plan
                ? "import.preview"
                : model.needsReview
                  ? "import.refreshReview"
                  : plan.total
                    ? "import.confirm"
                    : "import.finish",
            )}
          />
        )}
      </div>
    </Dialog>
  );
}
