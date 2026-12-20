import type { RefObject } from "react";
import type { EntityKind, ScopeModel } from "../entities";

import {
  ChoiceGroup,
  Input,
  NavigationButton,
  Popover,
  SelectionButton,
  useTranslation,
} from "@bod/core";
import {
  ChevronDown,
  DoorOpen,
  Presentation,
  School,
  Search,
  Star,
  UsersRound,
} from "lucide-react";
import { useState } from "react";

import { normalize } from "../entities";

const entityIcons = { class: School, group: UsersRound, teacher: Presentation, room: DoorOpen };

export function SchedulePicker({
  model,
  button,
}: {
  model: ScopeModel;
  button: RefObject<HTMLDivElement | null>;
}) {
  const { t } = useTranslation("timetable");
  const { selected } = model;
  const Icon = selected ? entityIcons[selected.kind] : Search;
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
            <Icon size={16} aria-hidden="true" />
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
  const [kind, setKind] = useState<EntityKind | "all">("all");
  const match = normalize(term.trim());
  const { options, scope, saved, recent, toggle, choose } = model;
  const groups = ["saved", "recent", "class", "group", "teacher", "room"] as const;
  const kinds = [...new Set(options.map((item) => item.kind))];
  const visible = options.filter(
    (item) => (kind === "all" || kind === item.kind) && normalize(item.label).includes(match),
  );
  return (
    <fieldset
      aria-label={t("board.scope")}
      className="ui-stack gap-2"
      onKeyDown={(event) => {
        if (event.target instanceof HTMLInputElement && event.target.type === "radio") return;
        if (!["ArrowUp", "ArrowDown", "Enter"].includes(event.key)) return;
        const items = Array.from(
          event.currentTarget.querySelectorAll<HTMLButtonElement>("[data-entity]"),
        );
        if (!items.length) return;
        const input = event.currentTarget.querySelector<HTMLInputElement>('input[type="search"]');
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
      <div className="schedule-lookup ui-stack gap-1">
        <Input
          type="search"
          aria-label={t("board.search")}
          placeholder={t("board.any")}
          value={term}
          onChange={(event) => set(event.target.value)}
        />
        {kinds.length > 1 && (
          <ChoiceGroup<EntityKind | "all">
            variant="filter"
            layout="wrap"
            label={t("board.scope")}
            value={kind}
            onChange={setKind}
            options={[
              { value: "all", label: t("board.allScopes") },
              ...kinds.map((value) => ({ value, label: t(`board.${value}`) })),
            ]}
          />
        )}
      </div>
      {!visible.length && <p role="status">{t("board.missing")}</p>}
      {groups.map((key) => {
        const items = visible.filter(
          (item) =>
            (match || kind !== "all"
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
            {kind === "all" && <h3 className="text-sm font-semibold">{t(`board.${key}`)}</h3>}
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
