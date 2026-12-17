import type { PersonCreate, PersonRead } from "@bod/api-client";

import {
  Button,
  ButtonLink,
  CommandForm,
  DetailList,
  DetailSection,
  ErrorState,
  Input,
  LoadingState,
  Panel,
  PanelHeader,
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

type Props = { close: () => void; saved: (person: PersonRead) => void };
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
  const roles = useQuery({
    ...peopleQueries.roles(id),
    enabled: !!person && !person.redirected_to_id && can("school.manage"),
  });
  const registry = useQuery({
    ...registryQueries.students(true, person?.record_code),
    enabled: !!person && !person.redirected_to_id && can("registry.manage"),
  });
  const student = can("registry.manage")
    ? registry.data?.find((row) => row.person_id === id)
    : undefined;
  const account = useAccountIdentity(person?.redirected_to_id ? "" : (person?.account_id ?? ""));
  if (id === "new") return <PersonForm {...props} />;
  const back = (
    <Button variant="secondary" onClick={props.close}>
      {t("people.all")}
    </Button>
  );
  if (!person || query.error || person.redirected_to_id)
    return (
      <Panel className="ui-stack">
        {back}
        {query.error ? (
          <ErrorState error={query.error} onRetry={query.refetch} />
        ) : person?.redirected_to_id ? (
          <>
            <p>{t("people.redirected")}</p>
            <ButtonLink href={personHref(person.redirected_to_id)}>{t("people.open")}</ButtonLink>
          </>
        ) : (
          <LoadingState />
        )}
      </Panel>
    );
  if (editing)
    return (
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
  if (issuing)
    return (
      <IssueAccounts
        roles={issuing}
        recipients={[
          {
            person_id: id,
            first_name: person.first_name ?? "",
            last_name: person.last_name ?? "",
          },
        ]}
        onClose={() => issue(undefined)}
      />
    );
  const schoolRoles = can("school.manage") ? (roles.data?.roles ?? []) : [];
  const allowed = schoolRoles.filter(
    (role): role is IssueRole => role === "teacher" || role === "parent" || role === "student",
  );
  const canIssue =
    person.is_active &&
    !person.account_id &&
    allowed.length > 0 &&
    can("accounts.issue") &&
    (can("accounts.roles.assign") || can("roles.manage")) &&
    !roles.isError &&
    (!can("registry.manage") ||
      (registry.isSuccess && (!student || canIssueStudentAccount(student))));
  const name =
    [person.first_name, person.last_name].filter(Boolean).join(" ") ||
    person.display_name ||
    person.record_code;
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={
          <ProfilePreview name={name} username={account?.username} avatarUrl={account?.avatarUrl} />
        }
        description={<PersonCode code={person.record_code} />}
        actions={
          <>
            {back}
            <Button
              disabled={can("registry.manage") && !registry.isSuccess}
              onClick={() => edit(true)}
            >
              {t("people.update")}
            </Button>
          </>
        }
      />
      {can("registry.manage") && registry.isError && (
        <ErrorState error={registry.error} onRetry={registry.refetch} />
      )}
      {(can("school.manage") || student) && (
        <DetailSection
          title={t("people.schoolStatus")}
          actions={
            <>
              {student && (
                <ButtonLink variant="secondary" href={registryHref(student.id)}>
                  {t("people.showRegistry")}
                </ButtonLink>
              )}
              {schoolRoles.includes("student") &&
                can("users.manage") &&
                (student || person.account_id) && (
                  <ButtonLink variant="secondary" href={familyHref(person.id)}>
                    {t("families.edit")}
                  </ButtonLink>
                )}
              {can("school.manage") && (
                <Button variant="secondary" onClick={() => onRoles(person)}>
                  {t("people.roles")}
                </Button>
              )}
            </>
          }
        >
          {can("school.manage") ? (
            roles.isError ? (
              <ErrorState error={roles.error} onRetry={roles.refetch} />
            ) : roles.isPending ? (
              <LoadingState layout="inline" />
            ) : (
              <p>
                {schoolRoles.map((role) => t(`people.${role}` as const)).join(", ") ||
                  t("people.noRoles")}
              </p>
            )
          ) : (
            <p>{t("registry.title")}</p>
          )}
        </DetailSection>
      )}
      <DetailSection title={t("people.contactDetails")}>
        <DetailList
          layout="columns"
          items={[
            { key: "email", label: t("people.email"), value: person.email || t("people.blank") },
            { key: "phone", label: t("people.phone"), value: person.phone || t("people.blank") },
          ]}
        />
      </DetailSection>
      <DetailSection
        title={t("people.access")}
        actions={
          <>
            {person.account_id && can("users.manage") && (
              <ButtonLink
                variant="secondary"
                href={`/app/settings/access?section=accounts&account=${encodeURIComponent(person.account_id)}`}
              >
                {t("people.showAccount")}
              </ButtonLink>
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
      values={data}
      onClose={close}
      recoverable
      disabled={!fields.first_name || !fields.last_name}
      onSubmit={() =>
        base
          ? actions.edit(base.id, { ...fields, expected_revision: base.revision })
          : actions.create({ ...fields, record_code: data.code.trim() || null })
      }
      onSaved={(item) => saved(item as PersonRead)}
    >
      {protectName && <p>{t("people.registeredName")}</p>}
      {!base && can("registry.manage") && <p>{t("people.newStudent")}</p>}
      <div className="ui-form-grid">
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
      </div>
    </CommandForm>
  );
}
