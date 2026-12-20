import type { ReactNode } from "react";

import {
  MasterDetail,
  ModuleLayout,
  Panel,
  Skeleton,
  useQueryValue,
  useTranslation,
  ViewSwitcher,
  WorkspaceHeader,
} from "@bod/core";
import { MessagesSquare, Users } from "lucide-react";

export function CommunicationLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation("communication");
  const [paneValue, setPane] = useQueryValue("pane", "chats");
  const pane = paneValue === "teams" ? "teams" : "chats";
  return (
    <ModuleLayout
      variant="workspace"
      title={t("pageTitle")}
      navigation={
        <ViewSwitcher
          label={t("pageTitle")}
          value={pane}
          onChange={(value) =>
            setPane(value, {
              conversation: "",
              message: "",
              thread: "",
              search: "",
              teamView: "",
              team: "",
              panel: "",
            })
          }
          items={[
            { id: "chats", title: t("conversations"), icon: MessagesSquare },
            { id: "teams", title: t("teams"), icon: Users },
          ]}
        />
      }
    >
      {children}
    </ModuleLayout>
  );
}

export function ConversationPlaceholders() {
  return (
    <ul className="communication-chat-group" aria-hidden="true" inert>
      {["first", "second", "third"].map((id) => (
        <li key={id} className="communication-pending-row">
          <Skeleton variant="avatar" />
          <span className="communication-conversation-copy">
            <Skeleton />
            <Skeleton />
          </span>
        </li>
      ))}
    </ul>
  );
}

export function CommunicationPlaceholder() {
  const { t } = useTranslation("communication");
  const [pane] = useQueryValue("pane");
  const [selected] = useQueryValue("conversation");
  return (
    <MasterDetail
      variant="workspace"
      fill
      active={!!selected}
      navigation={
        <Panel surface="plain" padded={false} aria-busy="true" className="communication-directory">
          <WorkspaceHeader title={t(pane === "teams" ? "teams" : "conversations")} />
          <div className="communication-directory-body">
            <Skeleton variant="control" />
            <Skeleton variant="control" />
            <ConversationPlaceholders />
          </div>
        </Panel>
      }
    >
      {selected && <ConversationSkeleton />}
    </MasterDetail>
  );
}

export function ConversationSkeleton() {
  const { t } = useTranslation("communication");
  return (
    <Panel surface="plain" padded={false} className="communication-thread" aria-busy="true">
      <WorkspaceHeader title={t("conversation")} leading={<Skeleton variant="avatar" />} />
      <div className="communication-stream">
        <div className="communication-history">
          <div className="communication-skeleton-messages">
            {["first", "second", "third"].map((id) => (
              <div className="communication-message" key={id}>
                <Skeleton variant="avatar" />
                <div>
                  <Skeleton variant="title" />
                  <Skeleton />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="communication-composer">
        <Skeleton variant="control" />
      </div>
    </Panel>
  );
}

export function CommunicationLoadingView() {
  return (
    <CommunicationLayout>
      <CommunicationPlaceholder />
    </CommunicationLayout>
  );
}
