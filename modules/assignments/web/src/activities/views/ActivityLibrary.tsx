import type { ActivityCatalogItem, StudentActivityRead } from "@bod/api-client";

import {
  Button,
  EmptyState,
  Input,
  Pagination,
  searchText,
  useQueryValue,
  useTranslation,
} from "@bod/core";

import { Deadline } from "../../workflow/components/Deadline";

export function ActivityLibrary({
  rows,
  onOpen,
  teacher = false,
}: {
  rows: (ActivityCatalogItem | StudentActivityRead)[];
  onOpen: (id: string) => void;
  teacher?: boolean;
}) {
  const { t } = useTranslation("assignments");
  const [query, setQuery] = useQueryValue("activitySearch");
  const [page, setPage] = useQueryValue("activityPage");
  const now = Date.now();
  const match = searchText(query);
  const visible = rows.filter((row) =>
    searchText(
      "group_name" in row ? [row.title, row.group_name, row.subject_name].join(" ") : row.title,
    ).includes(match),
  );
  if (!teacher)
    visible.sort((a, b) => {
      const aTime = Date.parse(a.due_at),
        bTime = Date.parse(b.due_at);
      return (
        Number(aTime < now) - Number(bTime < now) || (aTime < now ? bTime - aTime : aTime - bTime)
      );
    });
  const start = Math.min(
    /^\d{1,6}$/.test(page) ? Number(page) * 30 : 0,
    Math.max(0, Math.floor((visible.length - 1) / 30) * 30),
  );
  const items = visible.slice(start, start + 30);
  return (
    <div className="assignment-lane">
      {(rows.length > 4 || query) && (
        <Input
          type="search"
          aria-label={t("board.findActivity")}
          placeholder={t("board.findActivity")}
          value={query}
          onChange={(e) => setQuery(e.target.value, { activityPage: "" }, { replace: true })}
        />
      )}
      {items.length === 0 ? (
        <EmptyState
          title={t("activity.empty")}
          action={
            <Button variant="secondary" onClick={() => setQuery("", { activityPage: "" })}>
              {t("board.allActivities")}
            </Button>
          }
        />
      ) : (
        <ul className="assignment-cards">
          {items.map((row) => (
            <li className="assignment-card" key={row.id}>
              <Deadline due={row.due_at} />
              <div className="assignment-copy">
                <p className="assignment-byline">
                  {[
                    t(row.kind === "quiz" ? "board.quiz" : "board.poll"),
                    row.delivery_mode === "live" ? t("activity.live") : null,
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
                </p>
                <h4>{row.title}</h4>
                <div className="assignment-facts">
                  {"questions" in row ? (
                    <span>{t("board.activityQuestions", { count: row.questions.length })}</span>
                  ) : (
                    <span>{[row.group_name, row.subject_name].filter(Boolean).join(", ")}</span>
                  )}
                  {"group_name" in row ? (
                    <span>{t("author.version", { number: row.number })}</span>
                  ) : (
                    <span>{t("activity.attemptLimit", { count: row.max_attempts })}</span>
                  )}
                </div>
              </div>
              <div className="page-actions">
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
              </div>
            </li>
          ))}
        </ul>
      )}
      <Pagination
        offset={start}
        pageSize={30}
        count={items.length}
        total={visible.length}
        onChange={(o) => setPage(String(o / 30))}
      />
    </div>
  );
}
