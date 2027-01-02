import type { ActivityCatalogItem, StudentActivityRead } from "@bod/api-client";

import {
  Badge,
  Button,
  ChoiceGroup,
  clampPageOffset,
  Input,
  MoreRows,
  NoResults,
  pageIndex,
  textMatcher,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { useRef, useState } from "react";

import { AssignmentRow } from "../../workflow/components/AssignmentRow";

// pro vyber aktivit, tvorbu otevri v ActivityBuilder.
export function ActivityLibrary({
  rows,
  onOpen,
  teacher = false,
}: {
  rows: (ActivityCatalogItem | StudentActivityRead)[];
  onOpen: (id: string) => void;
  teacher?: boolean;
}) {
  const [keepSearch, setKeepSearch] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const { t } = useTranslation("assignments");
  const [query, setQuery] = useQueryValue("activitySearch");
  const [page, setPage] = useQueryValue("activityPage");
  const [mode, setMode] = useState("all");
  const mixed =
    rows.some((row) => row.delivery_mode === "live") &&
    rows.some((row) => row.delivery_mode === "self");
  const now = Date.now();
  const match = textMatcher(query);
  const visible = rows
    .filter((row) => !mixed || mode === "all" || row.delivery_mode === mode)
    .filter((row) =>
      "group_name" in row ? match(row.title, row.group_name, row.subject_name) : match(row.title),
    );
  if (!teacher)
    visible.sort((a, b) => {
      const aTime = Date.parse(a.due_at),
        bTime = Date.parse(b.due_at);
      return (
        Number(aTime < now) - Number(bTime < now) || (aTime < now ? bTime - aTime : aTime - bTime)
      );
    });
  const start = clampPageOffset(pageIndex(page) * 30, visible.length, 30);
  const items = visible.slice(0, start + 30);
  return (
    <div className="ui-stack assignment-lane">
      {mixed && (
        <ChoiceGroup
          variant="filter"
          label={t("author.delivery")}
          value={mode}
          onChange={(v) => {
            setMode(v);
            setPage("", {}, { replace: true });
          }}
          options={[
            { value: "all", label: t("author.all") },
            { value: "self", label: t("author.self") },
            { value: "live", label: t("activity.live") },
          ]}
        />
      )}
      {(rows.length > 4 || query || keepSearch) && (
        <Input
          ref={searchRef}
          type="search"
          aria-label={t("board.findActivity")}
          placeholder={t("board.findActivity")}
          value={query}
          onChange={(e) => setQuery(e.target.value, { activityPage: "" }, { replace: true })}
        />
      )}
      {items.length === 0 ? (
        <NoResults
          searchRef={searchRef}
          title={t("author.noMatches")}
          onClear={() => {
            setMode("all");
            setKeepSearch(true);
            setQuery("", { activityPage: "" });
          }}
          clearLabel={t("board.allActivities")}
        />
      ) : (
        <ul className="ui-group-list">
          {items.map((row) => (
            <AssignmentRow
              key={row.id}
              due={row.due_at}
              title={row.title}
              onOpen={() => onOpen(row.id)}
              group={"group_name" in row ? row.group_name : undefined}
              byline={[
                t(row.kind === "quiz" ? "board.quiz" : "board.poll"),

                "archived_at" in row && row.archived_at
                  ? t("author.archived")
                  : teacher
                    ? t(row.status)
                    : Date.parse(row.due_at) < now
                      ? t("past")
                      : null,
              ]
                .filter(Boolean)
                .join(", ")}
              actions={
                <Button variant="secondary" onClick={() => onOpen(row.id)}>
                  {t(
                    teacher &&
                      row.status === "published" &&
                      row.kind === "quiz" &&
                      row.delivery_mode === "self"
                      ? "author.results"
                      : "open",
                  )}
                </Button>
              }
            >
              <div className="assignment-facts">
                {row.delivery_mode === "live" && <Badge kind="status">{t("activity.live")}</Badge>}
                {"questions" in row ? (
                  <span>{t("board.activityQuestions", { count: row.questions.length })}</span>
                ) : (
                  <span>{row.subject_name}</span>
                )}
                {"group_name" in row ? (
                  <span>{t("author.version", { number: row.number })}</span>
                ) : (
                  row.delivery_mode === "self" && (
                    <span>{t("activity.attemptLimit", { count: row.max_attempts })}</span>
                  )
                )}
              </div>
            </AssignmentRow>
          ))}
        </ul>
      )}
      <MoreRows
        offset={start}
        pageSize={30}
        total={visible.length}
        onChange={(o) => setPage(String(o / 30), {}, { replace: true })}
      />
    </div>
  );
}
