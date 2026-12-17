import type { PageCommand } from "../navigation/commands";

import { Autocomplete } from "@base-ui/react/autocomplete";
import { ArrowRight, CornerDownLeft, Search } from "lucide-react";
import { useId, useLayoutEffect, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { LoadingState } from "../feedback/LoadingState";
import { Link } from "../navigation/Link";
import { Dialog } from "./Dialog";

export interface CommandGroup {
  title: string;
  items: PageCommand[];
}

export function CommandPalette({
  groups,
  pending,
  matches,
  open,
  onClose,
}: {
  groups: CommandGroup[];
  pending: boolean;
  matches: (title: string, query: string) => boolean;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const hint = useId();
  const [query, setQuery] = useState("");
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
        filter={(item, query) => matches(item.title, query)}
      >
        <Autocomplete.InputGroup className="ui-command-search">
          <Search size={18} aria-hidden="true" />
          <Autocomplete.Input
            className="ui-control"
            data-initial-focus
            placeholder={t("palette.open")}
            aria-label={t("palette.input")}
            aria-describedby={hint}
            autoComplete="off"
            spellCheck={false}
          />
        </Autocomplete.InputGroup>
        <span className="sr-only" id={hint}>
          {t("palette.keys")}
        </span>
        {pending ? (
          <LoadingState layout="inline" />
        ) : (
          <Autocomplete.Empty className="ui-command-empty">{t("palette.empty")}</Autocomplete.Empty>
        )}
        <Autocomplete.List className="ui-command-results">
          {(group: CommandGroup) => (
            <Autocomplete.Group key={group.title} items={group.items} className="ui-selection-list">
              <Autocomplete.GroupLabel className="ui-command-heading">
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
    </Dialog>
  );
}
