import type { ReactNode } from "react";

export function MessageBubble({
  children,
  own = false,
  variant = "bubble",
}: {
  children: ReactNode;
  own?: boolean;
  variant?: "bubble" | "plain";
}) {
  return (
    <div className="ui-message-bubble" data-own={own} data-variant={variant}>
      {children}
    </div>
  );
}
