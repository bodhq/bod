import { Autocomplete } from "@base-ui/react/autocomplete";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronRight,
  CornerDownLeft,
} from "lucide-react";
import { useCallback, useId, useLayoutEffect, useMemo, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { LoadingState } from "../feedback/LoadingState";
import { SearchControl } from "../forms/SearchControl";
import { type CommandGroup, type CommandItem, commandResults } from "../navigation/command-index";
import { Link } from "../navigation/Link";
import { NavigationButton } from "../navigation/NavigationButton";
import { observeHighlightedItem } from "../navigation/reveal";
import { Dialog } from "./Dialog";

export type { CommandGroup };

// pro hledani registrovanych cilu a prikazu, pro vyber hodnoty pouzij Select.
export function CommandPalette({
  groups,
  pending,
  open,
  onClose,
}: {
  groups: CommandGroup[];
  pending: boolean;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const hint = useId();
  const [query, setQuery] = useState("");
  const focusSearch = useCallback(
    (input: HTMLInputElement | null) => {
      if (open) input?.focus({ preventScroll: true });
    },
    [open],
  );
  const [scopeId, setScope] = useState<string>();
  const scope = groups.flatMap((group) => group.items).find((item) => item.id === scopeId);
  const results = useMemo(() => commandResults(groups, scope, query), [groups, scope, query]);
  function browse(id?: string) {
    setScope(id);
    setQuery("");
  }
  useLayoutEffect(() => {
    if (open) {
      setQuery("");
      setScope(undefined);
    }
  }, [open]);
  return (
    <Dialog
      className="ui-command-palette"
      title={t("palette.title")}
      open={open}
      onClose={onClose}
      showCancel
      initialFocus="first-control"
    >
      <Autocomplete.Root
        key={scope?.id ?? "root"}
        inline
        open
        value={query}
        onValueChange={(value, details) => {
          if (details.reason !== "item-press") setQuery(value);
        }}
        autoHighlight="always"
        items={results}
        itemToStringValue={(item) => item.title}
        filter={null}
      >
        <Autocomplete.InputGroup className="ui-command-search">
          <SearchControl variant="results">
            <Autocomplete.Input
              ref={focusSearch}
              onKeyDownCapture={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (scope && !query && (event.key === "Backspace" || event.key === "ArrowLeft")) {
                  event.preventDefault();
                  event.stopPropagation();
                  browse();
                }
              }}
              className="ui-control"
              data-initial-focus
              placeholder={scope ? t("palette.open") : t("palette.input")}
              aria-label={t("palette.input")}
              aria-describedby={hint}
              autoComplete="off"
              spellCheck={false}
            />
          </SearchControl>
        </Autocomplete.InputGroup>
        {scope && (
          <NavigationButton
            size="default"
            className="ui-command-back"
            aria-label={t("palette.backFrom", { title: scope.title })}
            onClick={() => browse()}
          >
            <ArrowLeft aria-hidden="true" />
            <span>{scope.title}</span>
          </NavigationButton>
        )}
        <span className="sr-only" id={hint}>
          {t("palette.keys")}
        </span>
        {pending ? (
          <LoadingState layout="inline" />
        ) : (
          <Autocomplete.Empty className="ui-command-empty">{t("palette.empty")}</Autocomplete.Empty>
        )}
        <Autocomplete.List ref={observeHighlightedItem} className="ui-command-results">
          {(group: CommandGroup) => (
            <Autocomplete.Group key={group.title} items={group.items} className="ui-selection-list">
              <Autocomplete.GroupLabel
                className={
                  scope &&
                  (group.title === scope.title ||
                    (group.items.length === 1 && group.items[0]?.title === group.title))
                    ? "sr-only"
                    : "ui-command-heading ui-option-heading"
                }
              >
                {group.title}
              </Autocomplete.GroupLabel>
              <Autocomplete.Collection>
                {(item: CommandItem) => {
                  const Icon = item.icon ?? ArrowRight;
                  return (
                    <Autocomplete.Item
                      key={item.id}
                      value={item}
                      render={
                        item.href && !item.sections ? (
                          <Link href={item.href} tabIndex={-1} />
                        ) : undefined
                      }
                      className="nav-link ui-command-item"
                      onClick={() => {
                        if (item.sections) {
                          browse(item.id);
                          return;
                        }
                        onClose();
                        item.run?.();
                      }}
                    >
                      <Icon size={18} aria-hidden="true" />
                      <span>{item.title}</span>
                      {item.sections ? (
                        <ChevronRight className="ui-command-chevron" size={16} aria-hidden="true" />
                      ) : (
                        <CornerDownLeft size={16} aria-hidden="true" />
                      )}
                    </Autocomplete.Item>
                  );
                }}
              </Autocomplete.Collection>
            </Autocomplete.Group>
          )}
        </Autocomplete.List>
      </Autocomplete.Root>
      <div className="ui-command-hints" aria-hidden="true">
        {scope && (
          <span>
            <kbd>
              <ArrowLeft />
            </kbd>
            {t("palette.back")}
          </span>
        )}
        <span>
          <kbd>
            <ArrowUp />
          </kbd>
          <kbd>
            <ArrowDown />
          </kbd>
          {t("palette.select")}
        </span>
        <span>
          <kbd>
            <CornerDownLeft />
          </kbd>
          {t("palette.confirm")}
        </span>
      </div>
    </Dialog>
  );
}
