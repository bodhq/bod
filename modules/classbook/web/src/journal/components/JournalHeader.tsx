import {
  ChoiceGroup,
  DayNavigator,
  PanelHeader,
  ProgressMeter,
  Select,
  useTranslation,
} from "@bod/core";

type Filters = {
  schoolScope: boolean;
  onScope?: (scope: string) => void;
  groups: { id: string; name: string }[];
  group: string;
  onGroup: (group: string) => void;
  unfinishedOnly: boolean;
  onStatus: (value: string) => void;
  completed: number;
  total: number;
};

export function JournalHeader({
  day,
  onChange,
  filters,
}: {
  day: string;
  onChange: (day: string) => void;
  filters?: Filters;
}) {
  const { t } = useTranslation("classbook");
  return (
    <>
      <PanelHeader
        title={t("journal.lessons")}
        description={
          filters && filters.total > 0
            ? t("journal.progress", { completed: filters.completed, total: filters.total })
            : undefined
        }
      />
      {filters && filters.total > 0 && (
        <ProgressMeter
          value={filters.completed}
          max={filters.total}
          label={t("journal.progress", { completed: filters.completed, total: filters.total })}
        />
      )}
      <div className="ui-pane-filters">
        <DayNavigator value={day} onChange={onChange} />
        {filters?.onScope && (
          <ChoiceGroup
            variant="filter"
            layout="grid"
            label={t("journal.scope")}
            value={filters.schoolScope ? "school" : "own"}
            onChange={filters.onScope}
            options={[
              { value: "own", label: t("journal.ownLessons") },
              { value: "school", label: t("journal.schoolLessons") },
            ]}
          />
        )}
        {filters && (filters.schoolScope || filters.groups.length > 1 || filters.group) && (
          <Select
            aria-label={t("copy.classGroup")}
            searchable
            value={filters.group}
            onValueChange={filters.onGroup}
          >
            {!filters.schoolScope && <option value="">{t("journal.allOwnGroups")}</option>}
            {filters.groups.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </Select>
        )}
        {filters && (filters.total > 0 || filters.unfinishedOnly) && (
          <ChoiceGroup
            label={t("copy.dailyRecordStatus")}
            value={filters.unfinishedOnly ? "open" : "all"}
            onChange={filters.onStatus}
            variant="filter"
            layout="grid"
            options={[
              { value: "all", label: t("journal.allShort", { count: filters.total }) },
              {
                value: "open",
                label: t("journal.unsigned", { count: filters.total - filters.completed }),
              },
            ]}
          />
        )}
      </div>
    </>
  );
}
