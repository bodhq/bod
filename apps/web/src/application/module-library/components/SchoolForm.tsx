import type { CommunityFormRequest } from "@bod/api-client/types.gen";

import { zCommunityFormRequest } from "@bod/api-client/zod.gen";
import {
  Button,
  DetailList,
  DetailSection,
  FormFeedback,
  NavigationButton,
  requireValue,
  Select,
  Stack,
  SupportingText,
  Textarea,
  useTranslation,
} from "@bod/core";

import { useSchoolForm } from "../hooks/useSchoolForm";

export function SchoolForm({ title, target }: { title: string; target: CommunityFormRequest }) {
  const { t } = useTranslation("library");
  const { fields, open, close, change, values, schema, run } = useSchoolForm(target);
  if (!schema.data)
    return (
      <Stack spacing="compact">
        <div className="page-actions">
          <NavigationButton size="default" disabled={schema.isPending} onClick={open}>
            {t(schema.isPending ? "loadingForm" : "openForm", { title })}
          </NavigationButton>
        </div>
        <FormFeedback error={schema.isError ? t("formFailed") : undefined} />
      </Stack>
    );
  const result = run.data;
  return (
    <DetailSection title={title}>
      <SupportingText>{t("formPrivacy")}</SupportingText>
      <form
        autoComplete="off"
        onSubmit={(event) => {
          event.preventDefault();
          if (!run.isPending) run.mutate();
        }}
      >
        <Stack>
          {fields.map(([key, field]) =>
            field.choices ? (
              <Select
                key={key}
                label={field.label}
                value={values[key] ?? ""}
                disabled={run.isPending}
                onValueChange={(value) => change(key, value)}
              >
                {field.choices.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </Select>
            ) : (
              <Textarea
                key={key}
                label={field.label}
                description={t("formIdentifiers")}
                required
                rows={3}
                maxLength={requireValue(
                  zCommunityFormRequest.shape.values.unwrap().unwrap().valueType.maxLength,
                )}
                spellCheck={false}
                disabled={run.isPending}
                value={values[key] ?? ""}
                onChange={(event) => change(key, event.target.value)}
              />
            ),
          )}
          <div className="page-actions">
            <Button type="submit" isLoading={run.isPending} disabled={run.isPending}>
              {t(run.isPending ? "runningForm" : "runForm")}
            </Button>
            <NavigationButton size="default" disabled={run.isPending} onClick={close}>
              {t("closeForm")}
            </NavigationButton>
          </div>
          <FormFeedback error={run.isError ? t("formFailed") : undefined} />
        </Stack>
      </form>
      <div aria-live="polite">
        {result?.data && (
          <DetailList
            items={Object.entries(result.outputs).map(([key, label]) => {
              const value = result.data?.[key];
              return {
                key,
                label,
                value: Array.isArray(value) ? value.join(", ") || t("emptyFormResult") : value,
              };
            })}
          />
        )}
      </div>
    </DetailSection>
  );
}
