import type { ReactNode } from "react";

import { CircleCheck, Info, LockKeyhole } from "lucide-react";

import { SupportingText } from "../layout/Flow";

const icons = { locked: LockKeyhole, ready: CircleCheck, info: Info };

// trvaly stav dej jednou pred obsah, ktereho se tyka, za navigaci nebo nadpis.
// pro neuspesny pozadavek pouzij ErrorState, pro kratke potvrzeni toast.
export function InlineNotice({
  kind = "info",
  title,
  description,
  actions,
}: {
  kind?: keyof typeof icons;
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  const Icon = icons[kind];
  return (
    <div role="note" className="ui-inline-notice" data-kind={kind}>
      <div className="ui-inline-notice-copy">
        <Icon aria-hidden="true" />
        <strong>{title}</strong>
        <SupportingText>{description}</SupportingText>
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}
