import { type ComponentProps, type ReactNode, useState } from "react";

import { useDiscardChanges } from "../../hooks/useDiscardChanges";
import { TaskPage } from "../../ui/layout/TaskPage";
import { Dialog } from "../../ui/overlays/Dialog";
import { RecordForm } from "./RecordForm";

type Props = Omit<ComponentProps<typeof RecordForm>, "onCancel"> & {
  title: string;
  description?: string;
  onClose: () => void;
  children?: ReactNode;
  busy?: boolean;
  placeholder?: ReactNode;
  operation?: "record" | "action";
};

// novy zaznam a rozsahly formular otevri na strance. kratka uprava nebo
// jednorazova akce nad existujicim zaznamem zustava v dialogu.
export function RecordDialog({
  title,
  description,
  onClose,
  onSave,
  children,
  busy = false,
  placeholder,
  operation = "record",
  ...props
}: Props) {
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState(false);
  const close = useDiscardChanges(dirty, pending || busy, onClose);
  const content = placeholder ?? (
    <>
      <RecordForm
        {...props}
        onDirtyChange={setDirty}
        onCancel={close}
        onSave={async (body) => {
          setPending(true);
          try {
            return await onSave(body);
          } finally {
            setPending(false);
          }
        }}
      />
      {children}
    </>
  );
  const frame = { title, description, onClose: close, busy: pending || busy };
  if ((!props.editing && operation === "record") || props.fields.length > 6) {
    return <TaskPage {...frame}>{content}</TaskPage>;
  }
  return (
    <Dialog
      open
      {...frame}
      dismissOnBackdrop
      showCancel={!!placeholder}
      size={props.fields.length <= 3 ? "compact" : "standard"}
    >
      {content}
    </Dialog>
  );
}
