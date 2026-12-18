import type { ConversationView } from "@bod/api-client";

import {
  AsyncList,
  EmptyState,
  ErrorState,
  NavigationButton,
  Pagination,
  queryContent,
  RecordRow,
  useAuthUser,
  useConfirm,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { UserMinus, UserPlus } from "lucide-react";
import { useState } from "react";

import { PersonCard } from "../../people/components/PersonCard";
import { useConversationActions, useMembers } from "../api";
import { MemberForm } from "./ConversationForms";
export function ConversationMembers({
  conversation,
  onLeave,
  readOnly = false,
}: {
  conversation: ConversationView;
  onLeave: () => void;
  readOnly?: boolean;
}) {
  const { t } = useTranslation("communication");
  const members = useMembers(conversation.id);
  const actions = useConversationActions();
  const user = useAuthUser();
  const can = usePermissions();
  const confirm = useConfirm();
  const [add, setAdd] = useState(false);
  const editable =
    !readOnly &&
    conversation.kind === "group" &&
    (conversation.created_by === user?.id || can("communication.manage"));
  if (add && editable) {
    const exclude = new Set((conversation.participants ?? []).map((person) => person.id));
    for (const person of members.data ?? []) exclude.add(person.user_id);
    if (user) exclude.add(user.id);
    return <MemberForm id={conversation.id} exclude={[...exclude]} onClose={() => setAdd(false)} />;
  }
  return (
    <div className="communication-directory-body">
      {actions.isError && <ErrorState error={actions.error} />}
      {editable && (
        <NavigationButton size="default" aria-label={t("addMember")} onClick={() => setAdd(true)}>
          <UserPlus size={18} />
          {t("addMember")}
        </NavigationButton>
      )}
      <div className="communication-directory-list">
        <AsyncList
          state={queryContent(members)}
          onRetry={() => members.refetch()}
          label={t("members")}
          empty={<EmptyState title={t("empty")} />}
          getKey={(member) => member.user_id}
          className="ui-plain-list"
        >
          {(item) =>
            item.status === "loading" ? (
              <RecordRow pending />
            ) : (
              <li className="communication-member" key={item.data.user_id}>
                <PersonCard
                  person={{
                    id: item.data.user_id,
                    name: item.data.name,
                    username: item.data.handle,
                    canStartDm: item.data.can_start_dm,
                    detail: item.data.user_id === user?.id ? t("workspace.you") : undefined,
                    joinedAt: conversation.kind === "group" ? item.data.joined_at : undefined,
                    avatarUrl:
                      item.data.user_id === user?.id
                        ? user.avatar_url
                        : (item.data.avatar_url ??
                          conversation.participants?.find(
                            (person) => person.id === item.data.user_id,
                          )?.avatar_url),
                  }}
                />
                {editable && (
                  <NavigationButton
                    aria-label={t("workspace.removeMember", { name: item.data.name })}
                    title={t("remove")}
                    disabled={actions.isPending}
                    onClick={() =>
                      confirm({
                        title: t("remove"),
                        description: t("removeHint"),
                        confirmLabel: t("remove"),
                        destructive: true,
                        onConfirm: async () => {
                          await actions.member(conversation.id, {
                            user_id: item.data.user_id,
                            active: false,
                          });
                          if (item.data.user_id === user?.id) onLeave();
                        },
                      })
                    }
                  >
                    <UserMinus size={18} />
                  </NavigationButton>
                )}
              </li>
            )
          }
        </AsyncList>
      </div>
      <Pagination
        offset={members.offset}
        count={members.data?.length ?? 0}
        pending={members.isFetching}
        onChange={members.setOffset}
      />
    </div>
  );
}
