import {
  MasterDetail,
  ModuleLayout,
  observeScrollEdges,
  Panel,
  Skeleton,
  useQueryValue,
  useTranslation,
  ViewSwitcher,
  WorkspaceHeader,
} from "@bod/core";
import { Bookmark, MessagesSquare, Users } from "lucide-react";
import { type ReactNode, useRef } from "react";

// pro spolecnou plochu konverzaci, zachovej navrat ze zpravy.
export function CommunicationLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation("communication");
  const [paneValue, setPane] = useQueryValue("pane", "chats");
  const destinations = useRef(new Map<string, Record<string, string>>());
  const [selected] = useQueryValue("conversation");
  const [search] = useQueryValue("search");
  const pane =
    paneValue === "saved" && !selected && !search
      ? "saved"
      : paneValue === "teams"
        ? "teams"
        : "chats";
  return (
    <ModuleLayout
      variant="workspace"
      contentKey={pane}
      title={t("pageTitle")}
      navigation={
        <ViewSwitcher
          label={t("pageTitle")}
          value={pane}
          onChange={(value) => {
            if (value === pane) return;
            const params = new URLSearchParams(window.location.search);
            const reset = {
              conversation: "",
              message: "",
              thread: "",
              search: "",
              teamView: "",
              team: "",
              panel: "",
            };
            if (
              pane !== "saved" &&
              !["new", "new-channel"].includes(selected) &&
              params.get("team") !== "new"
            ) {
              destinations.current.set(pane, {
                ...reset,
                conversation: selected,
                team: pane === "teams" ? (params.get("team") ?? "") : "",
                teamView: pane === "teams" ? (params.get("teamView") ?? "") : "",
              });
            }
            setPane(value, destinations.current.get(value) ?? reset);
          }}
          items={[
            { id: "chats", title: t("chat.tab"), icon: MessagesSquare },
            { id: "teams", title: t("teams"), icon: Users },
            { id: "saved", title: t("chat.savedTab"), icon: Bookmark },
          ]}
        />
      }
    >
      {children}
    </ModuleLayout>
  );
}

// pri nacitani seznamu konverzaci, prazdny stav zobraz samostatne.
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
  const [selected] = useQueryValue("conversation");
  return (
    <MasterDetail
      variant="workspace"
      fill
      active={!!selected}
      navigation={
        <Panel surface="plain" padded={false} aria-busy="true" className="communication-directory">
          <div ref={observeScrollEdges} className="communication-directory-body">
            <div className="communication-pending-heading">
              <Skeleton variant="title" />
              <Skeleton variant="avatar" />
            </div>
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

// sdilena silueta zpravy pri otevreni i pri dotazeni historie
export function MessagePlaceholder() {
  return (
    <div className="communication-message-placeholder" aria-hidden="true">
      <Skeleton variant="control" />
    </div>
  );
}

// pri nacitani vlakna, po selhani zobraz moznost opakovani.
export function ConversationSkeleton() {
  const { t } = useTranslation("communication");
  return (
    <Panel surface="plain" padded={false} className="communication-thread" aria-busy="true">
      <WorkspaceHeader title={t("conversation")} leading={<Skeleton variant="avatar" />} />
      <div className="communication-stream">
        <div className="communication-history">
          <div className="communication-skeleton-messages">
            {["first", "second", "third"].map((id) => (
              <MessagePlaceholder key={id} />
            ))}
          </div>
        </div>
      </div>
      <div className="communication-composer">
        <div className="communication-compose-line">
          <Skeleton variant="control" />
          <Skeleton variant="control" />
        </div>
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
