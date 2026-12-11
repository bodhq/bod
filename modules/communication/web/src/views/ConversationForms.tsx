import {
  ChoiceGroup,
  CommandDialog,
  CommandForm,
  Input,
  useAuthUser,
  useTranslation,
} from "@bod/core";
import { RecipientPicker } from "@bod/school";
import { useState } from "react";

import { useConversationActions } from "../api";
export function ConversationForm({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (record: import("@bod/api-client").ConversationView) => void;
}) {
  const { t } = useTranslation("communication");
  const actions = useConversationActions();
  const user = useAuthUser();
  const [v, set] = useState({
    kind: "direct" as "direct" | "group",
    title: "",
    member_ids: [] as string[],
  });
  return (
    <CommandForm
      title={t("newConversation")}
      values={v}
      onClose={onClose}
      onSaved={(result) => onCreated(result as import("@bod/api-client").ConversationView)}
      disabled={
        !v.member_ids.length ||
        (v.kind === "direct" && v.member_ids.length !== 1) ||
        (v.kind === "group" && !v.title.trim())
      }
      onSubmit={() => actions.create({ ...v, title: v.title || null })}
    >
      <ChoiceGroup
        label={t("kind")}
        value={v.kind}
        onChange={(kind) => set({ ...v, kind, member_ids: [] })}
        options={[
          { value: "direct", label: t("direct") },
          { value: "group", label: t("groupChat") },
        ]}
      />
      {v.kind === "group" && (
        <Input
          label={t("name")}
          value={v.title}
          onChange={(e) => set({ ...v, title: e.target.value })}
          maxLength={200}
        />
      )}
      <RecipientPicker
        label={t("recipient")}
        value={v.member_ids}
        onChange={(member_ids) => set({ ...v, member_ids })}
        multiple={v.kind === "group"}
        excludeIds={user ? [user.id] : []}
      />
    </CommandForm>
  );
}
export function MemberForm({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation("communication");
  const actions = useConversationActions();
  const [userId, setUserId] = useState("");
  return (
    <CommandDialog
      title={t("addMember")}
      values={userId}
      onClose={onClose}
      disabled={!userId}
      onSubmit={() => actions.member(id, { user_id: userId, active: true })}
    >
      <RecipientPicker
        label={t("members")}
        value={[userId]}
        onChange={(ids) => setUserId(ids[0] ?? "")}
      />
    </CommandDialog>
  );
}
