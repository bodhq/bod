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
import { useRef, useState } from "react";

import "../permanent-print.css";
import { printPermanentTimetable } from "../print-permanent";
import { usePermanentExport } from "../usePermanentExport";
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
  const content = useRef<HTMLDivElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const print = async () => {
    if (!content.current || !model.ready || pending) return;
    setPending(true);
    setError(null);
    try {
      const printed = await printPermanentTimetable(
        content.current,
        `${t("permanent.title")} ${model.selected?.label ?? ""}`,
      );
      if (!printed) setError(new Error(t("export.popupBlocked")));
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(false);
    }
  };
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
        <p>{t("permanent.format")}</p>
        {model.groupLimited && <p role="status">{t("permanent.groupLimited")}</p>}
        {model.ready && model.selected ? (
          <section
            className="permanent-print-preview"
            aria-label={t("permanent.preview")}
            // biome-ignore lint/a11y/noNoninteractiveTabindex: posouvatelny tiskovy nahled musi byt pristupny klavesnici
            tabIndex={0}
          >
            <div className="permanent-print-pages" ref={content}>
              <PermanentTimetableSheet
                sheet={model.sheet}
                scope={model.scope}
                name={model.selected.label}
                plan={overview.plan.name}
                version={overview.version.name}
                status={model.status}
                validity={model.validity}
                note={model.groupLimited ? t("permanent.groupLimited") : undefined}
              />
            </div>
          </section>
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
