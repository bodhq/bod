import type { RoomDistanceModelsCreate, RoomDistanceModelsRead } from "@bod/api-client/types.gen";

import {
  Dialog,
  ErrorState,
  FormActions,
  Input,
  i18n as moduleI18n,
  Textarea,
  useConfirm,
  useTranslation as useModuleTranslation,
  useUnsavedChanges,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";

import { roomLimits } from "../../workspace/limits";

export function DistanceModelDialog({
  initial,
  onSave,
  onClose,
}: {
  initial: RoomDistanceModelsRead;
  onSave: (id: string, body: RoomDistanceModelsCreate) => Promise<unknown>;
  onClose: () => void;
}) {
  useModuleTranslation("rooms");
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
        title: moduleI18n.t("rooms:copy.discardSettingsChanges"),
        description: moduleI18n.t("rooms:copy.theNameAndDescriptionHaveNotBeen"),
        confirmLabel: moduleI18n.t("rooms:copy.discardChanges"),
        destructive: true,
        onConfirm: onClose,
      });
    else onClose();
  };
  return (
    <Dialog
      open
      title={moduleI18n.t("rooms:copy.renameTransferSettings")}
      description={moduleI18n.t("rooms:copy.thisNameIsShownDuringTimetablePreparation")}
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
          label={moduleI18n.t("rooms:copy.nameThisSetup")}
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          maxLength={roomLimits.modelName}
          autoFocus
          disabled={save.isPending}
          placeholder={moduleI18n.t("rooms:copy.forExampleSchoolTransfers")}
        />
        <Textarea
          label={moduleI18n.t("rooms:copy.description")}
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
          submitLabel={moduleI18n.t("rooms:copy.saveName")}
        />
      </form>
    </Dialog>
  );
}
