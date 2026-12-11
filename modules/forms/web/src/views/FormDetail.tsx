import type { FormVersionRead } from "@bod/api-client";

import {
  AsyncList,
  AttachmentButton,
  Button,
  DateText,
  DetailList,
  DetailSection,
  Dialog,
  EmptyState,
  ErrorState,
  Pagination,
  Panel,
  PanelHeader,
  queryContent,
  RecordRow,
  useAuthUser,
  useConfirm,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { useFormActions, useFormExport, useResponses } from "../api";
import { FormBuilder } from "./FormBuilder";
import { FormDraftEditor } from "./FormDraftEditor";
import { FormLifecycle } from "./FormLifecycle";
import { FormProgress, ResponseHistory } from "./FormProgress";
import { ResponseForm } from "./ResponseForm";
export function FormDetail({ form, onClose }: { form: FormVersionRead; onClose: () => void }) {
  const { t } = useTranslation("forms");
  const can = usePermissions();
  const confirm = useConfirm();
  const [managing, setManaging] = useState(false);
  const [editingDraft, setEditingDraft] = useState(false);
  const user = useAuthUser();
  const responses = useResponses(form.id);
  const actions = useFormActions();
  const exporter = useFormExport();
  const [respond, setRespond] = useState(!!form.can_respond && !form.can_manage);
  const [version, setVersion] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const selectedResponse = responses.data?.find((response) => response.id === selected);
  const respondentName = (response: NonNullable<typeof responses.data>[number]) =>
    response.respondent_name ||
    (response.responded_by === user?.id
      ? (user.display_name ?? user.username)
      : t("unknownPerson"));
  const ended = Date.now() > Date.parse(form.due_at);
  const mine = responses.data?.find(
    (row) => row.responded_by === user?.id && row.status === "submitted",
  );
  if (editingDraft) return <FormDraftEditor form={form} onClose={() => setEditingDraft(false)} />;
  if (managing) return <FormLifecycle form={form} onClose={() => setManaging(false)} />;
  if (version) return <FormBuilder previous={form} onClose={() => setVersion(false)} />;
  return (
    <div className="ui-stack">
      <Panel>
        <PanelHeader
          title={form.title}
          actions={
            <Button variant="secondary" onClick={onClose}>
              {t("back")}
            </Button>
          }
        />
        <DetailList
          items={[
            { key: "version", label: t("versionLabel"), value: form.number },
            { key: "status", label: t("status"), value: t(form.status) },
            { key: "due", label: t("due"), value: <DateText value={form.due_at} includeTime /> },
          ]}
        />
        {actions.isError && <ErrorState error={actions.error} />}
        {exporter.isError && <ErrorState error={exporter.error} />}
        <div className="page-actions">
          {form.can_manage && form.status === "draft" && (
            <Button variant="secondary" onClick={() => setEditingDraft(true)}>
              {t("editDraft")}
            </Button>
          )}
          {form.can_manage && (form.status === "published" || form.status === "closed") && (
            <Button variant="secondary" onClick={() => setManaging(true)}>
              {t("manageForm")}
            </Button>
          )}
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

          {form.can_manage && form.status === "draft" && (
            <Button
              isLoading={actions.isPending}
              onClick={() =>
                actions.publish(form.id, { expected_revision: form.revision }).catch(() => {})
              }
            >
              {t("publish")}
            </Button>
          )}
          {!respond && form.can_respond && responses.isSuccess && (
            <Button onClick={() => setRespond(true)}>{t("respond")}</Button>
          )}
          {form.can_manage && (
            <>
              <Button variant="secondary" onClick={() => setVersion(true)}>
                {t("newVersion")}
              </Button>
              <Button
                variant="secondary"
                isLoading={exporter.isPending}
                onClick={() => exporter.mutate({ id: form.id, title: form.title })}
              >
                {t("export")}
              </Button>
            </>
          )}
          {can("forms.read") && (
            <AttachmentButton
              sourceType="school_forms"
              sourceId={form.form_id}
              editable={!!form.can_manage}
            />
          )}
        </div>
        {form.has_responded && <p role="status">{t("responded")}</p>}
        {ended && <p>{t("pastDue")}</p>}
        {form.can_manage && <FormProgress id={form.id} />}
        {(!respond || (!form.can_respond && !form.can_edit_response)) && (
          <>
            <DetailSection title={t("questions")}>
              <ul className="ui-plain-list">
                {form.fields.map((field) => (
                  <RecordRow key={field.id} title={field.label}>
                    <p>
                      {t(field.type)}
                      {field.required ? `, ${t("required")}` : ""}
                    </p>
                    {field.options?.length ? <p>{field.options.join(", ")}</p> : null}
                  </RecordRow>
                ))}
              </ul>
            </DetailSection>
            <DetailSection title={t("responses")}>
              <AsyncList
                state={queryContent(responses)}
                onRetry={() => responses.refetch()}
                label={t("responses")}
                empty={<EmptyState title={t("empty")} />}
                getKey={(r) => r.id}
                className="ui-plain-list"
              >
                {(item) =>
                  item.status === "loading" ? (
                    <RecordRow pending />
                  ) : (
                    <RecordRow
                      title={respondentName(item.data)}
                      actions={
                        <Button variant="secondary" onClick={() => setSelected(item.data.id)}>
                          {t("open")}
                        </Button>
                      }
                    >
                      <DateText value={item.data.submitted_at} includeTime />
                    </RecordRow>
                  )
                }
              </AsyncList>
              <Pagination
                offset={responses.offset}
                count={responses.data?.length ?? 0}
                pending={responses.isFetching}
                onChange={responses.setOffset}
              />
            </DetailSection>
            {selectedResponse && (
              <Dialog
                open
                title={t("responseDetail")}
                description={form.title}
                onClose={() => setSelected(null)}
                showCancel
              >
                <DetailList
                  items={[
                    {
                      key: "respondent",
                      label: t("respondent"),
                      value: respondentName(selectedResponse),
                    },
                    {
                      key: "submitted",
                      label: t("respondedAt"),
                      value: <DateText value={selectedResponse.submitted_at} includeTime />,
                    },
                  ]}
                />
                <ResponseHistory versionId={form.id} responseId={selectedResponse.id} />
                <DetailSection title={t("questions")}>
                  <DetailList
                    items={form.fields.map((field) => {
                      const value = selectedResponse.answers[field.id];
                      return {
                        key: field.id,
                        label: field.label,
                        value:
                          typeof value === "boolean"
                            ? t(value ? "yes" : "no")
                            : Array.isArray(value)
                              ? value.join(", ") || t("notAnswered")
                              : String(value ?? "") || t("notAnswered"),
                      };
                    })}
                  />
                </DetailSection>
              </Dialog>
            )}
          </>
        )}
      </Panel>
      {respond &&
        (form.can_respond || (form.can_edit_response && !!mine?.revision)) &&
        responses.isSuccess && (
          <ResponseForm form={form} response={mine} onClose={() => setRespond(false)} />
        )}
    </div>
  );
}
