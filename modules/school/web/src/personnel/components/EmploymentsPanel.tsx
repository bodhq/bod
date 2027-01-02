import type { EmploymentRead, WorkplaceRead } from "@bod/api-client";

import { zEmploymentWrite } from "@bod/api-client/zod.gen";
import {
  Badge,
  Button,
  CommandForm,
  DatePicker,
  DateText,
  DetailList,
  EmptyState,
  ErrorState,
  FormGrid,
  Input,
  LoadingState,
  Panel,
  PanelHeader,
  PanelToolbar,
  RecordRow,
  rowLabel,
  Select,
  Textarea,
  toast,
  useAuthUser,
  usePermissions,
  useRecordOptions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { peopleQueries } from "../../people/api";
import { personnelQueries, usePersonnelActions } from "../api";

const units = zEmploymentWrite.shape.unit.options;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function EmploymentsPanel({
  organizationId,
  workplaces,
}: {
  organizationId: string;
  workplaces: WorkplaceRead[];
}) {
  const { t } = useTranslation("school");
  const can = usePermissions();
  const user = useAuthUser();
  const canRead = can("personnel.read");
  const canWrite = can("personnel.write");
  const canBrowsePeople = can("people.manage");
  const directory = useQuery({
    ...peopleQueries.directory({ purpose: "people" }),
    enabled: canBrowsePeople,
  });
  const accounts = useRecordOptions("users", "person_id");
  const [personId, setPersonId] = useState(() => user?.person_id ?? "");
  const [form, setForm] = useState<EmploymentRead | "new" | null>(null);

  const personOptions = useMemo(() => {
    const items = new Map<string, string>();
    for (const person of directory.data ?? []) {
      items.set(
        person.person_id,
        `${person.last_name ?? ""} ${person.first_name ?? ""}`.trim() || person.record_code,
      );
    }
    for (const account of accounts.rows) {
      const id = String(account.id);
      if (!items.has(id)) items.set(id, rowLabel(account));
    }
    if (user?.person_id && !items.has(user.person_id)) {
      items.set(user.person_id, user.display_name ?? user.username);
    }
    return [...items.entries()];
  }, [directory.data, accounts.rows, user]);

  const validPersonId = uuidPattern.test(personId.trim()) ? personId.trim() : "";
  const query = useQuery(personnelQueries.employments(validPersonId, 0, 50, canRead));
  const rows = query.data ?? [];
  const supersededIds = useMemo(
    () => new Set(rows.map((row) => row.corrects_id).filter((id): id is string => !!id)),
    [rows],
  );
  const workplaceNames = useMemo(
    () => new Map(workplaces.map((item) => [item.id, `${item.code} ${item.name}`])),
    [workplaces],
  );

  return (
    <Panel stack>
      <PanelHeader
        title={t("personnel.employments.title")}
        description={t("personnel.employments.hint")}
      />
      <PanelToolbar
        align="end"
        actions={
          canWrite ? (
            <Button disabled={!organizationId || !validPersonId} onClick={() => setForm("new")}>
              {t("personnel.employments.add")}
            </Button>
          ) : undefined
        }
      >
        {personOptions.length > 0 ? (
          <Select searchable label={t("admin.person")} value={personId} onValueChange={setPersonId}>
            <option value="">{t("admin.choosePerson")}</option>
            {personOptions.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </Select>
        ) : (
          <Input
            label={t("personnel.employments.personId")}
            value={personId}
            onChange={(event) => setPersonId(event.target.value)}
          />
        )}
      </PanelToolbar>

      {!validPersonId ? (
        <EmptyState title={t("personnel.employments.choosePerson")} />
      ) : !canRead ? (
        <EmptyState title={t("personnel.employments.hint")} />
      ) : query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={t("personnel.employments.empty")} />
      ) : (
        <ul className="ui-plain-list">
          {rows.map((row) => {
            const superseded = supersededIds.has(row.id);
            return (
              <RecordRow
                key={row.id}
                title={row.position}
                badge={
                  <Badge kind="status" tone={superseded ? "neutral" : "success"}>
                    {t(
                      superseded
                        ? "personnel.employments.superseded"
                        : "personnel.employments.current",
                    )}
                  </Badge>
                }
                actions={
                  canWrite && !superseded ? (
                    <Button variant="secondary" onClick={() => setForm(row)}>
                      {t("personnel.employments.correct")}
                    </Button>
                  ) : undefined
                }
              >
                <DetailList
                  layout="summary"
                  items={[
                    {
                      key: "version",
                      label: t("admin.version"),
                      value: t("personnel.employments.version", { version: row.version }),
                    },
                    {
                      key: "workplace",
                      label: t("personnel.employments.workplace"),
                      value: workplaceNames.get(row.workplace_id) ?? row.workplace_id,
                    },
                    {
                      key: "amount",
                      label: t("personnel.employments.amount"),
                      value: `${row.amount} ${t(`personnel.employments.unit.${row.unit}`)}`,
                    },
                    {
                      key: "teachingPeriods",
                      label: t("personnel.employments.teachingPeriods"),
                      value: String(row.teaching_periods),
                    },
                    {
                      key: "validity",
                      label: t("admin.period"),
                      value: (
                        <>
                          <DateText value={row.valid_from} />
                          {" – "}
                          {row.valid_to ? (
                            <DateText value={row.valid_to} />
                          ) : (
                            t("personnel.employments.openEnded")
                          )}
                        </>
                      ),
                    },
                    {
                      key: "source",
                      label: t("personnel.employments.source"),
                      value: `${row.source} / ${row.reference}`,
                    },
                    {
                      key: "recorded",
                      label: t("personnel.employments.recordedAt"),
                      value: <DateText value={row.recorded_at} includeTime />,
                    },
                    ...(row.correction_reason
                      ? [
                          {
                            key: "reason",
                            label: t("personnel.employments.correctionReason"),
                            value: row.correction_reason,
                          },
                        ]
                      : []),
                  ]}
                />
              </RecordRow>
            );
          })}
        </ul>
      )}

      {form && organizationId && validPersonId && (
        <EmploymentForm
          organizationId={organizationId}
          personId={validPersonId}
          workplaces={workplaces}
          record={form === "new" ? undefined : form}
          onClose={() => setForm(null)}
        />
      )}
    </Panel>
  );
}

function EmploymentForm({
  organizationId,
  personId,
  workplaces,
  record,
  onClose,
}: {
  organizationId: string;
  personId: string;
  workplaces: WorkplaceRead[];
  record?: EmploymentRead;
  onClose: () => void;
}) {
  const { t } = useTranslation("school");
  const actions = usePersonnelActions();
  const [values, setValues] = useState({
    workplace_id: record?.workplace_id ?? workplaces[0]?.id ?? "",
    position: record?.position ?? "",
    valid_from: record?.valid_from ?? "",
    valid_to: record?.valid_to ?? "",
    amount: record ? String(record.amount) : "1.0",
    unit: (record?.unit ?? "fte") as EmploymentRead["unit"],
    teaching_periods: record ? String(record.teaching_periods) : "0",
    source: record?.source ?? "manual",
    reference: record?.reference ?? "",
    correction_reason: "",
  });

  const amountNumber = Number(values.amount);
  const periodsNumber = Number(values.teaching_periods);
  const valid =
    uuidPattern.test(values.workplace_id.trim()) &&
    !!values.position.trim() &&
    !!values.valid_from &&
    (!values.valid_to || values.valid_from < values.valid_to) &&
    Number.isFinite(amountNumber) &&
    amountNumber > 0 &&
    Number.isInteger(periodsNumber) &&
    periodsNumber >= 0 &&
    !!values.source.trim() &&
    !!values.reference.trim() &&
    (!record || !!values.correction_reason.trim());

  return (
    <CommandForm
      presentation="dialog"
      recoverable
      title={t(record ? "personnel.employments.correct" : "personnel.employments.add")}
      values={values}
      disabled={!valid}
      onClose={onClose}
      onSubmit={() =>
        actions.writeEmployment({
          organization_id: organizationId,
          workplace_id: values.workplace_id.trim(),
          person_id: personId,
          position: values.position.trim(),
          valid_from: values.valid_from,
          valid_to: values.valid_to || null,
          amount: values.amount.trim(),
          unit: values.unit,
          teaching_periods: periodsNumber,
          source: values.source.trim(),
          reference: values.reference.trim(),
          ...(record
            ? {
                corrects_id: record.id,
                expected_revision: record.revision,
                correction_reason: values.correction_reason.trim(),
              }
            : {}),
        })
      }
      onSaved={() => {
        toast.success(
          t(record ? "personnel.employments.corrected" : "personnel.employments.saved"),
        );
        onClose();
      }}
    >
      {workplaces.length > 0 ? (
        <Select
          searchable
          required
          label={t("personnel.employments.workplace")}
          value={values.workplace_id}
          onValueChange={(workplace_id) => setValues({ ...values, workplace_id })}
        >
          <option value="">{t("personnel.employments.chooseWorkplace")}</option>
          {workplaces.map((item) => (
            <option key={item.id} value={item.id}>
              {item.code} {item.name}
            </option>
          ))}
        </Select>
      ) : (
        <Input
          required
          label={t("personnel.employments.workplace")}
          value={values.workplace_id}
          onChange={(event) => setValues({ ...values, workplace_id: event.target.value })}
        />
      )}
      <Input
        required
        maxLength={zEmploymentWrite.shape.position.maxLength ?? undefined}
        label={t("personnel.employments.position")}
        value={values.position}
        onChange={(event) => setValues({ ...values, position: event.target.value })}
      />
      <FormGrid>
        <DatePicker
          required
          label={t("personnel.employments.validFrom")}
          value={values.valid_from}
          onChange={(valid_from) => setValues({ ...values, valid_from })}
        />
        <DatePicker
          label={t("personnel.employments.validTo")}
          value={values.valid_to}
          onChange={(valid_to) => setValues({ ...values, valid_to })}
        />
      </FormGrid>
      <FormGrid>
        <Input
          required
          type="number"
          step="any"
          min="0.0001"
          label={t("personnel.employments.amount")}
          value={values.amount}
          onChange={(event) => setValues({ ...values, amount: event.target.value })}
        />
        <Select
          label={t("personnel.employments.unit")}
          value={values.unit}
          onValueChange={(unit) => setValues({ ...values, unit: unit as EmploymentRead["unit"] })}
        >
          {units.map((unit) => (
            <option key={unit} value={unit}>
              {t(`personnel.employments.unit.${unit}`)}
            </option>
          ))}
        </Select>
        <Input
          required
          type="number"
          min="0"
          step="1"
          label={t("personnel.employments.teachingPeriods")}
          value={values.teaching_periods}
          onChange={(event) => setValues({ ...values, teaching_periods: event.target.value })}
        />
      </FormGrid>
      <FormGrid>
        <Input
          required
          maxLength={zEmploymentWrite.shape.source.maxLength ?? undefined}
          label={t("personnel.employments.source")}
          value={values.source}
          onChange={(event) => setValues({ ...values, source: event.target.value })}
        />
        <Input
          required
          maxLength={zEmploymentWrite.shape.reference.maxLength ?? undefined}
          label={t("personnel.employments.reference")}
          value={values.reference}
          onChange={(event) => setValues({ ...values, reference: event.target.value })}
        />
      </FormGrid>
      {record && (
        <Textarea
          required
          maxLength={500}
          label={t("personnel.employments.correctionReason")}
          value={values.correction_reason}
          onChange={(event) => setValues({ ...values, correction_reason: event.target.value })}
        />
      )}
    </CommandForm>
  );
}
