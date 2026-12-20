import type { FormVersionRead } from "@bod/api-client";

import {
  AsyncContent,
  Button,
  ChoiceGroup,
  DateText,
  EmptyState,
  Input,
  NavigationButton,
  Panel,
  PanelHeader,
  PanelToolbar,
  queryContent,
  usePageCommands,
  useTranslation,
} from "@bod/core";
import { ArrowRight, CalendarClock, Eye, Plus } from "lucide-react";

import { FieldSummary } from "../../results/components/FieldSummary";
import { FormLibraryPlaceholder } from "../../workspace/views/FormsLoadingView";
import { useFormLibrary } from "../hooks/useFormLibrary";

export function FormLibrary({
  onOpen,
  onCreate,
}: {
  onOpen: (form: FormVersionRead, personal?: boolean) => void;
  onCreate: () => void;
}) {
  const { t } = useTranslation("forms");
  const { canWrite, query, search, setSearch, filter, setFilter, rows } = useFormLibrary();
  usePageCommands(canWrite ? [{ id: "new-form", title: t("newForm"), run: onCreate }] : undefined);
  return (
    <div className="ui-stack">
      <Panel className="ui-stack">
        <PanelHeader
          title={t("pageTitle")}
          actions={
            canWrite && (
              <Button onClick={onCreate}>
                <Plus aria-hidden="true" />
                {t("newForm")}
              </Button>
            )
          }
        />
        <PanelToolbar>
          <Input
            type="search"
            aria-label={t("findRecord")}
            placeholder={t("findRecord")}
            fieldWidth="standard"
            value={search}
            onChange={(event) => setSearch(event.target.value, {}, { replace: true })}
          />
          <ChoiceGroup
            variant="filter"
            layout="wrap"
            stretch={false}
            label={t("filterLabel")}
            value={filter}
            onChange={setFilter}
            options={[
              { value: "inbox", label: t("library.toAnswer") },
              { value: "answered", label: t("library.answered") },
              ...(canWrite ? [{ value: "managed", label: t("library.managed") }] : []),
              { value: "all", label: t("all") },
            ]}
          />
        </PanelToolbar>
      </Panel>
      <AsyncContent state={queryContent(query)} onRetry={() => query.refetch()}>
        {(state) =>
          state.status === "loading" ? (
            <FormLibraryPlaceholder />
          ) : !rows.length ? (
            <Panel>
              <EmptyState
                title={query.data?.length ? t("noMatches") : t("empty")}
                action={
                  query.data?.length ? (
                    <NavigationButton
                      size="default"
                      onClick={() => setFilter("all", { search: "" })}
                    >
                      {t("showAll")}
                    </NavigationButton>
                  ) : undefined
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
                        <span
                          data-live={
                            (row.status === "published" && Date.parse(row.due_at) > Date.now()) ||
                            undefined
                          }
                        >
                          {t(
                            row.status === "published"
                              ? Date.parse(row.due_at) > Date.now()
                                ? "library.receiving"
                                : "library.ended"
                              : row.status,
                          )}
                        </span>
                      )}
                      {row.can_manage && row.number > 1 && (
                        <span>{t("version", { number: row.number })}</span>
                      )}
                      {row.author_name && <span>{row.author_name}</span>}
                    </div>
                    <h3>{row.title}</h3>
                    <div className="form-date">
                      <CalendarClock size={16} aria-hidden="true" />
                      <span className="sr-only">{t("due")}</span>
                      <DateText value={row.due_at} includeTime />
                    </div>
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
