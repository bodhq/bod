import type { FormVersionRead } from "@bod/api-client";

import {
  AsyncContent,
  Badge,
  Button,
  ClearFiltersButton,
  CreateButton,
  DateText,
  EmptyState,
  ItemTitle,
  NavigationButton,
  Panel,
  PanelHeader,
  queryContent,
  usePageCommands,
  useTranslation,
  ValueText,
} from "@bod/core";
import { ArrowRight, Eye } from "lucide-react";

import { FieldSummary } from "../../results/components/FieldSummary";
import { FormLibraryPlaceholder } from "../../workspace/views/FormsLoadingView";
import { FormLibraryFilters } from "../components/FormLibraryFilters";
import { useFormLibrary } from "../hooks/useFormLibrary";

export function FormLibrary({
  onOpen,
  onCreate,
}: {
  onOpen: (form: FormVersionRead, personal?: boolean) => void;
  onCreate: () => void;
}) {
  const { t } = useTranslation("forms");
  const model = useFormLibrary();
  const { canWrite, query, setFilter, rows } = model;
  const create = canWrite && <CreateButton onClick={onCreate}>{t("newForm")}</CreateButton>;
  usePageCommands(canWrite ? [{ id: "new-form", title: t("newForm"), run: onCreate }] : undefined);
  return (
    <>
      <PanelHeader variant="page" title={t("pageTitle")} description={t("listHint")} />
      {model.query.isPending || model.query.data?.length ? (
        <FormLibraryFilters actions={create} model={model.query.isPending ? undefined : model} />
      ) : null}
      <AsyncContent state={queryContent(query)} onRetry={() => query.refetch()}>
        {(state) =>
          state.status === "loading" ? (
            <FormLibraryPlaceholder />
          ) : !query.data?.length ? (
            <EmptyState
              action={create}
              title={t(canWrite ? "library.first" : "library.none")}
              description={canWrite ? t("library.draftHint") : undefined}
            />
          ) : !rows.length ? (
            <Panel>
              <EmptyState
                title={t("noMatches")}
                action={
                  <ClearFiltersButton onClick={() => setFilter("all", { search: "" })}>
                    {t("showAll")}
                  </ClearFiltersButton>
                }
              />
            </Panel>
          ) : (
            <ul className="ui-catalog form-library">
              {rows.map((row) => (
                <Panel as="li" surface="card" className="form-document" key={row.id}>
                  <header className="form-document-heading">
                    <ItemTitle>{row.title}</ItemTitle>
                    {(row.can_manage || row.author_name) && (
                      <div className="form-document-meta">
                        {row.can_manage && (
                          <Badge
                            kind="status"
                            tone={
                              row.status === "published" && Date.parse(row.due_at) > Date.now()
                                ? "success"
                                : undefined
                            }
                          >
                            {t(
                              row.status === "published"
                                ? Date.parse(row.due_at) > Date.now()
                                  ? "library.receiving"
                                  : "library.ended"
                                : row.status,
                            )}
                          </Badge>
                        )}
                        {row.can_manage && row.number > 1 && (
                          <span>{t("version", { number: row.number })}</span>
                        )}
                        {row.author_name && <span>{row.author_name}</span>}
                      </div>
                    )}
                    <ValueText kind="date" className="form-date">
                      <span>{t("due")}</span>
                      <DateText value={row.due_at} includeTime />
                    </ValueText>
                  </header>
                  <FormSnippet form={row} />
                  <div className="page-actions">
                    {(row.can_respond || row.has_responded) && (
                      <Button
                        variant={row.has_responded ? "secondary" : "primary"}
                        onClick={() => onOpen(row, true)}
                      >
                        {t(row.has_responded ? "library.myResponse" : "library.reply")}
                      </Button>
                    )}
                    {!row.can_manage && row.can_respond && !row.has_responded && (
                      <NavigationButton
                        size="default"
                        aria-label={t("library.formPreview")}
                        onClick={() => onOpen(row)}
                      >
                        <Eye aria-hidden="true" />
                        {t("library.previewTitle")}
                      </NavigationButton>
                    )}
                    {(row.can_manage || (!row.has_responded && !row.can_respond)) && (
                      <Button variant="secondary" onClick={() => onOpen(row)}>
                        {t(
                          row.can_manage
                            ? row.status === "draft"
                              ? "library.finish"
                              : "library.results"
                            : "open",
                        )}
                        <ArrowRight aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </Panel>
              ))}
            </ul>
          )
        }
      </AsyncContent>
    </>
  );
}

// kratky nahled neduplikuje otazku pouzitou jako nazev formulare
function FormSnippet({ form }: { form: FormVersionRead }) {
  const { t } = useTranslation("forms");
  const count = t("library.questionCount", { count: form.fields.length });
  const fields = form.fields.filter((field) => field.label?.trim() !== form.title.trim());
  if (!fields.length) return <p className="form-field-description">{count}</p>;
  return (
    <ul className="form-snippet" aria-label={count}>
      {fields.slice(0, 2).map((field) => (
        <li key={field.id}>
          <FieldSummary field={field} compact />
        </li>
      ))}
      {fields.length > 2 && <li>{t("library.moreQuestions", { count: fields.length - 2 })}</li>}
    </ul>
  );
}
