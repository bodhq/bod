import type { PersonRead, PersonRoleRead, RoleChanges } from "@bod/api-client";

import {
  Button,
  Checkbox,
  ChoiceGroup,
  CommandForm,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Pagination,
  Panel,
  PanelHeader,
  RecordRow,
  usePermissions,
  useQueryValue,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { peopleQueries, usePeopleActions } from "../api";
import { PersonCode } from "../components/PersonCode";
import { PersonDetails } from "../components/PersonDetails";

type Role = PersonRoleRead["roles"][number];
const roles: Role[] = ["student", "teacher", "parent", "employee", "contact"];
function name(person: PersonRead) {
  return (
    [person.first_name, person.last_name].filter(Boolean).join(" ") ||
    person.display_name ||
    person.record_code
  );
}
const selectionLimit = 500;
export function PeopleView() {
  const { t } = useTranslation("school");
  const manage = usePermissions()("school.manage");
  const [term, search] = useState("");
  const [offset, page] = useState(0);
  const [selected, select] = useState<PersonRead[]>([]);
  const [editing, edit] = useQueryValue("person");
  const [single, open] = useState<PersonRead>();
  const [review, setReview] = useState(false);
  const query = useQuery({ ...peopleQueries.list(term.trim(), offset), enabled: !editing });
  const ids = new Set(selected.map((row) => row.id));
  const visible = query.data ?? [];
  const remaining = visible.filter((row) => !ids.has(row.id));
  const pageSelected = visible.length > 0 && remaining.length === 0;
  if (editing)
    return (
      <>
        <PersonDetails
          key={editing}
          id={editing}
          onRoles={open}
          close={() => edit("")}
          saved={(row) => {
            edit(row.id, {}, { replace: true });
            select([]);
          }}
        />
        {manage && single && single.id === editing && (
          <SchoolRoles key={single.id} person={single} close={() => open(undefined)} />
        )}
      </>
    );
  if (manage && review)
    return (
      <RoleBatch
        rows={selected}
        close={() => setReview(false)}
        saved={() => {
          select([]);
          setReview(false);
        }}
      />
    );
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={t("people.title")}
        description={t("people.intro")}
        actions={<Button onClick={() => edit("new")}>{t("people.new")}</Button>}
      />
      <Input
        type="search"
        maxLength={100}
        label={t("people.search")}
        value={term}
        onChange={(event) => {
          search(event.target.value);
          page(0);
        }}
      />
      {manage && (!!visible.length || !!selected.length) && (
        <div className="page-actions">
          {!!visible.length && (
            <Checkbox
              label={t("people.selectPage", { count: visible.length })}
              checked={pageSelected}
              disabled={selected.length + remaining.length > selectionLimit}
              onChange={() =>
                select(
                  pageSelected
                    ? selected.filter((row) => !visible.some((v) => v.id === row.id))
                    : [...selected, ...remaining],
                )
              }
            />
          )}
          {!!selected.length && (
            <>
              <Button variant="secondary" onClick={() => select([])}>
                {t("people.clear")}
              </Button>
              <Button onClick={() => setReview(true)}>
                {t("people.selectedRoles", { count: selected.length })}
              </Button>
            </>
          )}
        </div>
      )}
      {query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : query.isPending ? (
        <LoadingState />
      ) : !query.data.length ? (
        <EmptyState title={t("people.empty")} />
      ) : (
        <ul className="ui-plain-list">
          {query.data.map((row) => {
            const checked = ids.has(row.id);
            return (
              <RecordRow
                key={row.id}
                title={
                  manage ? (
                    <Checkbox
                      label={name(row)}
                      checked={checked}
                      disabled={!checked && selected.length >= selectionLimit}
                      onChange={() =>
                        select(
                          checked
                            ? selected.filter((item) => item.id !== row.id)
                            : [...selected, row],
                        )
                      }
                    />
                  ) : (
                    name(row)
                  )
                }
                actions={
                  <Button size="sm" variant="secondary" onClick={() => edit(row.id)}>
                    {t("people.open")}
                  </Button>
                }
              >
                <ValueGroup>
                  <ValueText>
                    {t(
                      !row.is_active
                        ? "people.inactive"
                        : row.account_id
                          ? "people.account"
                          : "people.noAccount",
                    )}
                  </ValueText>
                  <PersonCode code={row.record_code} />
                </ValueGroup>
              </RecordRow>
            );
          })}
        </ul>
      )}
      <Pagination
        count={query.data?.length ?? 0}
        offset={offset}
        pageSize={30}
        pending={query.isFetching}
        onChange={page}
      />
    </Panel>
  );
}

