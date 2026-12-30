import type { PersonCreate, PersonRead } from "@bod/api-client";

import {
  addDays,
  Button,
  Checkbox,
  CommandForm,
  DateText,
  DetailList,
  DetailSection,
  Dialog,
  ErrorState,
  FormGrid,
  Input,
  LoadingState,
  NavigationLink,
  Panel,
  PanelHeader,
  PanelToolbar,
  ProfilePreview,
  Select,
  useAccountIdentity,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { registryQueries } from "../../registry/api";
import { IssueAccounts, type IssueRole } from "../../registry/students/components/IssueAccounts";
import { canIssueStudentAccount, studentAccountLabel } from "../../registry/students/identity";
import { familyHref, personHref, registryHref } from "../../workspace/school-navigation";
import { peopleQueries, usePeopleActions } from "../api";
import { PersonCode } from "./PersonCode";
import { PersonMatches, usePersonMatches } from "./PersonMatches";

type Props = { close: () => void; saved: (personId: string) => void };

export function PersonDetails({
  id,
  onRoles,
  ...props
}: Props & { id: string; onRoles: (person: PersonRead) => void }) {
  const { t } = useTranslation("school");
  const can = usePermissions();
  const [editing, edit] = useState(false);
  const [issuing, issue] = useState<IssueRole[]>();
  const query = useQuery({ ...peopleQueries.person(id), enabled: id !== "new" });
  const person = query.data;
  const context = useQuery({ ...peopleQueries.context(id), enabled: id !== "new" });
  const profile = context.data;
  const registry = useQuery(
    registryQueries.student(can("registry.manage") ? (profile?.registry_student_id ?? "") : ""),
  );
  const student = registry.data;
  const account = useAccountIdentity(person?.redirected_to_id ? "" : (person?.account_id ?? ""));
  if (id === "new") return <PersonForm {...props} />;
  if (!person || query.error || person.redirected_to_id)
    return (
      <Dialog showCancel open size="wide" title={t("people.title")} onClose={props.close}>
        {query.error ? (
          <ErrorState error={query.error} onRetry={query.refetch} />
        ) : person?.redirected_to_id ? (
          <>
            <p>{t("people.redirected")}</p>
            <NavigationLink href={personHref(person.redirected_to_id)}>
              {t("people.open")}
            </NavigationLink>
          </>
        ) : (
          <LoadingState />
        )}
      </Dialog>
    );
  const editDialog = editing && (
    <PersonForm
      existing={person}
      protectName={!!student}
      close={() => edit(false)}
      saved={(next) => {
        edit(false);
        props.saved(next);
      }}
    />
  );
  const issueDialog = issuing && (
    <IssueAccounts
      roles={issuing}
      reactivate={profile?.account_status === "pending"}
      recipients={[
        {
          person_id: id,
          username: account?.username,
          first_name: person.first_name ?? "",
          last_name: person.last_name ?? "",
        },
      ]}
      onClose={() => issue(undefined)}
    />
  );
  const schoolRoles = profile?.school_roles ?? [];
  const allowed = (profile?.delegable_role_codes ?? [])
    .filter((code) => code !== "admin")
    .sort((a, b) => Number(schoolRoles.includes(b)) - Number(schoolRoles.includes(a)));
  const canIssue =
    person.is_active &&
    !person.account_id &&
    allowed.length > 0 &&
    can("accounts.issue") &&
    (can("accounts.roles.assign") || can("roles.manage")) &&
    context.isSuccess &&
    profile?.account_status === "missing" &&
    (!profile.registry_student_id ||
      (registry.isSuccess && !!student && canIssueStudentAccount(student)));
  const name =
    [person.first_name, person.last_name].filter(Boolean).join(" ") ||
    person.display_name ||
    person.record_code;
  return (
    <>
      <Dialog showCancel open size="wide" title={name} onClose={props.close}>
        <Panel stack>
          <PanelHeader
            title={
              <ProfilePreview
                name={name}
                username={account?.username}
                avatarUrl={account?.avatarUrl}
              />
            }
            description={<PersonCode code={person.record_code} />}
          />
          <PanelToolbar>
            <Button
              disabled={
                !context.isSuccess || (!!profile?.registry_student_id && !registry.isSuccess)
              }
              onClick={() => edit(true)}
            >
              {t("people.update")}
            </Button>
          </PanelToolbar>
          {context.isError && <ErrorState error={context.error} onRetry={context.refetch} />}
          {can("registry.manage") && registry.isError && (
            <ErrorState error={registry.error} onRetry={registry.refetch} />
          )}
          {(can("school.manage") || student) && (
            <DetailSection
              title={t("people.schoolStatus")}
              actions={
                <>
                  {student && (
                    <NavigationLink href={registryHref(student.id)}>
                      {t("people.showRegistry")}
                    </NavigationLink>
                  )}
                  {schoolRoles.includes("student") && can("school.manage") && (
                    <NavigationLink href={familyHref(person.id)}>
                      {t("families.edit")}
                    </NavigationLink>
                  )}
                  {can("school.manage") && (
                    <Button variant="secondary" onClick={() => onRoles(person)}>
                      {t("people.roles")}
                    </Button>
                  )}
                </>
              }
            >
              {context.isPending ? (
                <LoadingState layout="inline" />
              ) : (
                <p>
                  {schoolRoles
                    .map((role) =>
                      role === "student" ||
                      role === "parent" ||
                      role === "teacher" ||
                      role === "employee" ||
                      role === "contact"
                        ? t(`people.${role}` as const)
                        : role,
                    )
                    .join(", ") || t("people.noRoles")}
                </p>
              )}
              {!!profile?.classes.length && (
                <DetailList
                  items={profile.classes.map((c, index) => ({
                    key: c.class_id + index,
                    label: t(c.role === "teacher" ? "people.classTeacher" : "people.student"),
                    value: (
                      <>
                        {c.name} {c.valid_from && <DateText value={c.valid_from} />}{" "}
                        {c.valid_to && <DateText value={addDays(c.valid_to, -1)} />}
                      </>
                    ),
                  }))}
                />
              )}
              {!!profile?.family.length && (
                <DetailList
                  items={profile.family.map((relative) => ({
                    key: relative.parent_id + relative.student_id,
                    label: relative.name,
                    value: (
                      <>
                        {t(
                          relative.can_request_excuse
                            ? "familyAccess.excuse"
                            : relative.can_read
                              ? "familyAccess.read"
                              : "familyAccess.noActions",
                        )}{" "}
                        {relative.review_required && t("families.review")}
                      </>
                    ),
                  }))}
                />
              )}
            </DetailSection>
          )}
          <DetailSection title={t("people.contactDetails")}>
            <DetailList
              layout="rows"
              items={[
                {
                  key: "email",
                  kind: "email" as const,
                  label: t("people.email"),
                  value: person.email || t("people.blank"),
                },
                {
                  key: "phone",
                  kind: "phone" as const,
                  label: t("people.phone"),
                  value: person.phone || t("people.blank"),
                },
              ]}
            />
          </DetailSection>
          <DetailSection
            title={t("people.access")}
            actions={
              <>
                {person.account_id && can("users.manage") && (
                  <NavigationLink
                    href={`/app/settings/access?section=accounts&account=${encodeURIComponent(person.account_id)}`}
                  >
                    {t("people.showAccount")}
                  </NavigationLink>
                )}
                {can("accounts.issue") &&
                  person.account_id &&
                  profile?.account_status === "pending" && (
                    <Button onClick={() => issue([])}>{t("correction.reissue")}</Button>
                  )}
                {canIssue && <Button onClick={() => issue(allowed)}>{t("registry.issue")}</Button>}
              </>
            }
          >
            <p>
              {t(
                student
                  ? studentAccountLabel(student)
                  : person.account_id
                    ? "people.account"
                    : "people.noAccount",
              )}
            </p>
          </DetailSection>
        </Panel>
      </Dialog>
      {editDialog}
      {issueDialog}
    </>
  );
}

function PersonForm({
  existing,
  protectName,
  close,
  saved,
}: Props & { existing?: PersonRead; protectName?: boolean }) {
  const { t } = useTranslation("school");
  const [base] = useState(existing);
  const can = usePermissions();
  const actions = usePeopleActions();
  const [data, set] = useState({
    first: base?.first_name ?? "",
    last: base?.last_name ?? "",
    display: base?.display_name ?? "",
    email: base?.email ?? "",
    phone: base?.phone ?? "",
    gender: base?.gender ?? "",
    code: base?.record_code ?? "",
  });
  const [roles, setRoles] = useState<
    NonNullable<import("@bod/api-client").SchoolPersonCreate["school_roles"]>
  >([]);
  const matches = usePersonMatches(data.first, data.last, "people", !base);
  const fields = {
    first_name: data.first.trim(),
    last_name: data.last.trim(),
    display_name: data.display.trim() || null,
    email: data.email.trim() || null,
    phone: data.phone.trim() || null,
    gender: (data.gender || null) as PersonCreate["gender"],
  };
  return (
    <CommandForm
      title={t(base ? "people.update" : "people.new")}
      values={{ ...data, roles }}
      onClose={close}
      recoverable
      disabled={!matches.ready || !fields.first_name || !fields.last_name}
      onSubmit={async () => {
        if (base)
          return (await actions.edit(base.id, { ...fields, expected_revision: base.revision })).id;
        const body = { ...fields, record_code: data.code.trim() || null };
        return can("school.manage")
          ? (await actions.create({ ...body, school_roles: roles })).person_id
          : (await actions.createBase(body)).id;
      }}
      onSaved={(item) => saved(String(item))}
    >
      {protectName && <p>{t("people.registeredName")}</p>}
      {!base && can("registry.manage") && <p>{t("people.newStudent")}</p>}
      <FormGrid>
        {(["first", "last", "display", "code", "email", "phone"] as const).map((key) => (
          <Input
            key={key}
            type={key === "email" ? "email" : key === "phone" ? "tel" : "text"}
            required={key === "first" || key === "last"}
            readOnly={
              (key === "code" && !!base) || (protectName && (key === "first" || key === "last"))
            }
            maxLength={key === "code" ? 64 : key === "phone" ? 32 : key === "email" ? 254 : 150}
            label={t(`people.${key}` as const)}
            value={data[key]}
            onChange={(event) => set({ ...data, [key]: event.target.value })}
          />
        ))}
        <Select
          label={t("people.gender")}
          value={data.gender}
          onValueChange={(gender) => set({ ...data, gender })}
        >
          <option value="">{t("people.blank")}</option>
          {(["female", "male", "other"] as const).map((v) => (
            <option key={v} value={v}>
              {t(`people.${v}` as const)}
            </option>
          ))}
        </Select>
      </FormGrid>
      {!base && <PersonMatches model={matches} open={(item) => saved(item.person_id)} />}
      {!base && can("school.manage") && (
        <DetailSection title={t("people.roles")}>
          <FormGrid>
            {(["teacher", "parent", "employee", "contact", "student"] as const).map((role) => (
              <Checkbox
                key={role}
                label={t(`people.${role}` as const)}
                checked={roles.includes(role)}
                onChange={(event) =>
                  setRoles(
                    event.target.checked ? [...roles, role] : roles.filter((item) => item !== role),
                  )
                }
              />
            ))}
          </FormGrid>
        </DetailSection>
      )}
    </CommandForm>
  );
}
