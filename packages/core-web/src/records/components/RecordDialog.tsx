import { type ComponentProps, type ReactNode, useState } from "react";

import { useDiscardChanges } from "../../hooks/useDiscardChanges";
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

// pro jeden zaznam zustava seznam pod dialogem. pocet poli meni jen sirku.
// samostatnou plochu vyhrad pruvodcum a hromadne praci.
export function RecordDialog({
  title,
  description,
  onClose,
  onSave,
  children,
  busy = false,
  placeholder,
  operation: _operation,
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
  return (
    <Dialog
      open
      {...frame}
      dismissOnBackdrop
      showCancel={!!placeholder}
      contentKey={placeholder ? "placeholder" : "form"}
      size={props.fields.length <= 3 ? "compact" : props.fields.length <= 6 ? "standard" : "wide"}
    >
      {content}
    </Dialog>
  );
}
