import type {
  AccessGrantCreate,
  AccessGrantRead,
  ParentAccessContextRead,
  StudentAccessRead,
} from "@bod/api-client";

import { zAccessGrantCreate, zRevokeGrant, zStudentAccessWrite } from "@bod/api-client/zod.gen";
import {
  addDays,
  Checkbox,
  ChoiceGroup,
  CommandForm,
  DatePicker,
  DateRangePicker,
  Dialog,
  ErrorState,
  LoadingState,
  RecordPicker,
  recordQueries,
  Textarea,
  today,
  useRecordCatalog,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { familyAccessQueries, useFamilyAccessActions } from "../api";

export function GrantEditor({
  student,
  parent,
  parentName,
  onClose,
}: {
  student: string;
  parent: string;
  parentName: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("school");
  const context = useQuery(familyAccessQueries.context(student, parent));
  return context.data && !context.isError ? (
    <GrantForm
      key={JSON.stringify([student, parent])}
      context={context.data}
      parentName={parentName}
      onClose={onClose}
    />
  ) : (
    <Dialog open title={t("familyAccess.create")} onClose={onClose} showCancel>
      {context.isPending ? (
        <LoadingState />
      ) : (
        <ErrorState error={context.error} onRetry={() => context.refetch()} />
      )}
    </Dialog>
  );
}

function GrantForm({
  context,
  parentName,
  onClose,
}: {
  context: ParentAccessContextRead;
  parentName: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("school");
  const actions = useFamilyAccessActions();
  const [basis] = useState(context);
  const [v, set] = useState({
    relationship: "parent",
    scope: "read",
    access: { from: today(), to: "" },
    recordMode: "all",
    records: { from: today(), to: "" },
    yearMode: "all",
    year: "",
    consent: false,
    source: "",
    mode: "",
  });
  const { getResource } = useRecordCatalog();
  const years = useQuery({
    ...recordQueries.all(getResource("school_years")),
    enabled: v.yearMode === "year",
  });
  const selectedYear = years.data?.find((year) => year.id === v.year);
  const minRecord = selectedYear ? String(selectedYear.starts_on) : undefined;
  const maxRecord = selectedYear ? addDays(String(selectedYear.ends_on), -1) : undefined;
  const withinYear =
    v.yearMode !== "year" ||
    v.recordMode === "all" ||
    (minRecord !== undefined &&
      maxRecord !== undefined &&
      v.records.from >= minRecord &&
      v.records.from <= maxRecord &&
      (!v.records.to || (v.records.to >= minRecord && v.records.to <= maxRecord)));
  const valid =
    withinYear &&
    !!v.access.from &&
    (!v.access.to || v.access.from <= v.access.to) &&
    (v.recordMode === "all" ||
      (!!v.records.from && (!v.records.to || v.records.from <= v.records.to))) &&
    (v.yearMode === "all" || !!v.year) &&
    zAccessGrantCreate.shape.source.safeParse(v.source.trim()).success &&
    (!basis.unrevoked_grant_count || !!v.mode);
  return (
    <CommandForm
      presentation="dialog"
      title={t("familyAccess.create")}
      values={v}
      onClose={onClose}
      disabled={!valid}
      submitLabel={t("familyAccess.save")}
      submitTone={v.mode === "replace" ? "danger" : undefined}
      onSubmit={() =>
        actions.create({
          expected_revision: basis.revision,
          parent_id: basis.parent_id,
          student_id: basis.student_id,
          relationship: v.relationship as AccessGrantCreate["relationship"],
          access_from: v.access.from,
          access_until: v.access.to ? addDays(v.access.to, 1) : null,
          record_from: v.recordMode === "period" ? v.records.from : null,
          record_to: v.recordMode === "period" && v.records.to ? addDays(v.records.to, 1) : null,
          school_year_id: v.yearMode === "year" ? v.year : null,
          can_read: true,
          can_request_excuse: v.scope === "excuse",
          adult_consent: v.consent,
          source: v.source.trim(),
          replace_existing: v.mode === "replace",
        })
      }
    >
      <p>{parentName}</p>
      {!basis.adulthood_known && <p>{t("familyAccess.adulthoodMissing")}</p>}
      <ChoiceGroup
        label={t("familyAccess.relationship")}
        value={v.relationship}
        onChange={(relationship) => set({ ...v, relationship })}
        options={[
          { value: "parent", label: t("familyAccess.parent") },
          { value: "legal_guardian", label: t("familyAccess.guardian") },
          { value: "authorized_contact", label: t("familyAccess.contact") },
        ]}
      />
      <ChoiceGroup
        label={t("familyAccess.scope")}
        value={v.scope}
        onChange={(scope) => set({ ...v, scope })}
        options={[
          { value: "read", label: t("familyAccess.read") },
          { value: "excuse", label: t("familyAccess.excuse") },
        ]}
      />
      <DateRangePicker
        label={t("familyAccess.validity")}
        value={v.access}
        onChange={(access) => set({ ...v, access })}
        allowOpenEnd
      />
      <ChoiceGroup
        label={t("familyAccess.year")}
        value={v.yearMode}
        onChange={(yearMode) => set({ ...v, yearMode, year: "" })}
        options={[
          { value: "all", label: t("familyAccess.allYears") },
          { value: "year", label: t("familyAccess.specificYear") },
        ]}
      />
      {v.yearMode === "year" && (
        <RecordPicker
          resource="school_years"
          label={t("familyAccess.year")}
          value={v.year ? [v.year] : []}
          onChange={(ids) => {
            const next = years.data?.find((year) => year.id === ids[0]);
            set({
              ...v,
              year: ids[0] ?? "",
              records: next ? { from: String(next.starts_on), to: "" } : v.records,
            });
          }}
        />
      )}
      <ChoiceGroup
        label={t("familyAccess.records")}
        value={v.recordMode}
        onChange={(recordMode) => set({ ...v, recordMode })}
        options={[
          { value: "all", label: t("familyAccess.allRecords") },
          { value: "period", label: t("familyAccess.limitedRecords") },
        ]}
      />
      {v.recordMode === "period" && (
        <DateRangePicker
          label={t("familyAccess.records")}
          min={minRecord}
          max={maxRecord}
          value={v.records}
          onChange={(records) => set({ ...v, records })}
          allowOpenEnd
        />
      )}
      {!withinYear && <p role="alert">{t("familyAccess.recordOutsideYear")}</p>}
      <Checkbox
        label={t("familyAccess.consent")}
        checked={v.consent}
        onChange={(event) => set({ ...v, consent: event.target.checked })}
      />
      <p>{t("familyAccess.consentHint")}</p>
      <Textarea
        required
        label={t("familyAccess.source")}
        value={v.source}
        maxLength={zAccessGrantCreate.shape.source.maxLength ?? undefined}
        onChange={(event) => set({ ...v, source: event.target.value })}
      />
      {!!basis.unrevoked_grant_count && (
        <>
          <ChoiceGroup
            label={t("familyAccess.changeMode")}
            value={v.mode}
            onChange={(mode) => set({ ...v, mode })}
            options={[
              { value: "add", label: t("familyAccess.add") },
              { value: "replace", label: t("familyAccess.replace"), tone: "danger" },
            ]}
          />
          <p>{t("familyAccess.replaceHint")}</p>
        </>
      )}
    </CommandForm>
  );
}

export function RevokeGrantForm({
  grant,
  parentName,
  onClose,
}: {
  grant: AccessGrantRead;
  parentName: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("school");
  const actions = useFamilyAccessActions();
  const [reason, setReason] = useState("");
  return (
    <CommandForm
      presentation="dialog"
      title={t("familyAccess.revoke")}
      values={reason}
      onClose={onClose}
      disabled={!zRevokeGrant.shape.reason.safeParse(reason.trim()).success}
      submitTone="danger"
      feedback="revoked"
      submitLabel={t("familyAccess.revoke")}
      onSubmit={() => actions.revoke(grant, reason.trim())}
    >
      <p>{parentName}</p>
      <p>{t("familyAccess.revokeHint")}</p>
      <Textarea
        required
        label={t("familyAccess.revokeReason")}
        value={reason}
        maxLength={zRevokeGrant.shape.reason.maxLength ?? undefined}
        onChange={(event) => setReason(event.target.value)}
      />
    </CommandForm>
  );
}

type StudentAccessProps = {
  context: StudentAccessRead;
  onClose: () => void;
};

export function StudentAccessForm(props: StudentAccessProps) {
  return <StudentVerification key={props.context.student_id} {...props} />;
}

function StudentVerification({ context, onClose }: StudentAccessProps) {
  const { t } = useTranslation("school");
  const actions = useFamilyAccessActions();
  const [basis] = useState(context);
  const [v, set] = useState({
    known: context.adulthood_on ? "known" : "unknown",
    date: context.adulthood_on ?? "",
    source: context.source ?? "",
  });
  return (
    <CommandForm
      presentation="dialog"
      title={t("familyAccess.adulthood")}
      values={v}
      onClose={onClose}
      disabled={
        !zStudentAccessWrite.shape.source.safeParse(v.source.trim()).success ||
        (v.known === "known" && !v.date)
      }
      submitLabel={t("familyAccess.saveAdulthood")}
      onSubmit={() =>
        actions.configure(basis.student_id, {
          expected_revision: basis.revision,
          adulthood_on: v.known === "known" ? v.date : null,
          source: v.source.trim(),
        })
      }
    >
      <p>{t("familyAccess.adulthoodHint")}</p>
      <ChoiceGroup
        label={t("familyAccess.adulthoodDate")}
        value={v.known}
        onChange={(known) => set({ ...v, known })}
        options={[
          { value: "unknown", label: t("familyAccess.unknown") },
          { value: "known", label: t("familyAccess.known") },
        ]}
      />
      {v.known === "known" && (
        <DatePicker
          required
          label={t("familyAccess.adulthoodDate")}
          value={v.date}
          onChange={(date) => set({ ...v, date })}
        />
      )}
      <Textarea
        required
        label={t("familyAccess.adulthoodSource")}
        value={v.source}
        maxLength={zStudentAccessWrite.shape.source.maxLength ?? undefined}
        onChange={(event) => set({ ...v, source: event.target.value })}
      />
    </CommandForm>
  );
}
