import type { FormField, FormVersionRead } from "@bod/api-client";
import type { FieldResults } from "../hooks/useFormResults";

import {
  EmptyState,
  ErrorState,
  ItemTitle,
  LoadingState,
  MoreRows,
  PAGE_SIZE,
  ProgressMeter,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { AnswerValue } from "../components/AnswerValue";
import { useFormResults } from "../hooks/useFormResults";

function Comments({ field, items }: { field: FormField; items: FieldResults["comments"] }) {
  const [offset, setOffset] = useState(0);
  return (
    <div className="form-comments">
      {items.slice(0, offset + PAGE_SIZE).map((item) => (
        <div key={item.id}>
          <AnswerValue field={field} value={item.value} />
        </div>
      ))}
      <MoreRows offset={offset} total={items.length} pageSize={PAGE_SIZE} onChange={setOffset} />
    </div>
  );
}

export function FormResults({ form }: { form: FormVersionRead }) {
  const { t } = useTranslation("forms");
  const results = useFormResults(form);
  if (results.isPending) return <LoadingState layout="detail" />;
  if (results.isError) return <ErrorState error={results.error} onRetry={results.refetch} />;
  if (!results.data.total) return <EmptyState title={t("library.noResponses")} />;
  return (
    <div className="form-results">
      {form.fields.map((field) => {
        const stats = results.data.fields.get(field.id);
        if (!stats) return null;
        const options =
          field.type === "boolean"
            ? [
                { id: "true", name: t("yes") },
                { id: "false", name: t("no") },
              ]
            : field.type === "rating"
              ? field.rating_labels?.map((label, index) => ({
                  id: String(index + 1),
                  name: t("answer.score", { score: index + 1, label }),
                }))
              : field.options?.map((option) => ({ id: option, name: option }));
        return (
          <section className="form-result" key={field.id}>
            <div className="form-result-heading">
              <ItemTitle>{field.label}</ItemTitle>
              <span>{t("library.count", { count: stats.total })}</span>
              {field.type === "multiple_choice" && <span>{t("library.multiHint")}</span>}
            </div>
            {!stats.total ? (
              <p>{t("notAnswered")}</p>
            ) : stats.comments.length ? (
              <Comments field={field} items={stats.comments} />
            ) : (
              <ul className="form-breakdown">
                {options?.map((option) => {
                  const count = stats.counts.get(option.id) ?? 0;
                  return (
                    <li key={option.id}>
                      <div className="form-result-row">
                        <span>{option.name}</span>
                        <strong>{count}</strong>
                      </div>
                      <ProgressMeter value={count} max={stats.total} label={option.name} />
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
