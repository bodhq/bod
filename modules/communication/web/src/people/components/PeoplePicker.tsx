import {
  Checkbox,
  EmptyState,
  ErrorState,
  FormGrid,
  GroupCheckbox,
  Input,
  LoadingState,
  LoadMore,
  NavigationButton,
  observeScrollEdges,
  ProfilePreview,
  Select,
  textMatcher,
  useTranslation,
} from "@bod/core";
import { useRecipientDirectory } from "@bod/school";
import { useState } from "react";

import { useInviteRoster } from "../hooks/useInviteRoster";

export interface PersonOption {
  id: string;
  name: string;
  handle?: string;
  avatar?: string | null;
  detail?: string;
  tags?: string[];
}

interface SelectionProps {
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
  limit?: number;
  autoFocus?: boolean;
  initialQuery?: string;
}

// pro pozvani do konverzace, stavajici cleny nezarazuj znovu.
export function InvitePicker({ exclude, ...props }: SelectionProps & { exclude: string[] }) {
  const people = useRecipientDirectory("communication");
  const excluded = new Set(exclude);
  if (!people.allowed) return null;
  if (people.isPending) return <LoadingState layout="inline" />;
  if (people.isError) return <ErrorState error={people.error} onRetry={people.refetch} />;
  return (
    <PeoplePicker
      {...props}
      people={people.data
        .filter((person) => person.is_active && !excluded.has(person.id))
        .map((person) => ({ ...person, avatar: person.avatar_url }))}
    />
  );
}

