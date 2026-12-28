import type { useTimetableStudio } from "../hooks/useTimetableStudio";

import { NavigationButton, Select, useTranslation } from "@bod/core";
import { groupCategory } from "@bod/school";
import { CalendarDays, FilterX, School, UserRound } from "lucide-react";

import { CycleWeekChoice } from "./CycleWeekChoice";

export function EditorScope({ model }: { model: ReturnType<typeof useTimetableStudio> }) {
  const { t } = useTranslation("timetable");
  const { groupId, teacherId, weeks, week, weekend, groups, teachers, name, changeScope } = model;
  const categories = new Map(model.context.groups.map((group) => [group.id, groupCategory(group)]));
  return (
    <fieldset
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
      <CycleWeekChoice
        compact
        weeks={weeks}
        value={String(week?.id ?? "")}
        onChange={(cycleWeek) => changeScope({ cycleWeek })}
      />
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
    </fieldset>
  );
}
