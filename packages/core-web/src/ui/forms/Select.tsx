import type { ButtonHTMLAttributes, ReactNode } from "react";

import { Combobox } from "@base-ui/react/combobox";
import { Select as ListSelect } from "@base-ui/react/select";
import { Check, type LucideIcon } from "lucide-react";
import { forwardRef, useCallback, useId, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { LoadMore, type LoadMoreProps } from "../navigation/LoadMore";
import { MenuChevron } from "../navigation/MenuChevron";
import { observeScrollEdges } from "../navigation/scroll-edges";
import { PopupBounds } from "../overlays/PopupBounds";
import { observeSurfaceHeight } from "../overlays/surface-height";
import { ChoiceGroup } from "./ChoiceGroup";
import { Field, type FieldProps, fieldDescription } from "./Field";
import { SearchControl } from "./SearchControl";
import {
  matchesOption,
  type SelectCategory,
  type SelectOption,
  selectCategories,
  selectOptions,
} from "./select-options";

function bindSelectPopup(panel: HTMLDivElement | null) {
  if (panel) return observeSurfaceHeight(panel);
}

export interface SelectProps
  extends Omit<
      ButtonHTMLAttributes<HTMLButtonElement>,
      "value" | "defaultValue" | "onChange" | "children"
    >,
    FieldProps {
  value: string | number;
  onValueChange: (value: string) => void;
  children: ReactNode;
  required?: boolean;
  searchable?: boolean;
  continuation?: LoadMoreProps;
  variant?: "field" | "navigation";
  icon?: LucideIcon;
  autoComplete?: string;
}

// rezervuj misto i u nevybrane polozky, aby se text pri zmene nezalomil jinak
function SelectionMark() {
  return <Check className="ui-select-indicator" size={16} aria-hidden="true" />;
}

function optionRow(item: SelectOption, compact: boolean) {
  return (
    <Combobox.Item
      key={item.value}
      value={item}
      disabled={item.disabled}
      className="nav-link ui-select-option"
    >
      <span lang={item.lang}>{compact && item.shortLabel ? item.shortLabel : item.label}</span>
      <SelectionMark />
    </Combobox.Item>
  );
}

function renderOption(item: SelectOption) {
  return optionRow(item, false);
}

function renderGroupedOption(item: SelectOption) {
  return optionRow(item, true);
}

function renderCategory(group: SelectCategory) {
  return (
    <Combobox.Group key={group.label} items={group.items} className="ui-selection-list">
      {group.label && (
        <Combobox.GroupLabel className="ui-option-heading">
          {group.label}
          <span aria-hidden="true">{group.items.length}</span>
        </Combobox.GroupLabel>
      )}
      <Combobox.Collection>{renderGroupedOption}</Combobox.Collection>
    </Combobox.Group>
  );
}

// pro dlouhy seznam s hledanim, kratkou sadu zobraz primo pres ChoiceGroup.
export const Select = forwardRef<HTMLButtonElement, SelectProps>(function Select(
  {
    id,
    label,
    description,
    error,
    fieldWidth,
    className,
    value,
    onValueChange,
    children,
    required,
    disabled,
    searchable,
    continuation,
    variant = "field",
    icon: Icon,
    name,
    form,
    autoComplete,
    "aria-describedby": describedBy,
    "aria-invalid": invalid,
    ...triggerProps
  },
  ref,
) {
  const { t } = useTranslation();
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const options = selectOptions(children);
  const current = options.find((option) => option.value === String(value));
  const selected = required && value === "" ? null : (current ?? null);
  const groups = selectCategories(options);
  const categories = groups.filter((group) => group.label);
  const grouped = categories.length > 1;
  const [category, setCategory] = useState("");
  const active = grouped && categories.find((group) => group.label === category);
  const filterable = grouped || !!continuation || (searchable ?? options.length > 10);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const bindTrigger = useCallback(
    (element: HTMLButtonElement | null) => {
      setContainer(element?.closest("dialog") ?? null);
      if (typeof ref === "function") ref(element);
      else if (ref) ref.current = element;
    },
    [ref],
  );
  const control = {
    ...triggerProps,
    tabIndex: triggerProps.tabIndex ?? 0,
    ref: bindTrigger,
    id: fieldId,
    className:
      variant === "navigation"
        ? "nav-link ui-navigation-button ui-select-control"
        : "ui-control ui-select-control",
    "data-size": variant === "navigation" ? "default" : undefined,
    "aria-invalid": invalid ?? Boolean(error),
    "aria-describedby": fieldDescription(fieldId, description, error, describedBy),
  };
  const offsetScale = variant === "navigation" ? 2 : 1;
  const root = { name, form, required, disabled, modal: false };
  const content = (
    <>
      {Icon && <Icon size={18} aria-hidden="true" />}
      <span className="ui-select-value" lang={current?.lang}>
        {current?.label ?? t("records.select")}
      </span>
      <MenuChevron />
    </>
  );
  return (
    <Field
      id={fieldId}
      label={label}
      description={description}
      error={error}
      fieldWidth={fieldWidth}
      className={className}
    >
      {filterable ? (
        <Combobox.Root<SelectOption>
          {...root}
          items={active ? active.items : grouped ? groups : options}
          filter={grouped ? matchesOption : undefined}
          onOpenChangeComplete={(open) => {
            if (!open) setCategory("");
          }}
          value={selected}
          onValueChange={(item) => onValueChange(item?.value ?? "")}
          isItemEqualToValue={(a, b) => a.value === b.value}
        >
          <Combobox.Trigger {...control}>{content}</Combobox.Trigger>
          <Combobox.Portal container={container ?? undefined}>
            <PopupBounds>
              {(bounds) => (
                <Combobox.Positioner
                  {...bounds}
                  sideOffset={bounds.sideOffset * offsetScale}
                  className="ui-select-positioner"
                  positionMethod="fixed"
                  collisionBoundary={[]}
                  align="start"
                >
                  <Combobox.Popup
                    ref={bindSelectPopup}
                    className="ui-panel ui-select-popup"
                    data-categories={grouped || undefined}
                  >
                    <SearchControl variant="results">
                      <Combobox.Input
                        className="ui-control"
                        aria-label={t("select.search")}
                        placeholder={t("select.placeholder")}
                        autoComplete="off"
                      />
                    </SearchControl>
                    {grouped && (
                      <ChoiceGroup
                        variant="categories"
                        label={t("select.categories")}
                        value={active ? active.label : ""}
                        onChange={setCategory}
                        options={[
                          { value: "", label: t("select.all") },
                          ...categories.map(({ label }) => ({ value: label, label })),
                        ]}
                      />
                    )}
                    <div ref={observeScrollEdges} className="ui-select-list">
                      {!continuation?.hasMore && (
                        <Combobox.Empty className="ui-select-empty">
                          {t("select.empty")}
                        </Combobox.Empty>
                      )}
                      <Combobox.List className="ui-selection-list">
                        {!grouped ? renderOption : active ? renderGroupedOption : renderCategory}
                      </Combobox.List>
                      {continuation && <LoadMore {...continuation} />}
                    </div>
                  </Combobox.Popup>
                </Combobox.Positioner>
              )}
            </PopupBounds>
          </Combobox.Portal>
        </Combobox.Root>
      ) : (
        <ListSelect.Root
          {...root}
          autoComplete={autoComplete}
          items={options}
          value={selected?.value ?? null}
          onValueChange={(next) => onValueChange(next ?? "")}
        >
          <ListSelect.Trigger {...control}>{content}</ListSelect.Trigger>
          <ListSelect.Portal container={container ?? undefined}>
            <PopupBounds>
              {(bounds) => (
                <ListSelect.Positioner
                  {...bounds}
                  sideOffset={bounds.sideOffset * offsetScale}
                  className="ui-select-positioner"
                  positionMethod="fixed"
                  collisionBoundary={[]}
                  align="start"
                  alignItemWithTrigger={false}
                >
                  <ListSelect.Popup
                    ref={bindSelectPopup}
                    className="ui-panel ui-select-popup"
                    data-variant={variant}
                  >
                    <ListSelect.List
                      ref={observeScrollEdges}
                      className="ui-selection-list ui-select-list"
                    >
                      {options.map((item) => (
                        <ListSelect.Item
                          key={item.value}
                          value={item.value}
                          label={item.label}
                          disabled={item.disabled}
                          className="nav-link ui-select-option"
                        >
                          <ListSelect.ItemText lang={item.lang}>{item.label}</ListSelect.ItemText>
                          <SelectionMark />
                        </ListSelect.Item>
                      ))}
                    </ListSelect.List>
                  </ListSelect.Popup>
                </ListSelect.Positioner>
              )}
            </PopupBounds>
          </ListSelect.Portal>
        </ListSelect.Root>
      )}
    </Field>
  );
});
