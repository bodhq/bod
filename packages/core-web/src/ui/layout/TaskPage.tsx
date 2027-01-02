import type { ReactNode } from "react";

import { Dialog } from "../overlays/Dialog";

type TaskProps = {
  open?: boolean;
  title: string;
  description?: string;
  busy?: boolean;
  onClose: () => void;
  contentKey?: string | number;
  children: ReactNode;
};

// Vícekrokové úlohy sdílejí dialog, původní agenda zůstává připojená.
export function TaskPage({ open = true, ...props }: TaskProps) {
  return <Dialog showCancel {...props} open={open} size="workspace" initialFocus="title" />;
}
