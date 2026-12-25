import type { ReactElement } from "react";

import {
  Avatar,
  Button,
  DateText,
  ErrorState,
  NavigationButton,
  NavigationLink,
  Popover,
  ProfileCard,
  ProfilePreview,
  useAccountIdentity,
  useAuthUser,
  usePermissions,
  useRoleLabel,
  useTranslation,
} from "@bod/core";
import { MessageSquare, Paperclip, Search, UserRound } from "lucide-react";

import { useMessageNavigation } from "../../messages/hooks/useMessageNavigation";
import { useDirectConversation } from "../hooks/useDirectConversation";

interface Person {
  id: string;
  name: string;
  avatarUrl?: string | null;
  username?: string;
  canStartDm?: boolean;
  detail?: string;
  joinedAt?: string;
}

// pro shrnuti osoby, pro vyber prijemcu pouzij PeoplePicker.
export function PersonCard({
  person,
  trigger = "preview",
  wrapTrigger,
  mentionText,
  onMessage,
  onFiles,
  onNavigate,
}: {
  person: Person;
  mentionText?: string;
  onMessage?: () => void;
  onFiles?: () => void;
  trigger?: "preview" | "avatar" | "icon" | "mention";
  wrapTrigger?: (trigger: ReactElement) => ReactElement;
  onNavigate?: () => void;
}) {
  const { t } = useTranslation("communication");
  const label = t("people.viewProfile", { name: person.name });
  return (
    <Popover
      lazy
      size="profile"
      label={label}
      trigger={(props) => {
        const button = (
          <NavigationButton
            {...props}
            size={trigger === "mention" ? "inline" : trigger === "preview" ? "default" : "icon"}
            aria-label={mentionText ? `${mentionText}, ${label}` : label}
            title={label}
          >
            {trigger === "mention" ? (
              (mentionText ?? `@${person.name}`)
            ) : trigger === "avatar" ? (
              <Avatar name={person.name} src={person.avatarUrl} />
            ) : trigger === "icon" ? (
              <UserRound size={18} />
            ) : (
              <ProfilePreview
                name={person.name}
                avatarUrl={person.avatarUrl}
                username={person.username}
                detail={person.detail}
              />
            )}
          </NavigationButton>
        );
        return wrapTrigger ? wrapTrigger(button) : button;
      }}
    >
      {(close) => (
        <PersonCardContent
          onMessage={onMessage}
          onFiles={onFiles}
          person={person}
          onClose={() => {
            close();
            onNavigate?.();
          }}
        />
      )}
    </Popover>
  );
}

function PersonCardContent({
  person,
  onClose,
  onMessage,
  onFiles,
}: {
  person: Person;
  onClose: () => void;
  onMessage?: () => void;
  onFiles?: () => void;
}) {
  const { t } = useTranslation("communication");
  const user = useAuthUser();
  const can = usePermissions();
  const direct = useDirectConversation();
  const { searchByAuthor } = useMessageNavigation();
  const own = person.id === user?.id;
  const allowed = can("communication.use");
  const roleLabel = useRoleLabel();
  const account = useAccountIdentity(own ? "" : person.id);
  const username = own ? user.username : person.username || account?.username;
  const roles = own ? roleLabel(user.active_role) : account?.roles?.map(roleLabel).join(", ");
  const detail = person.detail === username || person.detail === roles ? undefined : person.detail;
  const canMessage = allowed && !own && person.canStartDm !== false && account?.active !== false;
  const searchOnly = !canMessage && !own && !onFiles;
  return (
    <ProfileCard
      name={person.name}
      username={username}
      avatarUrl={own ? user.avatar_url : (person.avatarUrl ?? account?.avatarUrl)}
      detail={roles || detail}
      actions={
        <>
          {own ? (
            <NavigationLink href="/app/settings/profile" onClick={onClose}>
              {t("people.accountSettings")}
            </NavigationLink>
          ) : (
            canMessage && (
              <Button
                aria-label={t("people.message")}
                isLoading={direct.pending}
                onClick={() => {
                  if (onMessage) {
                    onClose();
                    onMessage();
                  } else void direct.open(person, onClose);
                }}
              >
                <MessageSquare size={18} />
                {t(onFiles ? "people.write" : "people.message")}
              </Button>
            )
          )}
          {allowed && (
            <div className="page-actions">
              {onFiles && (
                <Button
                  variant="secondary"
                  size="icon"
                  aria-label={t("chat.sharedFiles")}
                  title={t("chat.sharedFiles")}
                  disabled={direct.pending}
                  onClick={() => {
                    onClose();
                    onFiles();
                  }}
                >
                  <Paperclip aria-hidden="true" />
                </Button>
              )}
              <Button
                variant="secondary"
                size={searchOnly ? "default" : "icon"}
                aria-label={t("people.authorMessages")}
                title={t("people.authorMessages")}
                disabled={direct.pending}
                onClick={() => {
                  onClose();
                  searchByAuthor(person.id);
                }}
              >
                <Search size={18} aria-hidden="true" />
                {searchOnly && t("people.authorMessages")}
              </Button>
            </div>
          )}
        </>
      }
    >
      {roles && detail && !own && <p className="panel-description">{detail}</p>}
      {person.joinedAt && (
        <p className="panel-description">
          {t("people.memberSince")} <DateText value={person.joinedAt} />
        </p>
      )}
      {direct.error != null && <ErrorState error={direct.error} />}
    </ProfileCard>
  );
}
