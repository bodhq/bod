import type { PageCommand } from "../../ui/navigation/commands";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { createStore, useStore } from "zustand";

import { useAuthStore, useAuthUser } from "../../auth/store";
import { usePathname, useSearchParams } from "../../routing";

export function useShellCommands() {
  const user = useAuthUser();
  const version = useAuthStore((state) => state.sessionVersion);
  const pathname = usePathname();
  const params = useSearchParams();
  const [open, setOpen] = useState(false);
  const [registry] = useState(() =>
    createStore<Record<string, readonly PageCommand[]>>(() => ({})),
  );
  const sources = useStore(registry, (state) => (open ? state : null));
  const register = useCallback(
    (key: string, commands: readonly PageCommand[]) => {
      registry.setState({ [key]: commands });
      return () =>
        registry.setState((current) => {
          const next = { ...current };
          delete next[key];
          return next;
        }, true);
    },
    [registry],
  );
  const enabled = !!user && !user.must_change_password;
  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: po zmene relace nebo stranky zavrit i otevrenou nabidku
  useLayoutEffect(() => setOpen(false), [version, pathname, params]);
  useEffect(() => {
    if (!enabled) return;
    const shortcut = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.shiftKey ||
        !(event.ctrlKey || event.metaKey) ||
        event.key.toLowerCase() !== "k"
      )
        return;
      if (document.querySelector("dialog[open]:not(.ui-command-palette)")) return;
      event.preventDefault();
      if (event.repeat) return;
      for (const popup of document.querySelectorAll<HTMLElement>(".ui-popover:popover-open")) {
        popup.hidePopover();
      }
      setOpen((value) => !value);
    };
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, [enabled]);
  return { enabled, open, close, show, register, sources, version };
}
