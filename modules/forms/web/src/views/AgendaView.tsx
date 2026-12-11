import type { FormVersionRead } from "@bod/api-client";

import {
  AsyncContent,
  AsyncList,
  Button,
  ChoiceGroup,
  DateText,
  EmptyState,
  Input,
  LoadingState,
  ModuleLayout,
  Panel,
  PanelHeader,
  PanelToolbar,
  queryContent,
  RecordRow,
  searchText,
  usePermissions,
  useQueryValue,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useState } from "react";

import { useForms } from "../api";
import { FormBuilder } from "./FormBuilder";
import { FormDetail } from "./FormDetail";

export function AgendaView() {
  const { t } = useTranslation("forms");
  const canWrite = usePermissions()("forms.write");
  const list = useForms();
  const [created, setCreated] = useState<FormVersionRead | null>(null);
  const [selected, select] = useQueryValue("form");
  const [requestedFilter, setFilter] = useQueryValue("filter", canWrite ? "all" : "inbox");
  const [search, setSearch] = useQueryValue("search");
  const filters = [
    { value: "inbox", label: t("inbox") },
    { value: "all", label: t("all") },
  ];
  const filter = filters.some((item) => item.value === requestedFilter)
    ? requestedFilter
    : canWrite
      ? "all"
      : "inbox";
  const now = Date.now();
  const needle = searchText(search);
  const visible = (list.data ?? []).filter(
    (item) =>
      (filter === "all" || (item.status === "published" && Date.parse(item.due_at) > now)) &&
      (!needle || searchText(item.title).includes(needle)),
  );
  const record =
    list.data?.find((item) => item.id === selected) ??
    (created?.id === selected ? created : undefined);
  const clearFilters = () => setFilter("all", { search: "" });

  return (
    <ModuleLayout title={t("pageTitle")} contentKey={selected}>
      {selected === "new" && canWrite ? (
        <FormBuilder
          onClose={() => select("")}
          onCreated={(item) => {
            setCreated(item);
            select(item.id, { filter: "all" });
          }}
        />
      ) : selected ? (
        record ? (
          <FormDetail key={record.id} form={record} onClose={() => select("")} />
        ) : (
          <Panel>
            <AsyncContent state={queryContent(list)} onRetry={() => list.refetch()}>
              {(state) =>
                state.status === "loading" ? (
                  <LoadingState layout="detail" />
                ) : (
                  <EmptyState
                    title={t("unavailable")}
                    action={
                      <Button variant="secondary" onClick={() => select("")}>
                        {t("back")}
                      </Button>
                    }
                  />
                )
              }
            </AsyncContent>
          </Panel>
        )
      ) : (
        <Panel>
          <div className="ui-stack">
            <PanelHeader
              title={t("pageTitle")}
              description={t("listHint")}
              actions={canWrite && <Button onClick={() => select("new")}>{t("newForm")}</Button>}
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
                stretch={false}
                label={t("filterLabel")}
                value={filter}
                onChange={(value) => setFilter(value)}
                options={filters}
              />
            </PanelToolbar>
          </div>
          <AsyncList
            state={queryContent(list, () => visible)}
            onRetry={() => list.refetch()}
            label={t("pageTitle")}
            empty={
              <EmptyState
                title={needle ? t("noMatches") : t("empty")}
                action={
                  (needle || filter !== "all") && (list.data?.length ?? 0) > 0 ? (
                    <Button variant="secondary" onClick={clearFilters}>
                      {t("showAll")}
                    </Button>
                  ) : undefined
                }
              />
            }
            getKey={(item) => item.id}
            className="ui-plain-list"
          >
            {(item) =>
              item.status === "loading" ? (
                <RecordRow pending />
              ) : (
                <RecordRow
                  title={item.data.title}
                  actions={
                    <Button variant="secondary" onClick={() => select(item.data.id)}>
                      {t("open")}
                    </Button>
                  }
                >
                  <ValueGroup>
                    <ValueText>
                      {t("due")}: <DateText value={item.data.due_at} includeTime />
                    </ValueText>
                    <ValueText>{t(item.data.status)}</ValueText>
                    <ValueText>{t("version", { number: item.data.number })}</ValueText>
                  </ValueGroup>
                </RecordRow>
              )
            }
          </AsyncList>
        </Panel>
      )}
    </ModuleLayout>
  );
}
