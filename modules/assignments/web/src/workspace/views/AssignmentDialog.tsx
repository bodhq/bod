import type { ReactNode } from "react";

import { Dialog, useFormNavigation } from "@bod/core";

// Zavření celého detailu respektuje i rozepsané vnořené formuláře.
export function AssignmentDialog({
  title,
  onClose,
  children,
  contentKey,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  contentKey?: string;
  wide?: boolean;
}) {
  const navigate = useFormNavigation();
  return (
    <Dialog
      open
      showCancel
      contentKey={contentKey}
      size={wide ? "workspace" : "wide"}
      title={title}
      onClose={() => navigate(onClose)}
    >
      {children}
    </Dialog>
  );
}
