import type { VersionOverview } from "@bod/api-client/types.gen";
import type { GroupContext } from "@bod/school";
import type { PermanentScope } from "../permanent-export";

import {
  Button,
  ChoiceGroup,
  Dialog,
  EmptyState,
  ErrorState,
  FormActions,
  Select,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { usePermanentExport } from "../hooks/usePermanentExport";
import { useTimetablePrint } from "../hooks/useTimetablePrint";
import { PermanentTimetableSheet } from "./PermanentTimetableSheet";

type Props = {
  overview: VersionOverview;
  initialGroup: string;
  initialTeacher: string;
  groupContext: GroupContext;
};

export function PermanentTimetableExport(props: Props) {
  const { t } = useTranslation("timetable");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t("permanent.open")}
      </Button>
      {open && <ExportDialog {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

function ExportDialog({
  overview,
  initialGroup,
  initialTeacher,
  groupContext,
  onClose,
}: Props & { onClose: () => void }) {
  const { t } = useTranslation("timetable");
  const model = usePermanentExport(overview, initialGroup, initialTeacher, groupContext);
  const { content, pending, error, print } = useTimetablePrint(
    `${t("permanent.title")} ${model.selected?.label ?? ""}`,
    model.ready,
  );
  return (
    <Dialog
      open
      size="wide"
      title={t("permanent.open")}
      description={t("permanent.hint")}
      onClose={onClose}
      busy={pending}
    >
      <div className="ui-stack">
        <ChoiceGroup
          variant="filter"
          label={t("permanent.scope")}
          value={model.scope}
          onChange={(value) => model.setScope(value as PermanentScope)}
          options={(["group", "teacher", "room"] as const).map((value) => ({
            value,
            label: t(`permanent.${value}`),
          }))}
        />
        <div className="ui-form-grid" data-layout="filters">
          <Select
            searchable
            label={t(`permanent.${model.scope}`)}
            value={model.selected?.value ?? ""}
            onValueChange={model.setEntity}
            disabled={pending || !model.choices.length}
          >
            {model.choices.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </Select>
          {overview.cycle_weeks.length > 1 &&
            (overview.cycle_weeks.length <= 3 ? (
              <ChoiceGroup
                variant="filter"
                label={t("permanent.weeks")}
                value={model.week}
                onChange={model.setWeek}
                options={[
                  { value: "", label: t("permanent.allWeeks") },
                  ...[...overview.cycle_weeks]
                    .sort((a, b) => a.position - b.position)
                    .map((week) => ({
                      value: week.id,
                      label: t("loads.week", { code: week.code }),
                    })),
                ]}
              />
            ) : (
              <Select
                label={t("permanent.weeks")}
                value={model.week}
                onValueChange={model.setWeek}
                disabled={pending}
              >
                <option value="">{t("permanent.allWeeks")}</option>
                {[...overview.cycle_weeks]
                  .sort((a, b) => a.position - b.position)
                  .map((week) => (
                    <option key={week.id} value={week.id}>
                      {t("loads.week", { code: week.code })}
                    </option>
                  ))}
              </Select>
            ))}
        </div>

        {model.groupLimited && <p role="status">{t("permanent.groupLimited")}</p>}
        {model.ready && model.selected ? (
          <PermanentTimetableSheet
            content={content}
            sheet={model.sheet}
            scope={model.scope}
            name={model.selected.label}
            plan={overview.plan.name}
            version={overview.version.name}
            status={model.status}
            validFrom={overview.version.valid_from}
            validTo={overview.version.valid_to}
            note={model.groupLimited ? t("permanent.groupLimited") : undefined}
          />
        ) : (
          <EmptyState title={t("permanent.empty")} />
        )}
        {error != null && <ErrorState error={error} onRetry={() => void print()} />}
        <FormActions
          cancelLabel={t("copy.close")}
          onCancel={onClose}
          pending={pending}
          disabled={!model.ready}
          submitLabel={t("export.print")}
          onSubmit={() => void print()}
        />
      </div>
    </Dialog>
  );
}
