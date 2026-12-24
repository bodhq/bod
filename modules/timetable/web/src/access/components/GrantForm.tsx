import {
  ActiveAccountSearch,
  CommandForm,
  DateRangePicker,
  DateTimeRangePicker,
  EmptyState,
  ErrorState,
  LoadingState,
  NavigationButton,
  RecordRow,
  Select,
  useTranslation,
} from "@bod/core";
import { groupCategory } from "@bod/school";

import { useGrantForm } from "../hooks/useGrantForm";

// pro upravu povereni, zachovej vybrany rozsah i dobu platnosti.
export function GrantForm({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("timetable");
  const form = useGrantForm();
  const { recipient, dates, period, years, year, resources, groups } = form;
  return (
    <CommandForm
      recoverable
      title={t("access.create")}
      presentation="dialog"
      values={form.values}
      submitLabel={t("access.create")}
      onClose={onClose}
      onSaved={() => {
        void form.refresh();
        onClose();
      }}
      disabled={!form.ready}
      onSubmit={form.save}
    >
      <p>{t("access.scope")}</p>
      {!recipient ? (
        <ActiveAccountSearch
          label={t("access.person")}
          action={t("access.select")}
          empty={t("access.noAccounts")}
          onSelect={form.choose}
        />
      ) : (
        <>
          <ul className="ui-plain-list">
            <RecordRow
              title={recipient.name}
              actions={
                <NavigationButton size="default" onClick={() => form.choose(undefined)}>
                  {t("access.replace")}
                </NavigationButton>
              }
            >
              <p>{recipient.username}</p>
            </RecordRow>
          </ul>
          <DateRangePicker
            required
            label={t("access.visibleDates")}
            value={dates}
            onChange={form.setDates}
            description={t("access.datesHint")}
            error={
              years.isSuccess &&
              !!dates.from &&
              !!dates.to &&
              !form.validDates &&
              t("access.invalidDates")
            }
          />
          {years.isError ? (
            <ErrorState error={years.error} onRetry={years.refetch} />
          ) : years.isPending && dates.from ? (
            <LoadingState />
          ) : (
            year &&
            form.validDates &&
            (resources.isError ? (
              <ErrorState error={resources.error} onRetry={resources.refetch} />
            ) : resources.isPending ? (
              <LoadingState />
            ) : groups.length ? (
              <Select
                searchable
                required
                label={t("access.group")}
                description={year.name}
                value={form.group}
                onValueChange={form.select}
              >
                <option value="">{t("access.chooseGroup")}</option>
                {groups.map((group) => (
                  <option key={group.id} data-category={groupCategory(group)} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </Select>
            ) : (
              <EmptyState title={t("access.noGroups")} />
            ))
          )}
          <DateTimeRangePicker
            required
            label={t("access.validity")}
            value={period}
            onChange={form.setPeriod}
            description={t("access.timeHint")}
            error={!!period.from && !!period.to && !form.validPeriod && t("access.invalidInterval")}
          />
        </>
      )}
    </CommandForm>
  );
}
