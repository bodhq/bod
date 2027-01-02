import type { FormVersionRead, ResponseRead } from "@bod/api-client";

import {
  AsyncList,
  Badge,
  Button,
  DateText,
  DetailList,
  DetailSection,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  LoadMore,
  NavigationButton,
  Panel,
  PanelHeader,
  PanelToolbar,
  queryContent,
  RecordAttachments,
  RecordShareButton,
  Skeleton,
  Stack,
  useActionFeedback,
  useAuthUser,
  useConfirm,
  usePermissions,
  useQueryValue,
  useTranslation,
  ValueGroup,
  ValueText,
  ViewSwitcher,
} from "@bod/core";
import { ChartBar, ChevronRight, ClipboardList, Settings, Users } from "lucide-react";
import { useState } from "react";

import { FormDraftEditor } from "../../authoring/components/FormDraftEditor";
import { FormBuilder } from "../../authoring/views/FormBuilder";
import { FormContext, FormContextEditor } from "../../connections/components/FormContext";
import { readAnswers, visibleFields } from "../../responses/answers";
import { FormPreview } from "../../responses/components/AnswerFields";
import { ResponseForm } from "../../responses/views/ResponseForm";
import { AnswerValue } from "../../results/components/AnswerValue";
import { QuestionPreview } from "../../results/components/FieldSummary";
import { FormProgress, ResponseHistory } from "../../results/components/FormProgress";
import { FormResults } from "../../results/views/FormResults";
import { useFormActions, useFormExport, useMyResponse, useResponses } from "../api";
import { FormLifecycle } from "../components/FormLifecycle";

