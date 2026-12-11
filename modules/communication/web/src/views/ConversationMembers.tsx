import type { ConversationView } from "@bod/api-client";

import {
  AsyncList,
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  Pagination,
  queryContent,
  RecordRow,
  useAuthUser,
  useConfirm,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { useConversationActions, useMembers } from "../api";
import { MemberForm } from "./ConversationForms";
export function ConversationMembers({
  conversation,
  onClose,
  onLeave,
  readOnly = false,
}: {
  conversation: ConversationView;
  onClose: () => void;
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
  return (
    <Dialog open title={t("members")} onClose={onClose} showCancel busy={actions.isPending}>
      {actions.isError && <ErrorState error={actions.error} />}
      {editable && (
        <Button variant="secondary" onClick={() => setAdd(true)}>
          {t("addMember")}
        </Button>
      )}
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
            <RecordRow
              title={item.data.name}
              actions={
                editable && (
                  <Button
                    variant="secondary"
                    tone="danger"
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
                    {t("remove")}
                  </Button>
                )
              }
            />
          )
        }
      </AsyncList>
      <Pagination
        offset={members.offset}
        count={members.data?.length ?? 0}
        pending={members.isFetching}
        onChange={members.setOffset}
      />
      {add && <MemberForm id={conversation.id} onClose={() => setAdd(false)} />}
    </Dialog>
  );
}
