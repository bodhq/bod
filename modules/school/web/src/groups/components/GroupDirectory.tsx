import type { usePlanningGroups } from "../hooks/usePlanningGroups";

import {
  ChoiceGroup,
  ClearFiltersButton,
  EmptyState,
  Input,
  MoreRows,
  PAGE_SIZE,
  PaneItem,
  SelectionList,
  textMatcher,
  useTranslation,
  ValueText,
} from "@bod/core";
import { School, UsersRound } from "lucide-react";
import { useRef, useState } from "react";

export function GroupDirectory({
  entries,
  selected,
  onSelect,
}: {
  entries: ReturnType<typeof usePlanningGroups>["directory"];
  selected: string;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation("school");
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("all");
  const [offset, setOffset] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const matches = textMatcher(search, "words");
  const visible = entries.filter(
    (item) =>
      (kind === "all" || item.wholeClass === (kind === "class")) &&
      matches([item.name, item.source].join(" ")),
  );
  return (
    <>
      <div className="ui-pane-filters">
        <Input
          type="search"
          data-pane-focus
          aria-label={t("groups.find")}
          placeholder={t("groups.find")}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setOffset(0);
          }}
        />
        <ChoiceGroup
          variant="filter"
          layout="grid"
          label={t("groups.kind")}
          value={kind}
          onChange={(value) => {
            setKind(value);
            setOffset(0);
          }}
          options={[
            { value: "all", label: t("groups.any") },
            { value: "class", label: t("groups.classes") },
            { value: "custom", label: t("groups.custom") },
          ]}
        />
      </div>
      {visible.length ? (
        <>
          <SelectionList ref={list} aria-label={t("groups.all")}>
            {visible.slice(0, offset + PAGE_SIZE).map((item) => {
              const Icon = item.wholeClass ? School : UsersRound;
              return (
                <PaneItem
                  key={item.id}
                  title={item.name}
                  leading={<Icon size={16} aria-hidden="true" />}
                  trailing={
                    <ValueText>
                      {item.count === undefined
                        ? t("groups.unknown")
                        : t("groups.studentsCount", { count: item.count })}
                    </ValueText>
                  }
                  selected={selected === item.id}
                  onSelect={() => onSelect(item.id)}
                >
                  {!item.wholeClass &&
                    item.label !== item.name &&
                    !item.name.startsWith(`${item.source} `) && (
                      <ValueText>{item.source}</ValueText>
                    )}
                </PaneItem>
              );
            })}
          </SelectionList>
          <MoreRows
            listRef={list}
            offset={offset}
            total={visible.length}
            pageSize={PAGE_SIZE}
            onChange={setOffset}
          />
        </>
      ) : (
        <EmptyState
          title={t("groups.noResults")}
          action={
            (search || kind !== "all") && (
              <ClearFiltersButton
                onClick={() => {
                  setSearch("");
                  setKind("all");
                  setOffset(0);
                }}
              >
                {t("selection.clearFilters")}
              </ClearFiltersButton>
            )
          }
        />
      )}
    </>
  );
}
