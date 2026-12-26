import type { PageCommand } from "../navigation/commands";

import { Autocomplete } from "@base-ui/react/autocomplete";
import { ArrowDown, ArrowRight, ArrowUp, CornerDownLeft } from "lucide-react";
import { useId, useLayoutEffect, useMemo, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { LoadingState } from "../feedback/LoadingState";
import { SearchControl } from "../forms/SearchControl";
import { Link } from "../navigation/Link";
import { observeHighlightedItem } from "../navigation/reveal";
import { textMatcher } from "../search";
import { Dialog } from "./Dialog";

export interface CommandGroup {
  title: string;
  items: PageCommand[];
}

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
  const matches = useMemo(() => textMatcher(query, "words"), [query]);
  useLayoutEffect(() => {
    if (open) setQuery("");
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
        inline
        open
        value={query}
        onValueChange={setQuery}
        autoHighlight="always"
        items={groups}
        itemToStringValue={(item) => item.title}
        filter={(item) => matches(item.title)}
      >
        <Autocomplete.InputGroup className="ui-command-search">
          <SearchControl>
            <Autocomplete.Input
              className="ui-control"
              data-initial-focus
              placeholder={t("palette.open")}
              aria-label={t("palette.input")}
              aria-describedby={hint}
              autoComplete="off"
              spellCheck={false}
            />
          </SearchControl>
        </Autocomplete.InputGroup>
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
              <Autocomplete.GroupLabel className="ui-command-heading ui-eyebrow">
                {group.title}
              </Autocomplete.GroupLabel>
              <Autocomplete.Collection>
                {(item: PageCommand) => {
                  const Icon = item.icon ?? ArrowRight;
                  return (
                    <Autocomplete.Item
                      key={item.id}
                      value={item}
                      render={item.href ? <Link href={item.href} tabIndex={-1} /> : undefined}
                      className="nav-link ui-command-item"
                      onClick={() => {
                        onClose();
                        item.run?.();
                      }}
                    >
                      <Icon aria-hidden="true" />
                      <span>{item.title}</span>
                      <CornerDownLeft aria-hidden="true" />
                    </Autocomplete.Item>
                  );
                }}
              </Autocomplete.Collection>
            </Autocomplete.Group>
          )}
        </Autocomplete.List>
      </Autocomplete.Root>
      <div className="ui-command-hints" aria-hidden="true">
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
