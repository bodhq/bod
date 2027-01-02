import type { CommunityFormRequest } from "@bod/api-client/types.gen";

import { zCommunityFormRequest } from "@bod/api-client/zod.gen";
import {
  Button,
  DetailList,
  NavigationButton,
  Panel,
  PanelHeader,
  requireValue,
  Select,
  Textarea,
  useTranslation,
} from "@bod/core";

import { useSchoolForm } from "../hooks/useSchoolForm";

export function SchoolForm({ title, target }: { title: string; target: CommunityFormRequest }) {
  const { t } = useTranslation("library");
  const { fields, open, close, change, values, schema, run } = useSchoolForm(target);
  if (!schema.data)
    return (
      <div>
        <NavigationButton size="default" disabled={schema.isPending} onClick={open}>
          {t(schema.isPending ? "loadingForm" : "openForm", { title })}
        </NavigationButton>
        {schema.isError && <p role="alert">{t("formFailed")}</p>}
      </div>
    );
  const result = run.data;
  return (
    <Panel stack>
      <PanelHeader title={title} description={t("formPrivacy")} />
      <form
        autoComplete="off"
        onSubmit={(event) => {
          event.preventDefault();
          if (!run.isPending) run.mutate();
        }}
      >
        <Panel stack>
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
            <Button type="submit" disabled={run.isPending}>
              {t(run.isPending ? "runningForm" : "runForm")}
            </Button>
            <NavigationButton size="default" disabled={run.isPending} onClick={close}>
              {t("closeForm")}
            </NavigationButton>
          </div>
          {run.isError && <p role="alert">{t("formFailed")}</p>}
        </Panel>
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
    </Panel>
  );
}
