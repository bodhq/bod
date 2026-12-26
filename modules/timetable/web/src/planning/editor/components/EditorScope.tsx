import type { useTimetableStudio } from "../hooks/useTimetableStudio";

import {
  Checkbox,
  DisclosureSummary,
  NavigationButton,
  Select,
  Stack,
  useTranslation,
} from "@bod/core";
import { groupCategory } from "@bod/school";

import { CycleWeekChoice } from "./CycleWeekChoice";

export function EditorScope({ model }: { model: ReturnType<typeof useTimetableStudio> }) {
  const { t } = useTranslation("timetable");
  const { groupId, teacherId, weeks, week, weekend, groups, teachers, name, changeScope } = model;
  const categories = new Map(model.context.groups.map((group) => [group.id, groupCategory(group)]));
  const teacher = teacherId ? name(teacherId, "users", t("studio.teacher")) : "";
  const filters = [teacher, weekend && t("studio.weekendActive")].filter(Boolean).join(", ");
  return (
    <div
      className="ui-stack planner-scope"
      data-compact="true"
      data-paired={weeks.length === 2 && weeks.every((row) => String(row.code).length <= 2)}
    >
      <Select
        searchable
        label={t("workspace.scope")}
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
      <CycleWeekChoice
        weeks={weeks}
        value={String(week?.id ?? "")}
        onChange={(cycleWeek) => changeScope({ cycleWeek })}
      />
      <details>
        <DisclosureSummary>{filters || t("studio.moreFilters")}</DisclosureSummary>
        <Stack spacing="compact">
          <Select
            searchable
            label={t("studio.teacherFilter")}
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
          <Checkbox
            label={t("studio.weekend")}
            checked={weekend}
            onChange={(event) => model.setWeekend(event.target.checked)}
          />
          {(teacherId || groupId || weekend || model.search) && (
            <NavigationButton size="default" onClick={model.resetFilters}>
              {t("studio.resetFilters")}
            </NavigationButton>
          )}
        </Stack>
      </details>
    </div>
  );
}
