import type { ConversationView } from "@bod/api-client";

import {
  Avatar,
  ClearFiltersButton,
  EmptyState,
  ErrorState,
  Input,
  ItemTitle,
  LoadingState,
  LoadMore,
  observeScrollEdges,
  ProfilePreview,
  SelectionButton,
  SelectionList,
  Tooltip,
  textMatcher,
  useAuthUser,
  useTranslation,
} from "@bod/core";
import { useRecipientDirectory } from "@bod/school";
import { useState } from "react";

import { useRecentConversations } from "../../conversations/api";
import { PersonCard } from "../components/PersonCard";
import { useDirectConversation } from "../hooks/useDirectConversation";
import { usePeopleAccounts } from "../hooks/usePeopleAccounts";

// pro prochazeni osob, pro vyber prijemcu pouzij PeoplePicker.
export function PeopleDirectory({
  search,
  onSearch,
  listed,
  onClear,
}: {
  listed?: ConversationView[];
  onClear?: () => void;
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
  const listedPeople = new Set(
    listed?.flatMap((chat) =>
      chat.kind === "direct" ? (chat.participants?.map((person) => person.id) ?? []) : [],
    ),
  );
  const matchesPerson = textMatcher(search, "words");
  const matches = (people.allowed ? (people.data ?? []) : []).flatMap((person) => {
    if (
      !person.is_active ||
      !person.can_start_dm ||
      person.id === user?.id ||
      listedPeople.has(person.id)
    )
      return [];
    const account = accounts.get(person.id);
    const conversation = previous.get(person.id);
    const participant = conversation?.participants?.find((row) => row.id === person.id);
    const detail = account?.handle || person.handle;
    if (!matchesPerson(person.display_label, detail, account?.roles.map(roleLabel))) return [];
    return [
      {
        ...person,
        username: detail,
        detail: detail === person.name ? undefined : detail,
        conversation,
        avatarUrl: person.avatar_url ?? participant?.avatar_url ?? account?.avatar,
      },
    ];
  });
  const featured = !!onSearch && !search.trim();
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
    <SelectionList className="communication-people-list">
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
    </SelectionList>
  );
  if (!people.allowed) return <EmptyState title={t("people.unavailable")} />;
  if (!onSearch && listed?.length && !matches.length && !people.isError) return null;
  const content = people.isPending ? (
    <LoadingState layout="list" />
  ) : people.isError ? (
    <ErrorState error={people.error} onRetry={people.refetch} />
  ) : !matches.length ? (
    <EmptyState
      title={t(onSearch ? "people.empty" : "chat.noPeopleOrChats")}
      action={
        search.trim() &&
        (onSearch || onClear) && (
          <ClearFiltersButton
            onClick={() => {
              if (onSearch) {
                onSearch("");
                setLimit(20);
              } else onClear?.();
            }}
          >
            {t("clearSearch")}
          </ClearFiltersButton>
        )
      }
    />
  ) : (
    <>
      {contacts.length > 0 && (
        <section className="communication-chat-group">
          <ItemTitle group>{t("people.recent")}</ItemTitle>
          <SelectionList className="communication-recent">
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
                  <Tooltip label={person.name}>
                    <strong>{person.name}</strong>
                  </Tooltip>
                  {person.detail && (
                    <Tooltip label={person.detail}>
                      <small className="communication-note">{person.detail}</small>
                    </Tooltip>
                  )}
                </SelectionButton>
              </li>
            ))}
          </SelectionList>
        </section>
      )}
      {others.length > 0 && (
        <section className="communication-chat-group">
          {featured && <ItemTitle group>{t("people.contacts")}</ItemTitle>}
          {list(others.slice(0, limit))}
          <LoadMore
            loaded={limit}
            hasMore={others.length > limit}
            onLoad={() => setLimit(limit + 20)}
          />
        </section>
      )}
    </>
  );
  return (
    <>
      {onSearch && (
        <div className="ui-pane-filters">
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
                search.trim() &&
                matches.length === 1 &&
                matches[0] &&
                !people.isError
              ) {
                event.preventDefault();
                open(matches[0]);
              }
            }}
          />
        </div>
      )}
      {direct.error != null && <ErrorState error={direct.error} />}
      {onSearch ? (
        <div ref={observeScrollEdges} className="communication-conversations">
          {content}
        </div>
      ) : (
        <section className="communication-chat-group">
          {!!matches.length && <ItemTitle group>{t("people.title")}</ItemTitle>}
          {content}
        </section>
      )}
    </>
  );
}
