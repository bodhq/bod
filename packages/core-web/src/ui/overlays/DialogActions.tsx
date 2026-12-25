import { createContext, type ReactNode, useContext } from "react";
import { createPortal } from "react-dom";

export const DialogActionsContext = createContext<HTMLElement | null>(null);

// pro akce uvnitr otevreneho dialogu, na strance pouzij FormActions.
export function DialogActions({ children }: { children: ReactNode }) {
  const target = useContext(DialogActionsContext);
  return target ? createPortal(children, target) : children;
}
