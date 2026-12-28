import type { ReactNode, RefObject } from "react";

import {
  Input,
  NavigationButton,
  observeScrollEdges,
  Panel,
  PanelHeader,
  useTranslation,
} from "@bod/core";
import { Search } from "lucide-react";

// pro hlavni seznam chatu a tymu. hledani ve zpravach otevira samostatny detail.
export function DirectoryPane({
  title,
  actions,
  label,
  placeholder,
  query,
  onInput,
  onSearch,
  ready,
  maxLength,
  list,
  children,
}: {
  title: ReactNode;
  actions: ReactNode;
  label: string;
  placeholder: string;
  query: string;
  onInput: (value: string) => void;
  onSearch?: (value: string) => void;
  ready: boolean;
  maxLength?: number;
  list: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}) {
  const { t } = useTranslation("communication");
  const term = query.trim();
  return (
    <Panel surface="plain" padded={false} className="communication-directory">
      <div ref={observeScrollEdges} className="communication-directory-body">
        <PanelHeader title={title} actions={actions} actionLayout="fixed" />
        <form
          className="communication-inbox-search ui-pane-filters"
          aria-label={label}
          onSubmit={(event) => {
            event.preventDefault();
            onSearch?.(term);
          }}
        >
          <Input
            data-pane-trigger=""
            type="search"
            maxLength={maxLength}
            enterKeyHint="search"
            aria-label={label}
            placeholder={placeholder}
            value={query}
            onChange={(event) => onInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Escape" && query) {
                event.preventDefault();
                onInput("");
              }
              if (event.key === "ArrowDown" && ready) {
                const first = list.current?.querySelector<HTMLButtonElement>(
                  ".ui-selection:enabled,button[data-disclosure]:enabled",
                );
                if (first) {
                  event.preventDefault();
                  first.focus();
                }
              }
            }}
          />
          {onSearch && term && (
            <NavigationButton
              size="default"
              data-pane-trigger=""
              aria-label={t("searchMessages")}
              onClick={() => onSearch(term)}
            >
              <Search size={16} />
              {t("workspace.searchAll")}
            </NavigationButton>
          )}
        </form>
        <div className="communication-conversations" ref={list}>
          {children}
        </div>
      </div>
    </Panel>
  );
}
