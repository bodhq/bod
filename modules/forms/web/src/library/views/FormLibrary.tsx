import type { FormVersionRead } from "@bod/api-client";

import {
  AsyncContent,
  Button,
  ClearFiltersButton,
  CreateButton,
  DateText,
  EmptyState,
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
  usePageCommands(canWrite ? [{ id: "new-form", title: t("newForm"), run: onCreate }] : undefined);
  return (
    <div className="ui-stack">
      <Panel className="ui-stack">
        <PanelHeader
          variant="page"
          title={t("pageTitle")}
          actions={canWrite && <CreateButton onClick={onCreate}>{t("newForm")}</CreateButton>}
        />
        {(model.query.isPending || !!model.query.data?.length) && (
          <FormLibraryFilters model={model.query.isPending ? undefined : model} />
        )}
      </Panel>
      <AsyncContent state={queryContent(query)} onRetry={() => query.refetch()}>
        {(state) =>
          state.status === "loading" ? (
            <FormLibraryPlaceholder />
          ) : !query.data?.length ? (
            <EmptyState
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
            <ul className="form-library">
              {rows.map((row) => (
                <Panel as="li" surface="card" className="form-document" key={row.id}>
                  <header className="form-document-heading">
                    <div className="form-document-meta">
                      {row.can_manage && (
                        <ValueText
                          emphasis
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
                        </ValueText>
                      )}
                      {row.can_manage && row.number > 1 && (
                        <span>{t("version", { number: row.number })}</span>
                      )}
                      {row.author_name && <span>{row.author_name}</span>}
                    </div>
                    <h3 className="ui-item-title">{row.title}</h3>
                    <ValueText kind="date" className="form-date">
                      <span className="sr-only">{t("due")}</span>
                      <DateText value={row.due_at} includeTime />
                    </ValueText>
                  </header>
                  <ul
                    className="form-snippet"
                    aria-label={t("library.questionCount", { count: row.fields.length })}
                  >
                    {row.fields.slice(0, 2).map((field) => (
                      <li key={field.id}>
                        <FieldSummary field={field} compact />
                      </li>
                    ))}
                    {row.fields.length > 2 && (
                      <li>{t("library.moreQuestions", { count: row.fields.length - 2 })}</li>
                    )}
                  </ul>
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
    </div>
  );
}
