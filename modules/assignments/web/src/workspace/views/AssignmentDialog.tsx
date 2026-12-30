import type { ReactNode } from "react";

import { Dialog, useFormNavigation } from "@bod/core";

// Zavření celého detailu respektuje i rozepsané vnořené formuláře.
export function AssignmentDialog({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const navigate = useFormNavigation();
  return (
    <Dialog
      open
      showCancel
      size={wide ? "workspace" : "wide"}
      title={title}
      onClose={() => navigate(onClose)}
    >
      {children}
    </Dialog>
  );
}
