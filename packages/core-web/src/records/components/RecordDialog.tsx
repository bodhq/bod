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
};

export function RecordDialog({
  title,
  description,
  onClose,
  onSave,
  children,
  busy = false,
  placeholder,
  ...props
}: Props) {
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState(false);
  const close = useDiscardChanges(dirty, pending || busy, onClose);
  return (
    <Dialog
      open
      onClose={close}
      title={title}
      description={description}
      busy={pending || busy}
      showCancel={!!placeholder}
      size={props.fields.length <= 3 ? "compact" : "standard"}
    >
      {placeholder ?? (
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
      )}
    </Dialog>
  );
}
