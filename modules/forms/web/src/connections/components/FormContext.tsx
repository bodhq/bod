import type { FormVersionRead } from "@bod/api-client";

import {
  Button,
  DateText,
  DetailList,
  ErrorState,
  LoadingState,
  NavigationLink,
  Panel,
  PanelHeader,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { TeachingContextForm, useTeachingContextChoices } from "@bod/school";
import { useQuery } from "@tanstack/react-query";

import { useFormActions } from "../../library/api";
import { formContextQuery } from "../api";

export function FormContext({ form, onEdit }: { form: FormVersionRead; onEdit: () => void }) {
  const { t } = useTranslation("forms");
  const can = usePermissions();
  const { available } = useTeachingContextChoices();
  const context = useQuery({
    ...formContextQuery(form.id),
    enabled: !!form.can_manage || can("forms.read"),
  });
  const canLink =
    form.can_manage && form.status === "draft" && (can("forms.write") || can("forms.manage"));
  if (!form.can_manage && !can("forms.read")) return null;
  if (!context.data && !context.error && !(canLink && available)) return null;
  return (
    <Panel>
      <PanelHeader title={t("context.title")} description={t("context.hint")} />
      {context.isPending ? (
        <LoadingState />
      ) : context.error ? (
        <ErrorState error={context.error} onRetry={() => context.refetch()} />
      ) : context.data ? (
        <>
          <DetailList
            items={[
              {
                key: "lesson",
                label: t("context.lesson"),
                value: t(context.data.lesson_occurrence_id ? "context.linked" : "context.unlinked"),
              },
              {
                key: "channel",
                label: t("context.channel"),
                value: t(context.data.channel_id ? "context.linked" : "context.unavailable"),
              },
              {
                key: "created",
                label: t("context.created"),
                value: <DateText value={context.data.created_at} includeTime />,
              },
            ]}
          />
          {context.data.channel_id && (
            <div className="page-actions">
              <NavigationLink href="/app/communication">{t("context.openMessages")}</NavigationLink>
            </div>
          )}
        </>
      ) : (
        <>
          <p>{t("context.empty")}</p>
          {canLink && available && (
            <div className="page-actions">
              <Button variant="secondary" onClick={onEdit}>
                {t("context.add")}
              </Button>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}

export function FormContextEditor({
  form,
  onClose,
}: {
  form: FormVersionRead;
  onClose: () => void;
}) {
  const { t } = useTranslation("forms");
  const actions = useFormActions();
  return (
    <TeachingContextForm
      title={t("context.add")}
      revision={form.revision}
      lessonLabel={t("context.lesson")}
      channelLabel={t("context.channel")}
      requiredMessage={t("context.choose")}
      submitLabel={t("context.save")}
      onClose={onClose}
      onSubmit={(body) => actions.context(form.id, body)}
    >
      <p>{t("context.validationHint")}</p>
      <p>{t("context.permanentHint")}</p>
    </TeachingContextForm>
  );
}
