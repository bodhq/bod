import { type ComponentProps, type ReactNode, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { useConfirm } from "../../ui/overlays/ConfirmProvider";
import { Dialog } from "../../ui/overlays/Dialog";
import { RecordForm } from "./RecordForm";

type Props = Omit<ComponentProps<typeof RecordForm>, "onCancel"> & {
  title: string;
  description?: string;
  onClose: () => void;
  children?: ReactNode;
  busy?: boolean;
};

export function RecordDialog({
  title,
  description,
  onClose,
  onSave,
  children,
  busy = false,
  ...props
}: Props) {
  const { t } = useTranslation();
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState(false);
  const confirm = useConfirm();
  const close = () => {
    if (pending || busy) return;
    if (!dirty) {
      onClose();
      return;
    }
    confirm({
      title: t("records.discardTitle"),
      description: t("records.discardDescription"),
      confirmLabel: t("records.discardAction"),
      destructive: true,
      onConfirm: onClose,
    });
  };
  return (
    <Dialog
      open
      onClose={close}
      title={title}
      description={description}
      busy={pending || busy}
      size={props.fields.length <= 3 ? "compact" : "standard"}
    >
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
    </Dialog>
  );
}