export function FormDetail({ form }: { form: FormVersionRead }) {
  const notify = useActionFeedback();
  const { t } = useTranslation("forms");
  const can = usePermissions();
  const confirm = useConfirm();
  const [managing, setManaging] = useState(false);
  const [editingDraft, setEditingDraft] = useState(false);
  const [linkingContext, setLinkingContext] = useState(false);
  const user = useAuthUser();
  const actions = useFormActions();
  const exporter = useFormExport();
  const [respond, setRespond] = useState(false);
  const [version, setVersion] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [requestedTab, setTab] = useQueryValue(
    "formTab",
    form.can_manage ? (form.status === "draft" ? "settings" : "responses") : "questions",
  );
  const tab =
    form.can_manage && ["responses", "people", "settings"].includes(requestedTab)
      ? requestedTab === "responses" && form.status === "draft"
        ? "settings"
        : requestedTab
      : "questions";
  const personal = requestedTab === "mine" && form.has_responded;
  const showResponses = !personal && (tab === "people" || (!form.can_manage && !form.can_respond));
  const responses = useResponses(form.id, showResponses);
  const own = useMyResponse(form.id, user?.id, !!(personal && form.has_responded));
  const mine = own.data;
  const selectedResponse = responses.data?.find((response) => response.id === selected);
  const respondentName = (response: NonNullable<typeof responses.data>[number]) =>
    response.respondent_name ||
    (response.responded_by === user?.id
      ? (user.display_name ?? user.username)
      : t("unknownPerson"));
  const ended = Date.now() > Date.parse(form.due_at);
  if (personal) {
    return (
      <>
        <Stack>
          <Panel stack>
            <p>
              {t("due")}
              {": "}
              <DateText value={form.due_at} includeTime />
            </p>
            {actions.isError && <ErrorState error={actions.error} />}
            {can("forms.read") && (
              <RecordAttachments
                sourceType="school_forms"
                sourceId={form.form_id}
                sourceLabel={form.title}
              />
            )}
            {own.isPending ? (
              <LoadingState />
            ) : own.isError ? (
              <ErrorState error={own.error} onRetry={own.refetch} />
            ) : mine ? (
              <>
                <p>
                  {t("respondedAt")}
                  {": "}
                  <DateText value={mine.submitted_at} includeTime />
                </p>
                <ResponseAnswers form={form} response={mine} />
                <ResponseHistory versionId={form.id} responseId={mine.id} />
                <div className="page-actions">
                  {form.can_edit_response && mine?.revision && (
                    <Button variant="secondary" onClick={() => setRespond(true)}>
                      {t("editResponse")}
                    </Button>
                  )}
                  {form.can_withdraw_response && mine?.revision && (
                    <Button
                      variant="secondary"
                      tone="danger"
                      disabled={actions.isPending}
                      onClick={() =>
                        confirm({
                          title: t("withdrawResponse"),
                          description: t("withdrawResponseHint"),
                          confirmLabel: t("withdrawResponse"),
                          destructive: true,
                          feedback: "withdrawn",
                          onConfirm: () =>
                            actions.changeResponse(form.id, mine.id, {
                              decision: "withdraw",
                              expected_revision: mine.revision as string,
                            }),
                        })
                      }
                    >
                      {t("withdrawResponse")}
                    </Button>
                  )}
                </div>
              </>
            ) : (
              <EmptyState title={t("unavailable")} />
            )}
            <div className="page-actions">
              <NavigationButton
                size="default"
                onClick={() => setTab(form.can_manage ? "responses" : "preview")}
              >
                {t(form.can_manage ? "library.collection" : "library.formPreview")}
              </NavigationButton>
            </div>
          </Panel>
        </Stack>
        {respond && form.can_edit_response && mine?.revision && (
          <ResponseForm form={form} response={mine} onClose={() => setRespond(false)} />
        )}
      </>
    );
  }
  return (
    <>
      <Stack>
        <Panel stack>
          <PanelHeader
            title={
              <ValueGroup>
                <Badge kind="status">{t(form.status)}</Badge>
                <ValueText>{t("version", { number: form.number })}</ValueText>
                <ValueText kind="date">
                  {t("due")} <DateText value={form.due_at} includeTime />
                </ValueText>
              </ValueGroup>
            }
          />
          <PanelToolbar
            align="end"
            actions={
              <>
                {form.can_manage && form.status === "draft" && (
                  <>
                    <Button variant="secondary" onClick={() => setEditingDraft(true)}>
                      {t("editDraft")}
                    </Button>
                    <Button
                      isLoading={actions.isPending}
                      onClick={() =>
                        actions
                          .publish(form.id, { expected_revision: form.revision })
                          .then(() => {
                            setTab("responses");
                            notify("published");
                          })
                          .catch(() => {})
                      }
                    >
                      {t("publish")}
                    </Button>
                  </>
                )}
                {form.can_manage &&
                  form.status !== "draft" &&
                  (tab === "responses" || tab === "people") && (
                    <Button
                      variant="secondary"
                      isLoading={exporter.isPending}
                      onClick={() => exporter.mutate({ id: form.id, title: form.title })}
                    >
                      {t("library.export")}
                    </Button>
                  )}
              </>
            }
          >
            {form.can_manage && (
              <ViewSwitcher
                label={form.title}
                value={tab}
                onChange={setTab}
                items={[
                  ...(form.status === "draft"
                    ? []
                    : [{ id: "responses", title: t("library.results"), icon: ChartBar }]),
                  {
                    id: "people",
                    title: t("recipient"),
                    icon: Users,
                  },
                  { id: "questions", title: t("library.previewTitle"), icon: ClipboardList },
                  { id: "settings", title: t("library.settingsTitle"), icon: Settings },
                ]}
              />
            )}
          </PanelToolbar>
          {actions.isError && <ErrorState error={actions.error} />}
          {can("forms.read") && tab !== "responses" && tab !== "people" && (
            <RecordAttachments
              sourceType="school_forms"
              sourceId={form.form_id}
              editable={!!form.can_manage && tab === "settings"}
              sourceLabel={form.title}
            />
          )}
          {exporter.isError && <ErrorState error={exporter.error} />}
          {(!form.can_manage || tab === "settings") && (
            <div className="page-actions">
              {(form.can_respond || form.has_responded) && (
                <Button onClick={() => setTab("mine")}>
                  {t(form.can_respond ? "library.fill" : "library.myResponse")}
                </Button>
              )}
              <RecordShareButton
                sourceType="form_versions"
                sourceId={form.id}
                title={form.title}
                status={form.status}
                isOwner={form.author_id === user?.id}
              />

              {form.can_manage && (form.status === "published" || form.status === "closed") && (
                <Button variant="secondary" onClick={() => setManaging(true)}>
                  {t("manageForm")}
                </Button>
              )}

              {form.can_manage && (
                <Button variant="secondary" onClick={() => setVersion(true)}>
                  {t("library.newVersion")}
                </Button>
              )}
            </div>
          )}
          {form.has_responded && <p role="status">{t("responded")}</p>}
          {ended && <p>{t("pastDue")}</p>}
          {form.can_manage && (tab === "responses" || tab === "people") && (
            <FormProgress
              key={tab}
              id={form.id}
              people={tab === "people"}
              draft={form.status === "draft"}
            />
          )}
          {form.can_manage && tab === "responses" && form.status !== "draft" && (
            <FormResults form={form} />
          )}

          {tab === "questions" && form.can_manage && <FormPreview fields={form.fields} />}
          {((tab === "questions" && !form.can_manage) ||
            (tab === "settings" && form.status === "draft")) && (
            <DetailSection title={t("questions")}>
              <QuestionPreview fields={form.fields} />
            </DetailSection>
          )}
          {showResponses && form.status !== "draft" && (
            <DetailSection title={t("responses")}>
              <AsyncList
                state={queryContent(responses)}
                onRetry={() => responses.refetch()}
                label={t("responses")}
                empty={<EmptyState title={t("library.noResponses")} />}
                getKey={(r) => r.id}
                className="form-respondents"
              >
                {(item) =>
                  item.status === "loading" ? (
                    <li>
                      <Skeleton variant="control" />
                    </li>
                  ) : (
                    <li>
                      <NavigationButton
                        size="default"
                        aria-label={t("library.openAnswer", { name: respondentName(item.data) })}
                        onClick={() => setSelected(item.data.id)}
                      >
                        <span className="form-person">
                          <strong>{respondentName(item.data)}</strong>
                          {item.data.status === "withdrawn" && (
                            <Badge kind="status">{t("withdrawn")}</Badge>
                          )}
                          <DateText value={item.data.submitted_at} includeTime />
                        </span>
                        <ChevronRight aria-hidden="true" />
                      </NavigationButton>
                    </li>
                  )
                }
              </AsyncList>
              <LoadMore {...responses.continuation} />
            </DetailSection>
          )}
          {selectedResponse && (
            <Dialog
              open
              title={t("responseDetail")}
              description={form.title}
              onClose={() => setSelected(null)}
              showCancel
            >
              <Stack>
                <DetailList
                  items={[
                    {
                      key: "respondent",
                      kind: "person" as const,
                      label: t("respondent"),
                      value: respondentName(selectedResponse),
                    },
                    {
                      key: "submitted",
                      kind: "time" as const,
                      label: t("respondedAt"),
                      value: <DateText value={selectedResponse.submitted_at} includeTime />,
                    },
                  ]}
                />
                <ResponseHistory versionId={form.id} responseId={selectedResponse.id} />
                <ResponseAnswers form={form} response={selectedResponse} />
              </Stack>
            </Dialog>
          )}
        </Panel>
        {(!form.can_manage || tab === "settings") && (
          <FormContext key={form.id} form={form} onEdit={() => setLinkingContext(true)} />
        )}
      </Stack>
      {editingDraft && <FormDraftEditor form={form} onClose={() => setEditingDraft(false)} />}
      {linkingContext && <FormContextEditor form={form} onClose={() => setLinkingContext(false)} />}
      {managing && <FormLifecycle form={form} onClose={() => setManaging(false)} />}
      {version && <FormBuilder previous={form} onClose={() => setVersion(false)} />}
    </>
  );
}

function ResponseAnswers({ form, response }: { form: FormVersionRead; response: ResponseRead }) {
  const { t } = useTranslation("forms");
  return (
    <DetailSection title={t("questions")}>
      <DetailList
        items={visibleFields(form.fields, readAnswers(response.answers)).map((field) => ({
          key: field.id,
          fullWidth: true,
          label: field.label,
          value: <AnswerValue field={field} value={response.answers[field.id]} />,
        }))}
      />
    </DetailSection>
  );
}
