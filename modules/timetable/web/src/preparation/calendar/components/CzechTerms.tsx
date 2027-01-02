import { Checkbox, dateLabel, Select, Stack, SupportingText, useTranslation } from "@bod/core";

import {
  type czechTerms,
  districts,
  holidaySource,
  type TermKind,
  termKinds,
} from "../czech-terms";

export function CzechTerms({
  calendar,
  district,
  onDistrict,
  selected,
  onSelect,
}: {
  calendar: NonNullable<ReturnType<typeof czechTerms>>;
  district: string;
  onDistrict: (district: string) => void;
  selected: TermKind[];
  onSelect: (kinds: TermKind[]) => void;
}) {
  const { t } = useTranslation("timetable");
  return (
    <>
      <SupportingText>
        {t("terms.hint")}{" "}
        <a className="ui-link" href={calendar.source} target="_blank" rel="noreferrer">
          {t("terms.source")}
        </a>
        {", "}
        <a className="ui-link" href={holidaySource} target="_blank" rel="noreferrer">
          {t("terms.law")}
        </a>
      </SupportingText>
      <Select searchable label={t("terms.district")} value={district} onValueChange={onDistrict}>
        <option value="">{t("terms.skip")}</option>
        {districts.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </Select>
      <Stack spacing="label">
        {termKinds.map((kind) => {
          const days = calendar.terms[kind];
          const start = days[0],
            end = days.at(-1);
          if (!start || !end) return null;
          return (
            <Checkbox
              key={kind}
              checked={selected.includes(kind)}
              onChange={(event) =>
                onSelect(
                  event.target.checked
                    ? [...selected, kind]
                    : selected.filter((item) => item !== kind),
                )
              }
              label={
                <>
                  <span className="block">{t(`terms.${kind}`)}</span>
                  {kind !== "public" && (
                    <SupportingText as="span">
                      {dateLabel(start)}
                      {end !== start && (
                        <>
                          {kind === "autumn" ? ", " : " – "}
                          {dateLabel(end)}
                        </>
                      )}
                    </SupportingText>
                  )}
                </>
              }
            />
          );
        })}
      </Stack>
    </>
  );
}
