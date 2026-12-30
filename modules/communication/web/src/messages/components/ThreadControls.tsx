import {
  ActionDropdown,
  ErrorState,
  MenuAction,
  NavigationButton,
  useTranslation,
} from "@bod/core";
import { Bell, BellOff, BellRing, Check } from "lucide-react";
import { createPortal } from "react-dom";

import { type ThreadAlerts, useThreadSettings } from "../hooks/useThreadSettings";

export function ThreadControls({
  target,
  conversationId,
  rootId,
  through,
}: {
  target?: HTMLElement | null;
  conversationId: string;
  rootId: string;
  through: number;
}) {
  const { t } = useTranslation("communication");
  const { current, busy, change, refresh, error } = useThreadSettings(
    conversationId,
    rootId,
    through,
  );
  if (error) return <ErrorState error={error} onRetry={refresh} />;
  const selected: ThreadAlerts = current?.muted ? "muted" : current?.following ? "all" : "default";
  const options = {
    default: { label: t("threadDefault"), icon: Bell },
    all: { label: t("threadAll"), icon: BellRing },
    muted: { label: t("threadMuted"), icon: BellOff },
  };
  const Icon = options[selected].icon;
  const label = t("threadAlerts");
  const controls = (
    <ActionDropdown
      label={label}
      trigger={(props) => (
        <NavigationButton {...props} aria-label={label} title={label} disabled={!current || busy}>
          <Icon size={18} />
        </NavigationButton>
      )}
    >
      {(close) =>
        (Object.keys(options) as ThreadAlerts[]).map((value) => {
          const { label, icon: OptionIcon } = options[value];
          return (
            <MenuAction
              key={value}
              aria-label={label}
              aria-pressed={value === selected}
              disabled={busy}
              onClick={() => {
                close();
                if (value !== selected) change(value);
              }}
            >
              <OptionIcon size={18} />
              {label}
              {value === selected && <Check size={16} />}
            </MenuAction>
          );
        })
      }
    </ActionDropdown>
  );
  return target ? createPortal(controls, target) : null;
}
