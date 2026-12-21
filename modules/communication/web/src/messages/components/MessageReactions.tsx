import type { MessageView } from "@bod/api-client";
import type { useMessageActions } from "../api";

import {
  ActionMenu,
  EmojiPicker,
  NavigationButton,
  Popover,
  ReactionButton,
  useTranslation,
} from "@bod/core";
import { SmilePlus } from "lucide-react";
import { useRef } from "react";

const direct = ["👍", "❤️"];
const shortcuts = [...direct, "😂", "🎉", "👀"];

export function useMessageReactions(
  message: MessageView,
  actions: ReturnType<typeof useMessageActions>,
) {
  const { t } = useTranslation("communication");
  const trigger = useRef<HTMLButtonElement>(null);
  const confirmed = message.reactions ?? [];
  const requested = actions.variables?.body.emoji;
  const pending = actions.isPending && typeof requested === "string" ? requested : undefined;
  // pri obnoveni zprav mohl server uz nasi zmenu zapocitat
  const adding = actions.variables?.body.active === true;
  const known = confirmed.find((item) => item.emoji === pending);
  const reactions =
    !pending || !!known?.mine === adding
      ? confirmed
      : known
        ? confirmed
            .map((item) =>
              item === known
                ? { ...item, mine: adding, count: item.count + (adding ? 1 : -1) }
                : item,
            )
            .filter((item) => item.count > 0)
        : [...confirmed, { emoji: pending, mine: true, count: 1 }];
  const mine = reactions.filter((item) => item.mine).map((item) => item.emoji);
  const select = (emoji: string) => {
    if (actions.isPending) return;
    void actions.react(message, { emoji, active: !mine.includes(emoji) }).catch(() => {});
  };
  return {
    trigger,
    reactions,
    mine,
    pending,
    requested: actions.isError ? undefined : requested,
    select,
    button(emoji: string, count?: number) {
      const active = mine.includes(emoji);
      return {
        emoji,
        count,
        active,
        label: t(active ? "removeReaction" : "reactWith", { emoji }),
        "aria-busy": pending === emoji,
        "aria-disabled": actions.isPending || undefined,
        onClick: () => {
          if (actions.isPending) return;
          if (active && count === 1) trigger.current?.focus({ preventScroll: true });
          select(emoji);
        },
      };
    },
  };
}

type Controls = ReturnType<typeof useMessageReactions>;

export function ReactionTools({
  controls,
  onChoose,
}: {
  controls: Controls;
  onChoose?: () => void;
}) {
  const { t } = useTranslation("communication");
  return (
    <>
      {direct.map((emoji) => {
        const button = controls.button(emoji);
        return (
          <ReactionButton
            key={emoji}
            className={onChoose ? undefined : "communication-reaction-shortcut"}
            {...button}
            onClick={() => {
              if (controls.pending) return;
              button.onClick();
              onChoose?.();
            }}
          />
        );
      })}
      <Popover
        lazy
        size="compact"
        align="end"
        triggerRef={onChoose ? undefined : controls.trigger}
        label={t("reactions")}
        trigger={(props) => (
          <NavigationButton
            {...props}
            className={onChoose ? undefined : "communication-add-reaction"}
            aria-label={t("addReaction")}
            title={t("addReaction")}
            aria-busy={!!controls.pending}
          >
            <SmilePlus size={18} />
          </NavigationButton>
        )}
      >
        {(close) => {
          const choose = (emoji: string) => {
            if (controls.pending) return;
            close();
            controls.select(emoji);
            onChoose?.();
          };
          return (
            <div className="ui-reaction-chooser">
              <ActionMenu
                className="ui-reaction-picker"
                orientation="horizontal"
                label={t("reactions")}
              >
                {shortcuts.map((emoji) => (
                  <ReactionButton
                    key={emoji}
                    {...controls.button(emoji)}
                    onClick={() => choose(emoji)}
                  />
                ))}
              </ActionMenu>
              <section className="ui-reaction-library" aria-label={t("allEmoji")}>
                <EmojiPicker
                  autoFocus={false}
                  disabled={!!controls.pending}
                  selected={controls.mine}
                  onSelect={choose}
                />
              </section>
            </div>
          );
        }}
      </Popover>
    </>
  );
}

export function MessageReactions({
  controls,
  canWrite,
}: {
  controls: Controls;
  canWrite: boolean;
}) {
  const { t } = useTranslation("communication");
  if (!controls.reactions.length) return null;
  return (
    <ActionMenu className="communication-reactions" orientation="horizontal" label={t("reactions")}>
      {controls.reactions.map(({ emoji, count }) => (
        <ReactionButton
          key={emoji}
          {...controls.button(emoji, count)}
          animateOnMount={controls.requested === emoji}
          disabled={!canWrite}
        />
      ))}
    </ActionMenu>
  );
}
