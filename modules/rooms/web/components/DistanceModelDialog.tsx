import type { RoomDistanceModelsCreate, RoomDistanceModelsRead } from "@bod/api-client/types.gen";

import {
  Dialog,
  ErrorState,
  FormActions,
  Input,
  Textarea,
  useConfirm,
  useUnsavedChanges,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";

export function DistanceModelDialog({
  initial,
  onSave,
  onClose,
}: {
  initial: RoomDistanceModelsRead;
  onSave: (id: string, body: RoomDistanceModelsCreate) => Promise<unknown>;
  onClose: () => void;
}) {
  const formId = useId();
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description ?? "");
  const confirm = useConfirm();
  const save = useMutation({
    mutationFn: () =>
      onSave(initial.id, { name: name.trim(), description: description.trim() || null }),
    onSuccess: onClose,
  });
  const dirty = name !== initial.name || description !== (initial.description ?? "");
  useUnsavedChanges(dirty && !save.isSuccess);
  const close = () => {
    if (save.isPending) return;
    if (dirty)
      confirm({
        title: "Zahodit úpravy nastavení?",
        description: "Název a popis ještě nejsou uložené.",
        confirmLabel: "Zahodit změny",
        destructive: true,
        onConfirm: onClose,
      });
    else onClose();
  };
  return (
    <Dialog
      open
      title="Přejmenovat nastavení přesunů"
      description="Tento název uvidíte při přípravě rozvrhu. Uložené přesuny zůstanou zachované."
      onClose={close}
      busy={save.isPending}
    >
      <form
        id={formId}
        className="ui-stack"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        <Input
          label="Název nastavení"
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          maxLength={100}
          autoFocus
          disabled={save.isPending}
          placeholder="Např. Přesuny ve škole"
        />
        <Textarea
          label="Popis"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          disabled={save.isPending}
        />
        {save.isError && <ErrorState error={save.error} />}
        <FormActions
          form={formId}
          dirty={dirty}
          onCancel={close}
          pending={save.isPending}
          disabled={!name.trim()}
          submitLabel="Uložit název"
        />
      </form>
    </Dialog>
  );
}