// pro vyber osob, pro cely kanal pouzij ChannelChoice.
export function PeoplePicker({
  people,
  value,
  onChange,
  disabled,
  initialScope = "",
  autoFocus,
  initialQuery = "",
  filters = [],
  limit,
}: SelectionProps & {
  people: PersonOption[];
  initialScope?: string;
  filters?: { id: string; label: string }[];
}) {
  const { t } = useTranslation("communication");
  const [query, search] = useState(initialQuery);
  const [review, setReview] = useState<ReadonlySet<string> | null>(null);
  const [scope, setScope] = useState(initialScope);
  const [visible, setVisible] = useState(40);
  const selected = new Set(value);
  const { accounts, roleLabel, group, options, memberIds, eligible, waiting, roster, summary } =
    useInviteRoster(review ? "" : scope, people);
  const roles = new Set(people.flatMap((person) => accounts.get(person.id)?.roles ?? []));
  const hasGroups = options.length > 0 || roles.size > 0;
  const audienceLabel = options.length
    ? t(roles.size ? "teamChooseAudience" : "teamChooseGroup")
    : t(roles.size ? "teamChooseRole" : "teamFilter");
  const matchesPerson = textMatcher(query, "words");
  const matches = people.filter((person) => {
    if (
      review
        ? !review.has(person.id)
        : scope &&
          !memberIds.has(person.id) &&
          !person.tags?.includes(scope) &&
          !accounts.get(person.id)?.roles.some((role) => scope === `role:${role}`)
    )
      return false;
    return matchesPerson(person.name, person.handle, accounts.get(person.id)?.handle);
  });
  const marked = matches.filter((person) => selected.has(person.id)).length;
  const all = matches.length > 0 && marked === matches.length;
  const moreThanLimit = limit !== undefined && value.length + matches.length - marked > limit;
  function changeScope(next: string) {
    setReview(null);
    setScope(next);
    search("");
    setVisible(40);
  }
  function select(ids: string[]) {
    onChange(ids);
  }
  function toggleAll() {
    const next = new Set(value);
    for (const person of matches) {
      if (all) next.delete(person.id);
      else next.add(person.id);
    }
    select([...next]);
  }
  const reviewLabel = review
    ? t("teamBackToResults")
    : t("teamCountLabel", { label: t("teamOnlySelection"), count: value.length });
  return (
    <div className="ui-stack communication-roster" data-compact="true">
      <FormGrid layout="filters">
        <Input
          type="search"
          autoFocus={autoFocus}
          label={hasGroups ? t("teamFindLabel") : undefined}
          aria-label={t("teamFindPeople")}
          placeholder={t("teamFindPeople")}
          value={query}
          onChange={(event) => {
            search(event.target.value);
            setVisible(40);
          }}
        />
        {!review && (filters.length > 0 || hasGroups || !!scope) && (
          <Select
            searchable
            label={hasGroups ? audienceLabel : undefined}
            aria-label={audienceLabel}
            value={scope}
            onValueChange={changeScope}
          >
            <option value="">{t("teamAllPeople")}</option>
            {filters.map((filter) => (
              <option key={filter.id} value={filter.id}>
                {filter.label}
              </option>
            ))}
            {Array.from(roles).map((role) => (
              <option
                data-short-label={roleLabel(role)}
                data-category={t("teamChooseRole")}
                key={role}
                value={`role:${role}`}
              >
                {t("teamRole", { name: roleLabel(role) })}
              </option>
            ))}
            {options.map((row) => (
              <option
                data-short-label={row.name}
                data-category={t(row.kind === "class" ? "teamClasses" : "teamGroups")}
                key={row.id}
                value={row.id}
              >
                {t(row.kind === "class" ? "teamClass" : "teamGroup", { name: row.name })}
              </option>
            ))}
          </Select>
        )}
      </FormGrid>
      {group && !waiting && !roster?.error && eligible < (summary?.total ?? group.members.size) && (
        <small role="status" className="communication-note">
          {t("teamRosterEligible", {
            count: eligible,
            total: summary?.total ?? group.members.size,
          })}
          {summary &&
          (summary.pending_activation || summary.without_account || summary.inactive) ? (
            <>
              {" "}
              {t("people.unavailableAccounts", {
                pending: summary.pending_activation ?? 0,
                missing: summary.without_account ?? 0,
                inactive: summary.inactive ?? 0,
              })}
            </>
          ) : null}
        </small>
      )}
      <div className="communication-roster-heading">
        {matches.length > 0 && (
          <GroupCheckbox
            some={marked > 0}
            label={t("teamSelectMatches", { count: matches.length })}
            checked={all}
            disabled={disabled || (!all && moreThanLimit)}
            onChange={toggleAll}
          />
        )}
        {(value.length > 0 || review) && (
          <div className="page-actions">
            <NavigationButton
              size="default"
              disabled={disabled}
              aria-pressed={!!review}
              aria-label={reviewLabel}
              onClick={() => {
                setReview(review ? null : selected);
                search("");
                setVisible(40);
              }}
            >
              {reviewLabel}
            </NavigationButton>
            <NavigationButton
              size="default"
              disabled={disabled}
              aria-label={t("teamClearSelection", { count: value.length })}
              onClick={() => {
                select([]);
                setReview(null);
              }}
            >
              {t("teamClearSelection", { count: value.length })}
            </NavigationButton>
          </div>
        )}
      </div>
      {marked < value.length && (
        <small className="communication-note">
          {t("teamOutsideFilter", { count: value.length - marked })}
        </small>
      )}
      {limit !== undefined && (moreThanLimit || value.length > limit) && (
        <small className="communication-note">{t("people.limit", { count: limit })}</small>
      )}
      {waiting ? (
        <LoadingState layout="inline" />
      ) : roster?.error ? (
        <ErrorState error={roster.error} onRetry={() => roster.refetch()} />
      ) : matches.length ? (
        <ul
          ref={observeScrollEdges}
          className="ui-plain-list ui-picker-grid communication-roster-list"
        >
          {matches.slice(0, visible).map((person) => (
            <li key={person.id}>
              <Checkbox
                label={
                  <ProfilePreview
                    name={person.name}
                    avatarUrl={person.avatar ?? accounts.get(person.id)?.avatar}
                    detail={
                      [person.handle ?? accounts.get(person.id)?.handle, person.detail]
                        .filter((value) => value && value !== person.name)
                        .join(", ") || undefined
                    }
                  />
                }
                checked={selected.has(person.id)}
                disabled={
                  disabled ||
                  (limit !== undefined && value.length >= limit && !selected.has(person.id))
                }
                onChange={(event) =>
                  select(
                    event.target.checked
                      ? [...value, person.id]
                      : value.filter((id) => id !== person.id),
                  )
                }
              />
            </li>
          ))}
          {matches.length > visible && (
            <li>
              <LoadMore
                loaded={visible}
                hasMore={matches.length > visible}
                onLoad={() => setVisible(visible + 40)}
              />
            </li>
          )}
        </ul>
      ) : (
        <EmptyState
          title={group && !eligible ? t("teamNoEligible") : t("people.empty")}
          action={
            scope || review || query ? (
              <NavigationButton size="default" onClick={() => changeScope("")}>
                {t("clearSearch")}
              </NavigationButton>
            ) : undefined
          }
        />
      )}
    </div>
  );
}
