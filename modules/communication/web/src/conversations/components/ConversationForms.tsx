import type { ConversationView } from "@bod/api-client";

import {
  BackButton,
  Button,
  CancelButton,
  Dialog,
  ErrorState,
  Input,
  NavigationButton,
  observeScrollEdges,
  useAuthUser,
  useDiscardChanges,
  useTranslation,
} from "@bod/core";
import { ArrowRight, UsersRound } from "lucide-react";
import { useState } from "react";

import { conversationTitleLimit } from "../../messages/limits";
import { AccessReview } from "../../people/components/AccessReview";
import { InvitePicker } from "../../people/components/PeoplePicker";
import { useAccessBatch } from "../../people/hooks/useAccessBatch";
import { memberLimits } from "../../people/selection";
import { PeopleDirectory } from "../../people/views/PeopleDirectory";
import { useConversationActions } from "../api";

export function ConversationForm({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (record: ConversationView) => void;
}) {
  const { t } = useTranslation("communication");
  const actions = useConversationActions();
  const user = useAuthUser();
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState<"direct" | "group">("direct");
  const [title, setTitle] = useState("");
  const [members, select] = useState<string[]>([]);
  const close = useDiscardChanges(!!title.trim() || members.length > 0, actions.isPending, onClose);
  async function createGroup() {
    if (!members.length || actions.isPending) return;
    const origin = window.location.href;
    try {
      const record = await actions.create({
        kind: "group",
        title: title.trim() || null,
        member_ids: members,
      });
      if (origin === window.location.href) onCreated(record as ConversationView);
    } catch {
      // chybu zobrazi formular, vyber zustane zachovany
    }
  }
  return (
    <Dialog
      showCancel
      open
      onClose={close}
      busy={actions.isPending}
      title={t(mode === "group" ? "people.newGroup" : "chat.friends")}
      headerActions={
        mode === "direct" ? (
          <NavigationButton
            aria-label={t("people.createGroup")}
            title={t("people.createGroup")}
            size="default"
            onClick={() => setMode("group")}
          >
            <UsersRound size={17} />
            <span className="communication-create-group-label">{t("people.multiple")}</span>
          </NavigationButton>
        ) : (
          <BackButton iconOnly label={t("chat.friends")} onClick={() => setMode("direct")} />
        )
      }
    >
      <div ref={observeScrollEdges} className="communication-directory-body communication-start">
        {mode === "direct" ? (
          <PeopleDirectory search={search} onSearch={setSearch} />
        ) : (
          <>
            <div ref={observeScrollEdges} className="communication-conversations">
              <InvitePicker
                exclude={user ? [user.id] : []}
                autoFocus
                initialQuery={search}
                limit={memberLimits.conversation}
                value={members}
                disabled={actions.isPending}
                onChange={(ids) => {
                  actions.reset();
                  select(ids);
                }}
              />
            </div>
            {actions.isError && <ErrorState error={actions.error} />}
            <div className="communication-start-group">
              <Input
                aria-label={t("people.groupTitle")}
                placeholder={t("people.groupTitle")}
                maxLength={conversationTitleLimit}
                value={title}
                disabled={actions.isPending}
                onChange={(event) => setTitle(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.nativeEvent.isComposing) void createGroup();
                }}
              />
              <Button
                disabled={!members.length}
                isLoading={actions.isPending}
                onClick={createGroup}
              >
                {members.length
                  ? t("people.startGroup", { count: members.length })
                  : t("people.createGroup")}{" "}
                <ArrowRight size={17} />
              </Button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}

export function MemberForm({
  id,
  exclude,
  onClose,
}: {
  id: string;
  exclude: string[];
  onClose: () => void;
}) {
  const { t } = useTranslation("communication");
  const [users, setUsers] = useState<string[]>([]);
  const batch = useAccessBatch({ target: "conversations", id, operation: "add", users });
  const close = useDiscardChanges(users.length > 0, batch.pending, onClose);
  return (
    <Dialog showCancel open title={t("addMember")} onClose={close} busy={batch.pending}>
      <div className="ui-stack">
        <InvitePicker
          exclude={exclude}
          limit={memberLimits.access}
          disabled={batch.pending}
          value={users}
          onChange={(ids) => {
            batch.reset();
            setUsers(ids);
          }}
        />
        <AccessReview batch={batch} />
        <div className="page-actions">
          <CancelButton disabled={batch.pending} onClick={close}>
            {t("cancel")}
          </CancelButton>
          <Button
            disabled={!batch.ready}
            isLoading={batch.checking || batch.pending}
            onClick={async () => {
              try {
                await batch.save();
                onClose();
              } catch {
                // pri chybe nechame vyber v panelu
              }
            }}
          >
            {t("people.addMembers", { count: batch.count ?? users.length })}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
