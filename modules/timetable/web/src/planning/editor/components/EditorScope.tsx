import type { useTimetableStudio } from "../hooks/useTimetableStudio";

import {
  NavigationButton,
  Select,
  SupportingText,
  useContainerMatch,
  useTranslation,
} from "@bod/core";
import { groupCategory } from "@bod/school";
import { CalendarDays, FilterX, School, SlidersHorizontal, UserRound } from "lucide-react";
import { useRef, useState } from "react";

import { CycleWeekChoice } from "./CycleWeekChoice";

const fitsFilters = (rem: number) => rem * 33;

export function EditorScope({ model }: { model: ReturnType<typeof useTimetableStudio> }) {
  const { t } = useTranslation("timetable");
  const { groupId, teacherId, weeks, week, weekend, groups, teachers, name, changeScope } = model;
  const ref = useRef<HTMLFieldSetElement>(null);
  const compact = !useContainerMatch(ref, fitsFilters, "viewport");
  const [expanded, setExpanded] = useState(false);
  const showFilters = !compact || expanded;
  const summary = [
    teacherId && name(teacherId, "users", t("studio.teacher")),
    weekend && t("studio.weekendActive"),
  ]
    .filter(Boolean)
    .join(" · ");
  const categories = new Map(model.context.groups.map((group) => [group.id, groupCategory(group)]));
  return (
    <fieldset
      ref={ref}
      data-narrow={compact || undefined}
      className="planner-scope ui-filter-surface"
      aria-label={t("copy.viewAndFilters", { value0: t("studio.canvas") })}
      data-cycle={weeks.length > 1 || undefined}
    >
      <Select
        searchable
        icon={School}
        aria-label={t("workspace.scope")}
        value={groupId}
        onValueChange={(group) => changeScope({ group, teacher: "" })}
      >
        <option value="">{t("workspace.allGroups")}</option>
        {groups.map((id) => (
          <option data-category={categories.get(id)} key={id} value={id}>
            {name(id, "teaching_groups", t("studio.group"))}
          </option>
        ))}
      </Select>
      {compact && (
        <NavigationButton
          title={t("studio.moreFilters")}
          aria-label={t("studio.moreFilters")}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          <SlidersHorizontal size={18} aria-hidden="true" />
        </NavigationButton>
      )}
      {showFilters && (
        <Select
          searchable
          icon={UserRound}
          aria-label={t("studio.teacherFilter")}
          value={teacherId}
          onValueChange={(teacher) => changeScope({ teacher })}
        >
          <option value="">{t("copy.allTeachers")}</option>
          {teachers.map((id) => (
            <option key={id} value={id}>
              {name(id, "users", t("studio.teacher"))}
            </option>
          ))}
        </Select>
      )}
      <CycleWeekChoice
        compact
        weeks={weeks}
        value={String(week?.id ?? "")}
        onChange={(cycleWeek) => changeScope({ cycleWeek })}
      />
      {!showFilters && summary && <SupportingText>{summary}</SupportingText>}
      {showFilters && (
        <div className="planner-scope-actions">
          <NavigationButton
            title={t("studio.weekend")}
            aria-label={t("studio.weekend")}
            aria-pressed={weekend}
            onClick={() => model.setWeekend(!weekend)}
          >
            <CalendarDays size={18} aria-hidden="true" />
          </NavigationButton>
          <NavigationButton
            title={t("studio.resetFilters")}
            aria-label={t("studio.resetFilters")}
            disabled={!teacherId && !groupId && !weekend && !model.search}
            onClick={model.resetFilters}
          >
            <FilterX size={18} aria-hidden="true" />
          </NavigationButton>
        </div>
      )}
    </fieldset>
  );
}
