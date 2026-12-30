import type { ScheduleLesson } from "@bod/api-client/types.gen";
import type { ReactNode } from "react";

import {
  ActionDropdown,
  Badge,
  Button,
  Checkbox,
  ChoiceGroup,
  ClearFiltersButton,
  EmptyState,
  GroupCheckbox,
  Inline,
  ItemTitle,
  MenuAction,
  MoreRows,
  NavigationButton,
  RecordRow,
  SelectionBar,
  Stack,
  schoolTimeZone,
  standaloneLabel,
  timeLabel,
  useTranslation,
  ValueText,
} from "@bod/core";
import { DoorOpen, Ellipsis, UserRound } from "lucide-react";

import { lessonChangeLimit } from "../../api";
import { useLessonList } from "../hooks/useLessonList";
import { needsSubstitution, substitutionLessonKey } from "../model";

export function SubstitutionLessons({
  toolbar,
  fallback,
  lessons,
  search,
  clearSearch,
  selected,
  onSelect,
  onEdit,
  onRecommend,
  pending,
}: {
  toolbar: (switcher?: ReactNode) => ReactNode;
  fallback?: ReactNode;
  lessons: ScheduleLesson[];
  search: string;
  clearSearch: () => void;
  selected: string[];
  onSelect: (ids: string[]) => void;
  onEdit: () => void;
  onRecommend: (lesson: ScheduleLesson, replace: "teacher" | "room") => void;
  pending: boolean;
}) {
  const { t, i18n } = useTranslation("timetable");
  const dayLabel = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
  const { selection, chosen, lists, mode, changeFilter, hidden, days, matching, continuation } =
    useLessonList(lessons, search, selected, clearSearch);
  const matches = new Set(matching.map(substitutionLessonKey));
  const marked = chosen.length - hidden;
  const all = matches.size > 0 && marked === matches.size;
  const overLimit = matches.size + hidden > lessonChangeLimit;
  function select(ids: string[]) {
    if (!ids.length && mode === "selected") changeFilter("all");
    onSelect(ids);
  }
  return (
    <Stack spacing="compact">
      {toolbar(
        fallback === undefined ? (
          <ChoiceGroup
            layout={mode === "focus" ? "scroll" : "grid"}
            variant="filter"
            label={t("substitute.filter")}
            value={mode}
            onChange={changeFilter}
            options={[
              ...(mode === "focus" ? [{ value: "focus" as const, label: t("board.focus") }] : []),
              ...(["needs", "all", "changed"] as const).map((value) => ({
                value,
                label: t(`substitute.filter.${value}`, { count: lists[value].length }),
              })),
              { value: "selected" as const, label: t("substitute.selection") },
            ]}
          />
        ) : undefined,
      )}
      {fallback === undefined ? (
        <>
          <SelectionBar
            scope={
              <GroupCheckbox
                label={t("substitute.selectMatches", { count: matches.size })}
                checked={all}
                some={marked > 0}
                disabled={!matches.size || (!all && overLimit)}
                onChange={() =>
                  select(
                    all
                      ? selected.filter((id) => !matches.has(id))
                      : [...new Set([...selected, ...matches])],
                  )
                }
              />
            }
            summary={t("substitute.selectedCount", {
              count: chosen.length,
              limit: lessonChangeLimit,
            })}
            clearLabel={t("substitute.clearSelection")}
            onClear={chosen.length ? () => select([]) : undefined}
          >
            {hidden ? (
              <Button variant="secondary" onClick={() => changeFilter("selected")}>
                {t("substitute.showHidden", { count: hidden })}
              </Button>
            ) : (
              <Button
                disabled={!chosen.length || chosen.length > lessonChangeLimit}
                onClick={onEdit}
              >
                {t("substitute.editBatch")}
              </Button>
            )}
          </SelectionBar>
          {overLimit && (
            <p role="status">{t("substitute.batchLimit", { limit: lessonChangeLimit })}</p>
          )}
          {!matching.length ? (
            <EmptyState
              title={t(
                mode === "selected" && !chosen.length
                  ? "substitute.noSelection"
                  : mode === "needs" && !search
                    ? "substitute.noAttention"
                    : "substitute.noMatching",
              )}
              action={
                mode !== "all" || search ? (
                  <ClearFiltersButton
                    onClick={() => {
                      changeFilter("all");
                      clearSearch();
                    }}
                  >
                    {t("substitute.filter.all", { count: lessons.length })}
                  </ClearFiltersButton>
                ) : undefined
              }
            />
          ) : (
            <>
              {[...days].map(([day, rows]) => (
                <section key={day} className="ui-stack" data-compact="true">
                  <ItemTitle>
                    <time dateTime={day}>
                      {standaloneLabel(dayLabel.format(new Date(day)), i18n.language)}
                    </time>
                  </ItemTitle>
                  <ul className="ui-plain-list">
                    {rows.map((lesson) => {
                      const id = substitutionLessonKey(lesson);
                      const unresolved = needsSubstitution(lesson) ? lesson.unresolved_reasons : [];
                      const description = [
                        lesson.subject_name,
                        lesson.group_name,
                        timeLabel(lesson.starts_at),
                      ].join(", ");
                      const changes = (["teacher", "room"] as const)
                        .map((replace) => ({
                          replace,
                          label: t(`substitute.${replace}`),
                          needed: unresolved.includes(
                            replace === "teacher" ? "teacher_unavailable" : "room_unavailable",
                          ),
                          icon: replace === "teacher" ? UserRound : DoorOpen,
                        }))
                        .sort((a, b) => Number(b.needed) - Number(a.needed));
                      return (
                        <RecordRow
                          key={id}
                          title={
                            <Checkbox
                              label={
                                <span className="substitution-lesson">
                                  <span className="substitution-time">
                                    <time dateTime={lesson.starts_at}>
                                      {timeLabel(lesson.starts_at)}
                                    </time>
                                    <time dateTime={lesson.ends_at}>
                                      {timeLabel(lesson.ends_at)}
                                    </time>
                                  </span>
                                  <span className="substitution-subject">
                                    <strong>
                                      {t("analysis.source", {
                                        subject: lesson.subject_name,
                                        group: lesson.group_name,
                                      })}
                                    </strong>
                                    <span>
                                      {[
                                        lesson.teacher_name,
                                        lesson.room_code ?? lesson.room_name ?? t("studio.noRoom"),
                                      ].join(", ")}
                                    </span>
                                  </span>
                                </span>
                              }
                              aria-label={t("commands.lessonChoice", {
                                subject: lesson.subject_name,
                                group: lesson.group_name,
                                date: new Date(lesson.starts_at).toLocaleString(
                                  i18n.resolvedLanguage,
                                  {
                                    timeZone: schoolTimeZone(),
                                  },
                                ),
                              })}
                              checked={selection.has(id)}
                              disabled={!selection.has(id) && chosen.length >= lessonChangeLimit}
                              onChange={(event) => {
                                select(
                                  event.target.checked
                                    ? [...selected, id]
                                    : selected.filter((value) => value !== id),
                                );
                              }}
                            />
                          }
                          metadata={
                            lesson.change_type ? (
                              <Badge
                                kind="status"
                                tone={lesson.change_type === "cancelled" ? "neutral" : "info"}
                              >
                                {t(
                                  lesson.change_type === "cancelled"
                                    ? "detail.cancelled"
                                    : "detail.modified",
                                )}
                              </Badge>
                            ) : undefined
                          }
                          actions={
                            lesson.change_type !== "cancelled" ? (
                              <>
                                {changes
                                  .filter((action) => action.needed)
                                  .map(({ replace, label, icon: Icon }) => (
                                    <NavigationButton
                                      key={replace}
                                      size="default"
                                      disabled={pending}
                                      aria-description={description}
                                      onClick={() => onRecommend(lesson, replace)}
                                    >
                                      <Icon size={16} aria-hidden="true" />
                                      {label}
                                    </NavigationButton>
                                  ))}
                                {changes.some((action) => !action.needed) && (
                                  <ActionDropdown
                                    lazy
                                    label={t("substitute.more")}
                                    trigger={(props) => (
                                      <NavigationButton
                                        {...props}
                                        aria-label={t("substitute.more")}
                                        aria-description={description}
                                        title={t("substitute.more")}
                                        disabled={pending}
                                      >
                                        <Ellipsis aria-hidden="true" size={18} />
                                      </NavigationButton>
                                    )}
                                  >
                                    {(close) =>
                                      changes
                                        .filter((action) => !action.needed)
                                        .map(({ replace, label, icon: Icon }) => (
                                          <MenuAction
                                            key={replace}
                                            aria-label={label}
                                            disabled={pending}
                                            onClick={() => {
                                              close();
                                              onRecommend(lesson, replace);
                                            }}
                                          >
                                            <Icon size={16} aria-hidden="true" />
                                            {label}
                                          </MenuAction>
                                        ))
                                    }
                                  </ActionDropdown>
                                )}
                              </>
                            ) : undefined
                          }
                        >
                          {!!unresolved.length && (
                            <Inline spacing="wide">
                              {unresolved.map((reason) => (
                                <ValueText emphasis key={reason} tone="warning">
                                  {t(`substitute.${reason}`)}
                                </ValueText>
                              ))}
                            </Inline>
                          )}
                        </RecordRow>
                      );
                    })}
                  </ul>
                </section>
              ))}
              <MoreRows {...continuation} />
            </>
          )}
        </>
      ) : (
        fallback
      )}
    </Stack>
  );
}
