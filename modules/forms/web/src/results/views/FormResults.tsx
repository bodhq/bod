import type { FormVersionRead } from "@bod/api-client";
import type { FieldResults } from "../hooks/useFormResults";

import {
  EmptyState,
  ErrorState,
  LoadingState,
  NavigationButton,
  ProgressMeter,
  TextContent,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { useFormResults } from "../hooks/useFormResults";

function Comments({ items }: { items: FieldResults["comments"] }) {
  const { t } = useTranslation("forms");
  const [limit, setLimit] = useState(3);
  return (
    <div className="form-comments">
      {items.slice(0, limit).map((item) => (
        <TextContent key={item.id}>{item.text}</TextContent>
      ))}
      {items.length > limit && (
        <div className="page-actions">
          <NavigationButton size="default" onClick={() => setLimit(limit + 10)}>
            {t("library.showMore")}
          </NavigationButton>
        </div>
      )}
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
            : field.options?.map((option) => ({ id: option, name: option }));
        return (
          <section className="form-result" key={field.id}>
            <div className="form-result-heading">
              <h3>{field.label}</h3>
              <span>{t("library.count", { count: stats.total })}</span>
              {field.type === "multiple_choice" && <span>{t("library.multiHint")}</span>}
            </div>
            {!stats.total ? (
              <p>{t("notAnswered")}</p>
            ) : field.type === "text" ? (
              <Comments items={stats.comments} />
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
