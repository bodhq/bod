import type { AssignmentRead } from "@bod/api-client";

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

import { useAssignments } from "../api";
import { AssignmentDetail } from "./AssignmentDetail";
import { AssignmentForm } from "./AssignmentForm";

export function AgendaView() {
  const { t } = useTranslation("assignments");
  const canWrite = usePermissions()("assignments.write");
  const list = useAssignments();
  const [created, setCreated] = useState<AssignmentRead | null>(null);
  const [selected, select] = useQueryValue("assignment");
  const [requestedFilter, setFilter] = useQueryValue("filter", canWrite ? "all" : "upcoming");
  const [search, setSearch] = useQueryValue("search");
  const filters = [
    { value: "upcoming", label: t("upcoming") },
    { value: "past", label: t("past") },
    ...(canWrite ? [{ value: "drafts", label: t("drafts") }] : []),
    { value: "all", label: t("all") },
  ];
  const filter = filters.some((item) => item.value === requestedFilter)
    ? requestedFilter
    : canWrite
      ? "all"
      : "upcoming";
  const now = Date.now();
  const needle = searchText(search);
  const visible = (list.data ?? []).filter(
    (item) =>
      (filter === "all" ||
        (filter === "drafts"
          ? item.status === "draft"
          : item.status === "published" &&
            (filter === "upcoming"
              ? Date.parse(item.due_at) >= now
              : Date.parse(item.due_at) < now))) &&
      (!needle || searchText(item.title).includes(needle)),
  );
  const record =
    list.data?.find((item) => item.id === selected) ??
    (created?.id === selected ? created : undefined);
  const clearFilters = () => setFilter("all", { search: "" });

  return (
    <ModuleLayout title={t("pageTitle")} contentKey={selected}>
      {selected === "new" && canWrite ? (
        <AssignmentForm
          onClose={() => select("")}
          onCreated={(item) => {
            setCreated(item);
            select(item.id, { filter: "drafts" });
          }}
        />
      ) : selected ? (
        record ? (
          <AssignmentDetail key={record.id} assignment={record} onClose={() => select("")} />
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
              actions={
                canWrite && <Button onClick={() => select("new")}>{t("newAssignment")}</Button>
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
