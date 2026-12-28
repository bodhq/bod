import type { ReactNode } from "react";

import { Stack } from "./Flow";

// pro souvisejici vysvetleni bez akci. kratke dvojice hodnot patri do DetailList.
export function InfoSection({
  title,
  icon,
  items,
}: {
  title: string;
  icon: ReactNode;
  items: { key: string; label?: string; content: ReactNode }[];
}) {
  if (!items.length) return null;
  return (
    <section className="ui-stack" data-spacing="related">
      <h3 className="flex items-center gap-(--bod-space-2) font-semibold">
        <span aria-hidden="true" className="shrink-0 text-muted-foreground">
          {icon}
        </span>
        {title}
      </h3>
      <ul className="ui-info-list">
        {items.map(({ key, label, content }) => (
          <li key={key}>
            <Stack spacing="label">
              {label && <h4 className="font-semibold">{label}</h4>}
              <div className="text-muted-foreground leading-(--leading-copy)">{content}</div>
            </Stack>
          </li>
        ))}
      </ul>
    </section>
  );
}
