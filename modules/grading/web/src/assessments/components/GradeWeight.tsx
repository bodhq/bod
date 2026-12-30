import { Input, i18n, useTranslation, ValueText } from "@bod/core";
import { CircleOff, Weight } from "lucide-react";

export const standardScale = ["1", "2", "3", "4", "5"];
export const standardValues = Object.fromEntries(standardScale.map((mark) => [mark, Number(mark)]));

export function isStandardScale(scale: string[]) {
  return (
    scale.length === standardScale.length && scale.every((mark, i) => mark === standardScale[i])
  );
}

export function weightValue(input: string) {
  const decimal = input.trim().replace(",", ".").replace(/^\./, "0.");
  return /^\d{1,8}(?:\.\d{0,4})?$/.test(decimal) && Number(decimal) > 0
    ? decimal.replace(/\.$/, "")
    : "";
}

const formats = new Map<string, Intl.NumberFormat>();

export function formatWeight(weight: string | number) {
  const locale = i18n.language;
  let format = formats.get(locale);
  if (!format) {
    format = new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 4 });
    formats.set(locale, format);
  }
  return format.format(Number(weight));
}

export function useGradeLabel() {
  const { t, i18n } = useTranslation("grading");
  const format = new Intl.NumberFormat(i18n.language, { maximumSignificantDigits: 15 });
  return (mark: string, numeric?: number) => {
    if (numeric == null) return t("uncountedMark", { mark });
    const number = format.format(numeric);
    return mark === number ? mark : t("numericMark", { mark, number });
  };
}

// jako doprovod vahy, presnou hodnotu uved pres GradeWeightValue.
export function GradeWeightIcon({ unmapped }: { unmapped?: boolean }) {
  const Icon = unmapped ? CircleOff : Weight;
  return <Icon aria-hidden="true" />;
}

// pro vypis vahy v textu, samotna ikona hodnotu nenahradi.
export function GradeWeightValue({
  weight,
  unmapped,
}: {
  weight: string | number;
  unmapped?: boolean;
}) {
  const { t } = useTranslation("grading");
  const formatted = formatWeight(weight);
  const label = t("weightValue", { weight: formatted });
  const description = unmapped ? t("uncountedMark", { mark: label }) : label;
  return (
    <ValueText
      className="grading-weight"
      icon={<GradeWeightIcon unmapped={unmapped} />}
      title={description}
    >
      <span className="sr-only">{description}</span>
      <bdi aria-hidden="true">{formatted}</bdi>
    </ValueText>
  );
}

// pro vahu hodnoceni, nezamenuj se samotnou znamkou.
export function GradeWeight({
  label,
  value,
  onChange,
  disabled,
}: {
  label?: string;
  value: string;
  onChange: (weight: string) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation("grading");
  return (
    <Input
      label={label ?? t("weight")}
      inputMode="decimal"
      autoComplete="off"
      required
      disabled={disabled}
      value={value}
      reserveErrors={[t("invalidWeight")]}
      error={value && !weightValue(value) ? t("invalidWeight") : undefined}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

export function formatShare(weight: number, total: number, language: string) {
  const ratio = weight / total;
  const percent = new Intl.NumberFormat(language, { style: "percent", maximumFractionDigits: 2 });
  if (ratio < 0.0001) return `< ${percent.format(0.0001)}`;
  if (ratio > 0.9999 && weight < total) return `> ${percent.format(0.9999)}`;
  return percent.format(ratio);
}