function SchoolRoles({ person, close }: { person: PersonRead; close: () => void }) {
  const query = useQuery(peopleQueries.roles(person.id));
  const { t } = useTranslation("school");
  const actions = usePeopleActions();
  const [draft, setDraft] = useState<PersonRoleRead>();
  const original = draft ?? query.data;
  const selected = original?.roles ?? [];
  return (
    <CommandForm
      title={name(person)}
      presentation="dialog"
      recoverable
      values={draft}
      onClose={close}
      disabled={
        !draft ||
        !selected.length ||
        !!query.error ||
        (selected.length === query.data?.roles.length &&
          selected.every((role) => query.data?.roles.includes(role)))
      }
      onSubmit={() =>
        actions.roles(person.id, { expected_revision: original?.revision ?? "", roles: selected })
      }
    >
      <p>{t("people.rolesHint")}</p>
      {query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : !original ? (
        <LoadingState />
      ) : (
        roles.map((role) => (
          <Checkbox
            key={role}
            label={t(`people.${role}` as const)}
            checked={selected.includes(role)}
            onChange={(event) =>
              setDraft({
                ...original,
                roles: event.target.checked
                  ? [...selected, role]
                  : selected.filter((item) => item !== role),
              })
            }
          />
        ))
      )}
    </CommandForm>
  );
}

function RoleBatch({
  rows,
  close,
  saved,
}: {
  rows: PersonRead[];
  close: () => void;
  saved: () => void;
}) {
  const { t } = useTranslation("school");
  const [operation, change] = useState<"add" | "remove">("add");
  const [role, choose] = useState<Role | "">("");
  const body: RoleChanges = {
    changes: rows.map((row) => ({ person_id: row.id, [operation]: role ? [role] : [] })),
  };
  const query = useQuery(peopleQueries.preview(body, !!role));
  const actions = usePeopleActions();
  const plan = query.data;
  const blocked = plan?.blocked_row ? rows[plan.blocked_row - 1] : undefined;
  const results = new Map(
    plan?.results.flatMap((item) =>
      "person_id" in item && "roles" in item ? [[item.person_id, item.roles] as const] : [],
    ),
  );
  return (
    <CommandForm
      title={t("people.action")}
      values={body}
      onClose={close}
      recoverable
      onSaved={saved}
      submitLabel={t("people.apply")}
      disabled={!role || query.isFetching || query.isError || !plan?.confirmation_available}
      onSubmit={() => actions.batch({ ...body, expected_revision: plan?.preview_revision ?? "" })}
    >
      <ChoiceGroup
        showLabel
        label={t("people.count", { count: rows.length })}
        value={operation}
        onChange={change}
        options={[
          { value: "add", label: t("people.addRole") },
          { value: "remove", label: t("people.removeRole") },
        ]}
      />
      <ChoiceGroup<Role | "">
        showLabel
        label={t("people.role")}
        options={roles.map((value) => ({ value, label: t(`people.${value}` as const) }))}
        value={role}
        onChange={choose}
      />
      {query.isFetching ? (
        <LoadingState layout="inline" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : plan && !plan.confirmation_available ? (
        <p role="alert">
          {t("people.blocked", {
            person: blocked ? name(blocked) : t("people.count", { count: rows.length }),
          })}
        </p>
      ) : null}
      {plan?.confirmation_available && <strong>{t("people.after")}</strong>}
      <ul className="ui-plain-list">
        {rows.map((row) => (
          <RecordRow key={row.id} title={name(row)}>
            <ValueGroup>
              <ValueText>
                {results
                  .get(row.id)
                  ?.map((item) => t(`people.${item}` as const))
                  .join(", ")}
              </ValueText>
              <PersonCode code={row.record_code} />
            </ValueGroup>
          </RecordRow>
        ))}
      </ul>
    </CommandForm>
  );
}
