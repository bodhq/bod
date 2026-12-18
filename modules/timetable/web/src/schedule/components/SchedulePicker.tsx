import type { RefObject } from "react";
import type { ScopeModel } from "../entities";

import { Input, NavigationButton, Popover, SelectionButton, useTranslation } from "@bod/core";
import { ChevronDown, Search, Star } from "lucide-react";
import { useState } from "react";

import { normalize } from "../entities";

export function SchedulePicker({
  model,
  button,
}: {
  model: ScopeModel;
  button: RefObject<HTMLDivElement | null>;
}) {
  const { t } = useTranslation("timetable");
  const { selected } = model;
  return (
    <div ref={button} className="schedule-picker">
      <Popover
        className="schedule-options"
        lazy
        label={t("board.scope")}
        trigger={(props) => (
          <NavigationButton
            {...props}
            aria-label={selected?.label ?? t("board.scope")}
            title={t("board.search")}
            aria-keyshortcuts="Alt+S"
            size="default"
          >
            <Search size={16} />
            <span className="schedule-label">
              <span>{selected?.label ?? t("board.scope")}</span>
              <span>{selected?.name ?? t("board.scope")}</span>
            </span>
            <ChevronDown size={16} />
          </NavigationButton>
        )}
      >
        {(close) => <EntityList model={model} close={close} />}
      </Popover>
    </div>
  );
}
function EntityList({ model, close }: { model: ScopeModel; close: () => void }) {
  const { t } = useTranslation("timetable");
  const [term, set] = useState("");
  const match = normalize(term);
  const { options, scope, saved, recent, toggle, choose } = model;
  const groups = ["saved", "recent", "class", "group", "teacher", "room"] as const;
  const visible = options.filter((item) => normalize(item.label).includes(match));
  return (
    <fieldset
      aria-label={t("board.scope")}
      className="ui-stack gap-2"
      onKeyDown={(event) => {
        if (!["ArrowUp", "ArrowDown", "Enter"].includes(event.key)) return;
        const items = Array.from(
          event.currentTarget.querySelectorAll<HTMLButtonElement>("[data-entity]"),
        );
        if (!items.length) return;
        const input = event.currentTarget.querySelector("input");
        if (event.key === "Enter") {
          if (event.target === input) {
            event.preventDefault();
            items[0]?.click();
          }
          return;
        }
        event.preventDefault();
        const next =
          items.indexOf(event.target as HTMLButtonElement) + (event.key === "ArrowDown" ? 1 : -1);
        if (next < 0 && event.target !== input) input?.focus();
        else items[next < 0 ? items.length - 1 : next % items.length]?.focus();
      }}
    >
      <Input
        type="search"
        aria-label={t("board.search")}
        placeholder={t("board.any")}
        value={term}
        onChange={(event) => set(event.target.value)}
      />
      {!visible.length && <p role="status">{t("board.missing")}</p>}
      {groups.map((key) => {
        const items = visible.filter(
          (item) =>
            (match
              ? item.kind
              : saved.includes(item.id)
                ? "saved"
                : recent.includes(item.id)
                  ? "recent"
                  : item.kind) === key,
        );
        if (!items.length) return null;
        if (key === "recent") items.sort((a, b) => recent.indexOf(a.id) - recent.indexOf(b.id));
        return (
          <section key={key} className="ui-stack gap-1">
            <h3 className="text-sm font-semibold">{t(`board.${key}`)}</h3>
            {items.map((item) => {
              const favorite = saved.includes(item.id);
              return (
                <div key={item.id} className="schedule-option">
                  <SelectionButton
                    data-entity={item.id}
                    variant="row"
                    selected={scope === item.id}
                    aria-label={item.label}
                    onClick={() => {
                      choose(item);
                      close();
                    }}
                  >
                    {key === "recent" || key === "saved" ? item.label : item.name}
                  </SelectionButton>
                  <NavigationButton
                    aria-label={t(favorite ? "board.unsave" : "board.save", { name: item.name })}
                    aria-pressed={favorite}
                    onClick={() => toggle(item.id)}
                  >
                    <Star size={16} fill={favorite ? "currentColor" : "none"} />
                  </NavigationButton>
                </div>
              );
            })}
          </section>
        );
      })}
    </fieldset>
  );
}
