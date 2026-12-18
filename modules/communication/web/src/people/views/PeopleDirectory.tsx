import type { ConversationView } from "@bod/api-client";

import {
  Avatar,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  NavigationButton,
  ProfilePreview,
  SelectionButton,
  searchText,
  useAuthUser,
  useTranslation,
} from "@bod/core";
import { useRecipientDirectory } from "@bod/school";
import { useState } from "react";

import { useRecentConversations } from "../../conversations/api";
import { PersonCard } from "../components/PersonCard";
import { useDirectConversation } from "../hooks/useDirectConversation";
import { usePeopleAccounts } from "../hooks/usePeopleAccounts";

export function PeopleDirectory({
  search,
  onSearch,
}: {
  search: string;
  onSearch?: (value: string) => void;
}) {
  const { t } = useTranslation("communication");
  const people = useRecipientDirectory("communication");
  const user = useAuthUser();
  const direct = useDirectConversation();
  const recent = useRecentConversations(people.allowed);
  const { accounts, roleLabel } = usePeopleAccounts();
  const [limit, setLimit] = useState(20);
  const previous = new Map<string, ConversationView>();
  for (const chat of recent.data ?? []) {
    if (chat.kind !== "direct") continue;
    const person = chat.participants?.find((item) => item.id !== user?.id);
    if (person && !previous.has(person.id)) previous.set(person.id, chat);
  }
  const terms = searchText(search.trim()).split(/\s+/).filter(Boolean);
  const matches = (people.allowed ? (people.data ?? []) : []).flatMap((person) => {
    if (!person.is_active || !person.can_start_dm || person.id === user?.id) return [];
    const account = accounts.get(person.id);
    const conversation = previous.get(person.id);
    const participant = conversation?.participants?.find((row) => row.id === person.id);
    const detail = account?.handle || person.handle;
    const name = searchText(
      [person.display_label, detail, account?.roles.map(roleLabel)].join(" "),
    );
    if (!terms.every((term) => name.includes(term))) return [];
    return [
      {
        ...person,
        username: detail,
        detail,
        conversation,
        avatarUrl: person.avatar_url ?? participant?.avatar_url ?? account?.avatar,
      },
    ];
  });
  const featured = !!onSearch && !terms.length;
  const byId = new Map(matches.map((row) => [row.id, row]));
  const contacts = featured
    ? Array.from(previous.keys())
        .flatMap((id) => byId.get(id) ?? [])
        .slice(0, 6)
    : [];
  const shown = new Set(contacts.map((row) => row.id));
  const others = matches.filter((row) => !shown.has(row.id));
  const open = (person: (typeof matches)[number]) =>
    void direct.open(person, undefined, person.conversation);
  const list = (items: typeof matches) => (
    <ul className="ui-plain-list ui-selection-list communication-people-list">
      {items.map((person) => (
        <li className="communication-person-row" key={person.id}>
          <SelectionButton
            variant="quiet"
            selected={false}
            disabled={direct.pending}
            aria-label={t("people.messagePerson", {
              name: [person.name, person.detail].filter(Boolean).join(", "),
            })}
            onClick={() => open(person)}
          >
            <ProfilePreview
              name={person.name}
              avatarUrl={person.avatarUrl}
              detail={person.detail}
            />
          </SelectionButton>
          <PersonCard
            person={{ ...person, detail: person.username ? undefined : person.detail }}
            trigger="icon"
          />
        </li>
      ))}
    </ul>
  );
  if (!people.allowed) return <EmptyState title={t("people.unavailable")} />;
  const content = people.isPending ? (
    <LoadingState layout="list" />
  ) : people.isError ? (
    <ErrorState error={people.error} onRetry={people.refetch} />
  ) : !matches.length ? (
    <EmptyState title={t("people.empty")} />
  ) : (
    <>
      {contacts.length > 0 && (
        <section className="communication-chat-group">
          <h3>{t("people.recent")}</h3>
          <ul className="ui-plain-list ui-selection-list communication-recent">
            {contacts.map((person) => (
              <li key={person.id}>
                <SelectionButton
                  contentClassName="communication-recent-contact"
                  variant="quiet"
                  selected={false}
                  disabled={direct.pending}
                  aria-label={t("people.messagePerson", {
                    name: [person.name, person.detail].filter(Boolean).join(", "),
                  })}
                  onClick={() => open(person)}
                >
                  <Avatar name={person.name} src={person.avatarUrl} />
                  <strong title={person.name}>{person.name}</strong>
                  {person.detail && (
                    <small className="communication-note" title={person.detail}>
                      {person.detail}
                    </small>
                  )}
                </SelectionButton>
              </li>
            ))}
          </ul>
        </section>
      )}
      {others.length > 0 && (
        <section className="communication-chat-group">
          {featured && <h3>{t("people.contacts")}</h3>}
          {list(others.slice(0, limit))}
          {others.length > limit && (
            <div className="page-actions">
              <NavigationButton size="default" onClick={() => setLimit((value) => value + 20)}>
                {t("people.showMore")}
              </NavigationButton>
            </div>
          )}
        </section>
      )}
    </>
  );
  return (
    <>
      {onSearch && (
        <Input
          autoFocus
          type="search"
          aria-label={t("people.find")}
          placeholder={t(accounts.size ? "people.searchHandle" : "people.search")}
          value={search}
          onChange={(event) => {
            onSearch(event.target.value);
            setLimit(20);
          }}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.nativeEvent.isComposing &&
              terms.length &&
              matches.length === 1 &&
              matches[0] &&
              !people.isError
            ) {
              event.preventDefault();
              open(matches[0]);
            }
          }}
        />
      )}
      {direct.error != null && <ErrorState error={direct.error} />}
      {onSearch ? <div className="communication-conversations">{content}</div> : content}
    </>
  );
}
