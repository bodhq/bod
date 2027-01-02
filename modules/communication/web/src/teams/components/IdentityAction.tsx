import type { ChannelRead, TeamRead } from "@bod/api-client";

import { zChannelIdentity, zTeamIdentity } from "@bod/api-client/zod.gen";
import {
  Avatar,
  AvatarCropDialog,
  avatarAccept,
  Button,
  Checkbox,
  Dialog,
  ErrorState,
  FileInput,
  FormActions,
  Input,
  NavigationButton,
  Textarea,
  useDiscardChanges,
  useTranslation,
} from "@bod/core";
import { Pencil } from "lucide-react";
import { useId, useRef, useState } from "react";

import { useTeamActions } from "../api";

type Identity = { team: TeamRead; channel?: ChannelRead };

export function IdentityAction({ team, channel }: Identity) {
  const { t } = useTranslation("communication");
  const [editing, setEditing] = useState<Identity>();
  const label = t(channel ? "editChannelFor" : "editTeamFor", { name: channel?.name ?? team.name });
  if (!team.can_manage || team.archived_at) return null;
  return (
    <>
      <NavigationButton
        title={label}
        aria-label={label}
        disabled={!(channel ?? team).revision}
        onClick={() => setEditing({ team, channel })}
      >
        <Pencil size={17} />
      </NavigationButton>
      {editing && <IdentityDialog {...editing} onClose={() => setEditing(undefined)} />}
    </>
  );
}

function IdentityDialog({ team, channel, onClose }: Identity & { onClose: () => void }) {
  const { t } = useTranslation("communication");
  const actions = useTeamActions();
  const formId = useId();
  const record = channel ?? team;
  const [name, setName] = useState(record.name);
  const [description, setDescription] = useState(record.description ?? "");
  const [position, setPosition] = useState(String(channel?.position ?? 0));
  const [archived, setArchived] = useState(!!channel?.archived_at);
  const [image, setImage] = useState<string | null>(team.avatar_url ?? null);
  const [file, setFile] = useState<File>();
  const input = useRef<HTMLInputElement>(null);
  const changedImage = image !== (team.avatar_url ?? null);
  const dirty =
    name !== record.name ||
    description !== (record.description ?? "") ||
    changedImage ||
    archived !== !!channel?.archived_at ||
    position !== String(channel?.position ?? 0);
  const close = useDiscardChanges(dirty, actions.isPending, onClose);
  const schema = channel ? zChannelIdentity.shape : zTeamIdentity.shape;
  const order = zChannelIdentity.shape.position.unwrap().unwrap();
  const valid =
    dirty &&
    !!name.trim() &&
    schema.expected_revision.safeParse(record.revision).success &&
    (!channel ||
      (position !== "" &&
        Number.isInteger(Number(position)) &&
        order.safeParse(Number(position)).success));

  async function save() {
    if (!valid || actions.isPending || !record.revision) return;
    const base = {
      name: name.trim(),
      description: description.trim() || null,
      expected_revision: record.revision,
    };
    try {
      if (channel) {
        await actions.editChannel(team.id, channel.id, {
          ...base,
          position: Number(position),
          archived,
        });
      } else {
        await actions.editTeam(team.id, {
          ...base,
          avatar_action: !changedImage ? "keep" : image ? "replace" : "remove",
          image_base64: changedImage && image ? image.split(",")[1] : null,
        });
      }
      onClose();
    } catch {
      // pri chybe zustane rozpracovana uprava otevrena
    }
  }
  return (
    <Dialog
      open
      title={t(channel ? "editChannelFor" : "editTeamFor", { name: record.name })}
      size="compact"
      busy={actions.isPending}
      onClose={close}
    >
      <form
        id={formId}
        className="ui-stack"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {!channel && (
          <div className="page-actions">
            <Avatar name={name} src={image} />
            <FileInput ref={input} accept={avatarAccept} onFiles={([file]) => setFile(file)} />
            <Button
              variant="secondary"
              disabled={actions.isPending}
              onClick={() => input.current?.click()}
            >
              {t("teamPicture")}
            </Button>
            {image && (
              <Button
                variant="secondary"
                disabled={actions.isPending}
                onClick={() => setImage(null)}
              >
                {t("removePicture")}
              </Button>
            )}
          </div>
        )}
        <Input
          label={t(channel ? "channelName" : "name")}
          value={name}
          required
          maxLength={schema.name.maxLength ?? undefined}
          disabled={actions.isPending}
          onChange={(event) => setName(event.target.value)}
        />
        <Textarea
          label={t("identityDescription")}
          value={description}
          maxLength={schema.description.unwrap().unwrap().maxLength ?? undefined}
          disabled={actions.isPending}
          onChange={(event) => setDescription(event.target.value)}
        />
        {channel && (
          <>
            <Input
              type="number"
              label={t("channelPosition")}
              min={order.minValue ?? undefined}
              max={order.maxValue ?? undefined}
              required
              value={position}
              disabled={actions.isPending}
              onChange={(event) => setPosition(event.target.value)}
            />
            <Checkbox
              label={t("channelArchiveHint")}
              checked={archived}
              disabled={actions.isPending}
              onChange={(event) => setArchived(event.target.checked)}
            />
          </>
        )}
        {actions.isError && <ErrorState error={actions.error} />}
        <FormActions
          form={formId}
          onCancel={close}
          dirty={dirty}
          disabled={!valid}
          pending={actions.isPending}
        />
      </form>
      {file && (
        <AvatarCropDialog
          file={file}
          onClose={() => setFile(undefined)}
          onSave={(crop) =>
            new Promise<void>((resolve, reject) => {
              const reader = new FileReader();
              reader.onerror = () => reject(reader.error);
              reader.onload = () => {
                setImage(String(reader.result));
                resolve();
              };
              reader.readAsDataURL(crop);
            })
          }
        />
      )}
    </Dialog>
  );
}
