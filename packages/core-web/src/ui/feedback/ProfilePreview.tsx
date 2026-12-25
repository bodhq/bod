import type { ReactNode } from "react";

import { Avatar } from "./Avatar";
import { Skeleton } from "./Skeleton";

function userHandle(username: string) {
  return `@${username.replace(/^@/, "")}`;
}

// pro rychly nahled osoby, pro samostatne zobrazeni pouzij ProfileCard.
export function ProfilePreview({
  avatarOnly = false,
  username,
  ...person
}: { avatarOnly?: boolean; username?: string } & (
  | { pending: true }
  | { pending?: false; name: string; detail?: string; avatarUrl?: string | null }
)) {
  return (
    <span
      className="ui-profile-preview"
      data-avatar-only={avatarOnly || undefined}
      aria-hidden={person.pending || undefined}
    >
      {person.pending ? (
        <Skeleton variant="avatar" />
      ) : (
        <Avatar name={person.name} src={person.avatarUrl} />
      )}
      <span className="ui-profile-preview-copy">
        {person.pending ? (
          <>
            <Skeleton />
            <Skeleton variant="title" />
          </>
        ) : (
          <>
            <strong className="ui-profile-preview-name">{person.name}</strong>
            {username && person.name !== username && person.name !== userHandle(username) && (
              <small className="ui-profile-preview-detail">{userHandle(username)}</small>
            )}
            {person.detail && <small className="ui-profile-preview-detail">{person.detail}</small>}
          </>
        )}
      </span>
    </span>
  );
}

// pro souhrn profilu, v kratkem seznamu staci Avatar a jmeno.
export function ProfileCard({
  name,
  username,
  avatarUrl,
  detail,
  children,
  actions,
}: {
  name: string;
  username?: string;
  avatarUrl?: string | null;
  detail?: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="ui-profile-card ui-stack">
      <ProfilePreview name={name} avatarUrl={avatarUrl} username={username} detail={detail} />
      {children}
      {actions && <div className="ui-profile-actions">{actions}</div>}
    </div>
  );
}
