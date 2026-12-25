import type { MessageView } from "@bod/api-client";
import type { useMessageActions } from "../api";

import {
  ActionMenu,
  NavigationButton,
  Popover,
  ReactionButton,
  ReactionPicker,
  useTranslation,
} from "@bod/core";
import { SmilePlus } from "lucide-react";
import { useRef, useState } from "react";

const shortcuts = ["👍", "❤️", "😂", "🎉", "👀"];

export function useMessageReactions(
  message: MessageView,
  actions: ReturnType<typeof useMessageActions>,
) {
  const { t } = useTranslation("communication");
  const trigger = useRef<HTMLButtonElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);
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
    menuTrigger,
    reactions,
    mine,
    pending,
    busy: actions.isPending,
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
          if (active && count === 1) {
            const target = trigger.current?.getClientRects().length ? trigger : menuTrigger;
            target.current?.focus({ preventScroll: true });
          }
          select(emoji);
        },
      };
    },
  };
}

type Controls = ReturnType<typeof useMessageReactions>;

function MessageReactionPicker({ controls, close }: { controls: Controls; close: () => void }) {
  const { t } = useTranslation("communication");
  // behem vyberu ani pri zavirani se emoji nesmi preskupit pod kurzorem
  const [quick] = useState(() => {
    const existing = controls.reactions.map(({ emoji }) => emoji);
    return [...new Set([...existing, ...shortcuts])].slice(0, shortcuts.length);
  });
  const choose = (emoji: string) => {
    if (controls.busy) return;
    close();
    controls.select(emoji);
  };
  return (
    <ReactionPicker
      label={t("reactions")}
      moreLabel={t("allEmoji")}
      disabled={controls.busy}
      selected={controls.mine}
      onSelect={choose}
    >
      {quick.map((emoji) => (
        <ReactionButton key={emoji} {...controls.button(emoji)} onClick={() => choose(emoji)} />
      ))}
    </ReactionPicker>
  );
}

export function ReactionTools({
  controls,
  onChoose,
}: {
  controls: Controls;
  onChoose?: () => void;
}) {
  const { t } = useTranslation("communication");
  if (onChoose) return <MessageReactionPicker controls={controls} close={onChoose} />;
  return (
    <Popover
      lazy
      size="compact"
      align="center"
      preferMoreSpace
      className="ui-reaction-popover"
      triggerRef={controls.trigger}
      label={t("reactions")}
      trigger={(props) => (
        <NavigationButton
          {...props}
          className="communication-add-reaction"
          aria-label={t("addReaction")}
          title={t("addReaction")}
          aria-busy={!!controls.pending}
        >
          <SmilePlus size={18} />
        </NavigationButton>
      )}
    >
      {(close) => <MessageReactionPicker controls={controls} close={close} />}
    </Popover>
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
          animateOnMount={controls.pending === emoji}
          disabled={!canWrite}
        />
      ))}
    </ActionMenu>
  );
}
