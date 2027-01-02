import type { ReactNode } from "react";

// pro telo jedne zpravy v konverzaci, pro systemovou chybu pouzij ErrorState.
export function MessageBubble({
  children,
  actions,
  emojiCount,
  own = false,
  joinedBefore = false,
  joinedAfter = false,
  fullWidth = false,
  variant = "bubble",
}: {
  children: ReactNode;
  actions?: ReactNode;
  emojiCount?: number;
  own?: boolean;
  joinedBefore?: boolean;
  joinedAfter?: boolean;
  fullWidth?: boolean;
  variant?: "bubble" | "plain";
}) {
  const presentation = variant === "bubble" && emojiCount ? "emoji" : variant;
  const bubble = (
    <div
      className="ui-message-bubble"
      data-own={own}
      data-variant={presentation}
      data-emoji-count={presentation === "emoji" ? emojiCount : undefined}
      data-full-width={fullWidth || undefined}
      data-joined-before={(presentation === "bubble" && joinedBefore) || undefined}
      data-joined-after={(presentation === "bubble" && joinedAfter) || undefined}
    >
      {children}
    </div>
  );
  if (!actions) return bubble;
  return (
    <div className="ui-message-line" data-own={own}>
      {bubble}
      {actions}
    </div>
  );
}
