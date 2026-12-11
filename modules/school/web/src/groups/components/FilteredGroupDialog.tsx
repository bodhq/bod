import type { Row } from "@bod/core";

import {
  addDays,
  Checkbox,
  ChoiceGroup,
  DataTable,
  DateRangePicker,
  DetailSection,
  Dialog,
  DisclosureSummary,
  dateLabel,
  ErrorState,
  FormActions,
  Input,
  LoadingState,
  Pagination,
  rowLabel,
  Select,
  StepProgress,
  useDiscardChanges,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";

import { useFilteredGroup } from "../hooks/useFilteredGroup";

export function FilteredGroupDialog({
  open,
  classes,
  studyFields,
  specializations,
  onClose,
  onBack,
  onCreated,
}: {
  open: boolean;
  classes: Row[];
  studyFields: Row[];
  specializations: Row[];
  onClose: () => void;
  onBack: () => void;
  onCreated: (id: string) => void;
}) {
  const { t } = useTranslation("school");
  const m = useFilteredGroup(onCreated);
  const { values, setValues } = m;
  const close = useDiscardChanges(m.dirty && !m.uncertain, m.pending, () => {
    m.reset();
    onClose();
  });
  const options = (rows: Row[]) =>
    rows.map((row) => (
      <option key={String(row.id)} value={String(row.id)}>
        {rowLabel(row)}
      </option>
    ));
  return (
    <Dialog
      open={open}
      onClose={close}
      title={t(m.preview ? "filtered.reviewTitle" : "filtered.title")}
      description={t("filtered.description")}
      size="wide"
    >
      <div className="ui-stack">
        <StepProgress
          steps={[t("filtered.criteria"), t("filtered.review")]}
          current={m.preview ? 1 : 0}
          compactOnNarrow
        />
        {!m.preview ? (
          <>
            <div className="ui-form-grid">
              <Input
                label={t("manual.name")}
                value={values.name}
                maxLength={100}
                required
                disabled={m.pending}
                onChange={(event) => setValues({ ...values, name: event.target.value })}
              />
              <DateRangePicker
                label={t("manual.period")}
                description={t("filtered.periodHint")}
                value={{ from: values.from, to: values.to ? addDays(values.to, -1) : "" }}
                min={m.scope?.interval.start}
                max={m.scope ? addDays(m.scope.interval.end, -1) : undefined}
                disabled={m.pending}
                onChange={({ from, to }) =>
                  setValues({ ...values, from, to: to ? addDays(to, 1) : "" })
                }
              />
            </div>
            <DetailSection title={t("filtered.classes")}>
              <Select
                label={t("filtered.addClass")}
                value=""
                disabled={m.pending || values.classIds.length >= 100}
                onValueChange={(id) => {
                  if (id && !values.classIds.includes(id))
                    setValues({ ...values, classIds: [...values.classIds, id] });
                }}
              >
                <option value="">{t("filtered.chooseClass")}</option>
                {options(classes.filter((row) => !values.classIds.includes(String(row.id))))}
              </Select>
              {values.classIds.length ? (
                <div className="flex flex-wrap gap-3">
                  {values.classIds.map((id) => (
                    <Checkbox
                      key={id}
                      checked
                      label={rowLabel(classes.find((row) => row.id === id) ?? { id })}
                      disabled={m.pending}
                      onChange={() =>
                        setValues({
                          ...values,
                          classIds: values.classIds.filter((value) => value !== id),
                        })
                      }
                    />
                  ))}
                </div>
              ) : (
                <p>{t("filtered.allClasses")}</p>
              )}
            </DetailSection>
            <DetailSection title={t("filtered.gender")}>
              <ChoiceGroup
                label={t("filtered.gender")}
                value={values.gender}
                disabled={m.pending}
                onChange={(gender) => setValues({ ...values, gender })}
                options={[
                  { value: "", label: t("filtered.anyGender") },
                  { value: "female", label: t("filtered.female") },
                  { value: "male", label: t("filtered.male") },
                  { value: "other", label: t("filtered.other") },
                ]}
              />
              {!!values.gender && <p>{t("filtered.genderHint")}</p>}
            </DetailSection>
            <details>
              <DisclosureSummary>{t("filtered.more")}</DisclosureSummary>
              <div className="ui-form-grid" data-layout="filters">
                <Select
                  label={t("navigation.studyFields")}
                  value={values.studyField}
                  disabled={m.pending}
                  onValueChange={(studyField) => setValues({ ...values, studyField })}
                >
                  <option value="">{t("filtered.anyStudyField")}</option>
                  {options(studyFields)}
                </Select>
                <Select
                  label={t("selection.specialization")}
                  value={values.specialization}
                  disabled={m.pending}
                  onValueChange={(specialization) => setValues({ ...values, specialization })}
                >
                  <option value="">{t("selection.allSpecializations")}</option>
                  {options(specializations)}
                </Select>
                <Input
                  label={t("selection.search")}
                  value={values.search}
                  maxLength={100}
                  disabled={m.pending}
                  onChange={(event) => setValues({ ...values, search: event.target.value })}
                />
              </div>
            </details>
          </>
        ) : (
          <DetailSection title={values.name.trim()}>
            <ValueGroup>
              <ValueText>{t("manual.memberCount", { count: m.preview.total })}</ValueText>
              <ValueText>
                {t("filtered.period", {
                  from: dateLabel(m.values.from),
                  to: dateLabel(addDays(m.values.to || m.scope?.interval.end || "", -1)),
                })}
              </ValueText>
            </ValueGroup>
            <p>{t("filtered.snapshot")}</p>
            {m.offset > 0 && m.page.isPending ? (
              <LoadingState>{t("filtered.loading")}</LoadingState>
            ) : (
              <DataTable
                label={t("filtered.students")}
                rows={m.rows ?? []}
                getKey={(row) => `${row.student_id}:${row.class_id}`}
                columns={[
                  {
                    key: "student",
                    label: t("selection.student"),
                    render: (row) => rowLabel(row),
                  },
                  {
                    key: "username",
                    label: t("enrollment.username"),
                    render: (row) => <ValueText>{row.username}</ValueText>,
                  },
                  {
                    key: "class",
                    label: t("selection.class"),
                    render: (row) => <ValueText>{row.class_name}</ValueText>,
                  },
                ]}
              />
            )}
            <Pagination
              label={t("filtered.pages")}
              offset={m.offset}
              count={m.rows?.length ?? 0}
              total={m.preview.total}
              pageSize={m.pageSize}
              pending={m.pending || m.page.isFetching}
              onChange={m.setOffset}
            />
          </DetailSection>
        )}
        {m.error && (
          <ErrorState
            title={m.errorTitle}
            error={m.errorDetail}
            onRetry={m.offset > 0 && m.page.isError ? () => m.page.refetch() : undefined}
          />
        )}
        {m.uncertain && <p role="status">{t("filtered.retryHint")}</p>}
        <FormActions
          onCancel={close}
          dirty={m.dirty && !m.uncertain}
          cancelLabel={m.uncertain ? t("enrollment.close") : undefined}
          onBack={m.preview ? m.back : onBack}
          backDisabled={m.uncertain}
          backLabel={t(m.preview ? "filtered.edit" : "filtered.methodBack")}
          pending={m.pending}
          disabled={
            m.preview ? !m.uncertain && (m.stale || m.page.isFetching || !!m.page.error) : !m.valid
          }
          onSubmit={() => (m.preview ? m.save.mutate() : m.prepare.mutate())}
          submitLabel={t(
            m.preview ? (m.uncertain ? "filtered.retry" : "manual.create") : "filtered.preview",
          )}
        />
      </div>
    </Dialog>
  );
}
