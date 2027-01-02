import type { PersonChoice, PersonRead, PersonRoleRead, RoleChanges } from "@bod/api-client";

import {
  Badge,
  Button,
  Checkbox,
  ChoiceGroup,
  CommandForm,
  CreateButton,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  LoadMore,
  NavigationButton,
  Panel,
  PanelHeader,
  PanelToolbar,
  RecordRow,
  usePageSeries,
  usePermissions,
  useQueryValue,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { schoolLimits as limits } from "../../limits";
import { peopleQueries, usePeopleActions } from "../api";
import { PersonCode } from "../components/PersonCode";
import { PersonDetails } from "../components/PersonDetails";

type Role = PersonRoleRead["roles"][number];
const roles: Role[] = ["student", "teacher", "parent", "employee", "contact"];

function name(person: PersonRead | PersonChoice) {
  return (
    [person.first_name, person.last_name].filter(Boolean).join(" ") ||
    ("display_name" in person ? person.display_name : null) ||
    person.record_code
  );
}

const selectionLimit = limits.roleChanges;

export function PeopleView() {
  const { t } = useTranslation("school");
  const can = usePermissions();
  const manage = can("school.manage");
  const canCreate = can("people.manage");
  const [term, search] = useState("");

  const [selected, select] = useState<PersonChoice[]>([]);
  const [editing, edit] = useQueryValue("person");
  const [single, open] = useState<PersonRead>();
  const [review, setReview] = useState(false);
  const query = usePageSeries(
    (offset) => ({ ...peopleQueries.list(term.trim(), offset), enabled: true }),
    {
      size: 30,
      count: (p) => p.items.length,
      total: (p) => p.total,
      merge: (pages) => ({ ...pages[0], items: pages.flatMap((p) => p.items) }),
    },
  );
  const ids = new Set(selected.map((row) => row.person_id));
  const visible = query.data?.items ?? [];
  const remaining = visible.filter((row) => !ids.has(row.person_id));
  const pageSelected = visible.length > 0 && remaining.length === 0;
  const personDialog = editing && (
    <>
      <PersonDetails
        key={editing}
        id={editing}
        onRoles={open}
        close={() => edit("")}
        saved={(personId) => {
          edit(personId, {}, { replace: true });
          select([]);
        }}
      />
      {manage && single && single.id === editing && (
        <SchoolRoles key={`roles:${single.id}`} person={single} close={() => open(undefined)} />
      )}
    </>
  );
  const roleDialog = manage && review && (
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
    <Panel stack>
      <PanelHeader variant="page" title={t("people.title")} description={t("people.intro")} />
      <PanelToolbar
        align="end"
        actions={
          canCreate ? (
            <CreateButton onClick={() => edit("new")}>{t("people.new")}</CreateButton>
          ) : undefined
        }
      >
        <Input
          type="search"
          maxLength={limits.peopleSearch}
          label={t("people.search")}
          value={term}
          onChange={(event) => {
            search(event.target.value);
          }}
        />
      </PanelToolbar>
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
                    ? selected.filter(
                        (row) =>
                          !visible.some((visibleRow) => visibleRow.person_id === row.person_id),
                      )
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
      ) : !query.data?.items.length ? (
        <EmptyState title={t("people.empty")} />
      ) : (
        <ul className="ui-plain-list">
          {query.data.items.map((row) => {
            const checked = ids.has(row.person_id);
            return (
              <RecordRow
                key={row.person_id}
                title={
                  manage ? (
                    <Checkbox
                      label={name(row)}
                      checked={checked}
                      disabled={!checked && selected.length >= selectionLimit}
                      onChange={() =>
                        select(
                          checked
                            ? selected.filter((item) => item.person_id !== row.person_id)
                            : [...selected, row],
                        )
                      }
                    />
                  ) : (
                    name(row)
                  )
                }
                actions={
                  <NavigationButton size="default" onClick={() => edit(row.person_id)}>
                    {t("people.open")}
                  </NavigationButton>
                }
              >
                <ValueGroup>
                  {roles
                    .filter((role) => row.school_roles.includes(role))
                    .map((role) => (
                      <Badge kind="role" key={role}>
                        {t(`people.${role}` as const)}
                      </Badge>
                    ))}
                  {(!row.is_active || row.account_status) && (
                    <Badge kind="status">
                      {t(
                        !row.is_active || row.account_status === "inactive"
                          ? "people.inactive"
                          : row.account_status === "pending"
                            ? "people.pending"
                            : row.account_status === "missing"
                              ? "people.noAccount"
                              : "people.account",
                      )}
                    </Badge>
                  )}
                  <PersonCode code={row.record_code} />
                </ValueGroup>
              </RecordRow>
            );
          })}
        </ul>
      )}
      <LoadMore {...query.continuation} />
      {personDialog}
      {roleDialog}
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
  rows: PersonChoice[];
  close: () => void;
  saved: () => void;
}) {
  const { t } = useTranslation("school");
  const [operation, change] = useState<"add" | "remove">("add");
  const [role, choose] = useState<Role | "">("");
  const body: RoleChanges = {
    changes: rows.map((row) => ({ person_id: row.person_id, [operation]: role ? [role] : [] })),
  };
  const query = useQuery(peopleQueries.preview(body, !!role));
  const actions = usePeopleActions();
  const plan = query.data;
  const blocked = plan?.blocked_row ? rows[plan.blocked_row - 1] : undefined;
  const impacts = new Map(
    plan?.impacts.map((item) => [item.person_id, t("people.impact", { ...item })]),
  );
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
      {query.isLoading ? (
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
          <RecordRow key={row.person_id} title={name(row)}>
            <ValueGroup>
              <ValueText>
                {results
                  .get(row.person_id)
                  ?.map((item) => t(`people.${item}` as const))
                  .join(", ")}
              </ValueText>
              <PersonCode code={row.record_code} />
            </ValueGroup>
            {impacts.has(row.person_id) && <p>{impacts.get(row.person_id)}</p>}
          </RecordRow>
        ))}
      </ul>
    </CommandForm>
  );
}
