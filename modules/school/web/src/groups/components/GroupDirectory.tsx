import type { usePlanningGroups } from "../hooks/usePlanningGroups";

import {
  EmptyState,
  Input,
  MoreRows,
  PAGE_SIZE,
  SelectionButton,
  textMatcher,
  useTranslation,
  ValueText,
} from "@bod/core";
import { ChevronRight } from "lucide-react";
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
  const [offset, setOffset] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const matches = textMatcher(search, "words");
  const visible = entries.filter((item) => matches([item.name, item.source].join(" ")));
  return (
    <>
      <Input
        type="search"
        data-pane-focus
        label={t("groups.find")}
        value={search}
        onChange={(event) => {
          setSearch(event.target.value);
          setOffset(0);
        }}
      />
      {visible.length ? (
        <>
          <ul ref={list} className="ui-plain-list ui-selection-list" aria-label={t("groups.all")}>
            {visible.slice(0, offset + PAGE_SIZE).map((item) => (
              <li key={item.id}>
                <SelectionButton
                  variant="list"
                  data-pane-trigger
                  selected={selected === item.id}
                  onClick={() => onSelect(item.id)}
                >
                  <span className="ui-stack flex-1 text-left" data-compact="true">
                    <strong>{item.name}</strong>
                    <ValueText>
                      {[
                        item.source,
                        item.count === undefined
                          ? t("groups.unknown")
                          : t("groups.studentsCount", { count: item.count }),
                      ].join(", ")}
                    </ValueText>
                  </span>
                  <ChevronRight size={16} aria-hidden="true" />
                </SelectionButton>
              </li>
            ))}
          </ul>
          <MoreRows
            listRef={list}
            offset={offset}
            total={visible.length}
            pageSize={PAGE_SIZE}
            onChange={setOffset}
          />
        </>
      ) : (
        <EmptyState title={t("groups.noResults")} />
      )}
    </>
  );
}
