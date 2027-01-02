import type { RefObject } from "react";
import type { EntityKind, ScopeModel } from "../entities";

import {
  ChoiceGroup,
  Input,
  NavigationButton,
  observeScrollEdges,
  Popover,
  SelectionButton,
  textMatcher,
  useTranslation,
} from "@bod/core";
import { Check, DoorOpen, Presentation, School, Search, Star, UsersRound } from "lucide-react";
import { useState } from "react";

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
            menuChevron
            aria-keyshortcuts="Alt+S"
            size="default"
          >
            <Icon size={18} aria-hidden="true" />
            <span className="schedule-label">
              <span>{selected?.label ?? t("board.scope")}</span>
              <span>{selected?.name ?? t("board.scope")}</span>
            </span>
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
  const [category, setCategory] = useState<EntityKind | "all">("all");
  const matches = textMatcher(term, "words");
  const { options, scope, saved, recent, toggle, choose } = model;
  const groups = ["saved", "recent", "class", "group", "teacher", "room"] as const;
  const kinds = [...new Set(options.map((item) => item.kind))];
  const kind = category !== "all" && kinds.includes(category) ? category : "all";
  const visible = options.filter(
    (item) =>
      (kind === "all" || kind === item.kind) && matches(t(`board.${item.kind}`), item.label),
  );
  return (
    <fieldset
      aria-label={t("board.scope")}
      className="ui-stack"
      data-spacing="related"
      onKeyDown={(event) => {
        if (
          event.nativeEvent.isComposing ||
          (event.target instanceof HTMLInputElement && event.target.type === "radio")
        )
          return;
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
      <div className="schedule-lookup">
        <Input
          type="search"
          searchVariant="results"
          aria-label={t("board.search")}
          placeholder={t("board.any")}
          value={term}
          onChange={(event) => set(event.target.value)}
        />
        {kinds.length > 1 && (
          <ChoiceGroup<EntityKind | "all">
            variant="categories"
            label={t("board.scope")}
            value={kind}
            onChange={setCategory}
            options={[
              { value: "all", label: t("board.allScopes") },
              ...kinds.map((value) => ({ value, label: t(`board.${value}`) })),
            ]}
          />
        )}
      </div>
      <div
        ref={observeScrollEdges}
        className="schedule-results ui-stack"
        data-spacing="label"
        key={kind}
      >
        {!visible.length && <p role="status">{t("board.missing")}</p>}
        {groups.map((key) => {
          const items = visible.filter(
            (item) =>
              (term.trim() || kind !== "all"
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
            <section key={key} className="ui-stack" data-spacing="label">
              {kind === "all" && (
                <h3 className="ui-option-heading">
                  {t(`board.${key}`)}
                  <span aria-hidden="true">{items.length}</span>
                </h3>
              )}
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
                      <span>{key === "recent" || key === "saved" ? item.label : item.name}</span>
                      {scope === item.id && <Check size={16} aria-hidden="true" />}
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
      </div>
    </fieldset>
  );
}
