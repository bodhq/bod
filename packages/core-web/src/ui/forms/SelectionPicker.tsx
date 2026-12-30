import type { ReactNode } from "react";
import type { PickerChoice } from "./ChoicePicker";

import { useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { Stack, SupportingText } from "../layout/Flow";
import { FormGrid } from "../layout/FormGrid";
import { MoreRows } from "../navigation/LoadMore";
import { NavigationButton } from "../navigation/NavigationButton";
import { searchText } from "../search";
import { Checkbox, GroupCheckbox } from "./Checkbox";
import { Input } from "./Input";
import { Select } from "./Select";

interface SelectionProps {
  label: string;
  value: string[];
  onChange: (selection: string[]) => void;
  options: PickerChoice[];
  renderLabel?: (choice: PickerChoice) => ReactNode;
  selectedLabels?: Record<string, string>;
  limit?: number;
  bulk?: boolean;
  groups?: { id: string; label: string; category?: string; members: ReadonlySet<string> }[];
}

const size = 12;

// pro vice polozek s prehledem vyberu, pro jednu hodnotu pouzij Select.
export function SelectionPicker({
  label,
  value,
  onChange,
  options,
  renderLabel,
  selectedLabels,
  limit,
  bulk,
  groups,
}: SelectionProps) {
  const { t } = useTranslation();
  const [query, search] = useState("");
  const [scope, setScope] = useState("");
  const [review, setReview] = useState<string[] | null>(null);
  const [offset, setOffset] = useState(0);
  const checked = new Set(value);
  const group = groups?.find((row) => row.id === scope);
  const labels = new Map(options.map((row) => [row.value, row.label]));
  const pool = review
    ? [...new Set([...review, ...value])].map((id) => ({
        value: id,
        label: labels.get(id) || selectedLabels?.[id] || t("records.pickerUnknown"),
      }))
    : options;
  const terms = searchText(query).split(/\s+/).filter(Boolean);
  const matches = pool.filter(
    (option) =>
      (review || !scope || group?.members.has(option.value)) &&
      terms.every((term) => searchText(option.label).includes(term)),
  );
  const start = offset < matches.length ? offset : 0;
  const page = matches.slice(0, start + size);
  const ids = new Set(matches.map((item) => item.value));
  const marked = matches.filter((row) => checked.has(row.value)).length;
  const all = marked > 0 && marked === matches.length;
  const full = limit !== undefined && value.length >= limit;
  const reviewLabel = review
    ? t("records.showOptions")
    : limit !== undefined
      ? t("records.viewSelection")
      : t("records.reviewSelection", { count: value.length });
  return (
    <fieldset className="ui-stack" data-compact="true" aria-label={label}>
      <div className="ui-inline-summary">
        <Stack spacing="label">
          <strong>
            {review && limit === undefined
              ? t("records.selectionSummary", { label, count: value.length })
              : label}
          </strong>
          {limit !== undefined && (
            <SupportingText role="status">
              {t("records.selectionLimit", { count: value.length, limit })}
            </SupportingText>
          )}
        </Stack>
        <NavigationButton
          aria-label={reviewLabel}
          size="default"
          disabled={!value.length && !review}
          aria-pressed={!!review}
          onClick={() => {
            setReview(review ? null : value);
            search("");
            setOffset(0);
          }}
        >
          {reviewLabel}
        </NavigationButton>
      </div>
      {(pool.length > size || query !== "" || !!groups?.length || !!scope) && (
        <FormGrid layout="filters">
          <Input
            type="search"
            aria-label={t("records.searchOptions", { label })}
            placeholder={t("records.searchList")}
            value={query}
            onChange={(e) => {
              search(e.target.value);
              setOffset(0);
            }}
          />
          {!review && (!!groups?.length || !!scope) && (
            <Select
              searchable
              aria-label={t("records.filterOptions")}
              value={scope}
              onValueChange={(id) => {
                setScope(id);
                search("");
                setOffset(0);
              }}
            >
              <option value="">{t("records.allOptions")}</option>
              {groups?.map((row) => (
                <option data-category={row.category} key={row.id} value={row.id}>
                  {row.label}
                </option>
              ))}
            </Select>
          )}
        </FormGrid>
      )}
      <Stack spacing="label" className="ui-picker-options">
        {!review && !!matches.length && (bulk || group) && (
          <GroupCheckbox
            some={marked > 0}
            checked={all}
            disabled={!all && limit !== undefined && value.length + matches.length - marked > limit}
            label={t("records.selectMatches", { count: matches.length })}
            onChange={() =>
              onChange(all ? value.filter((id) => !ids.has(id)) : [...new Set([...value, ...ids])])
            }
          />
        )}
        {page.length ? (
          <ul className="ui-plain-list ui-picker-grid">
            {page.map((row) => (
              <li key={row.value}>
                <Checkbox
                  label={renderLabel?.(row) ?? row.label}
                  checked={checked.has(row.value)}
                  disabled={!checked.has(row.value) && (full || !labels.has(row.value))}
                  onChange={(event) =>
                    onChange(
                      event.target.checked
                        ? [...value, row.value]
                        : value.filter((id) => id !== row.value),
                    )
                  }
                />
              </li>
            ))}
          </ul>
        ) : (
          <p role="status">{t("records.noOptions")}</p>
        )}
      </Stack>
      {matches.length > size && (
        <MoreRows
          label={label}
          total={matches.length}
          pageSize={size}
          offset={start}
          onChange={setOffset}
        />
      )}
    </fieldset>
  );
}
