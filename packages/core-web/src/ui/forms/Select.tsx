import type { ButtonHTMLAttributes, ReactNode } from "react";

import { Combobox } from "@base-ui/react/combobox";
import { Select as ListSelect } from "@base-ui/react/select";
import { Check, ChevronDown, type LucideIcon } from "lucide-react";
import { forwardRef, useCallback, useId, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { LoadMore, type LoadMoreProps } from "../navigation/LoadMore";
import { PopupBounds } from "../overlays/PopupBounds";
import { Field, type FieldProps, fieldDescription } from "./Field";
import { selectOptions } from "./select-options";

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
  const filterable = !!continuation || (searchable ?? options.length > 10);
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
  const root = { name, form, required, disabled, modal: false };
  const content = (
    <>
      {Icon && <Icon size={18} aria-hidden="true" />}
      <span className="ui-select-value" lang={current?.lang}>
        {current?.label ?? t("records.select")}
      </span>
      <ChevronDown size={16} className="ui-select-chevron" aria-hidden="true" />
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
        <Combobox.Root
          {...root}
          items={options}
          value={selected}
          onValueChange={(item) => onValueChange(item?.value ?? "")}
          isItemEqualToValue={(a, b) => a.value === b.value}
        >
          <Combobox.Trigger {...control}>{content}</Combobox.Trigger>
          <Combobox.Portal container={container ?? undefined}>
            <PopupBounds gap={12}>
              {(bounds) => (
                <Combobox.Positioner
                  {...bounds}
                  className="ui-select-positioner"
                  positionMethod="fixed"
                  collisionBoundary={[]}
                  align="start"
                >
                  <Combobox.Popup className="ui-panel ui-select-popup">
                    <div className="ui-select-search">
                      <Combobox.Input
                        className="ui-control"
                        aria-label={t("select.search")}
                        placeholder={t("select.search")}
                        autoComplete="off"
                      />
                    </div>
                    {!continuation?.hasMore && (
                      <Combobox.Empty className="ui-select-empty">
                        {t("select.empty")}
                      </Combobox.Empty>
                    )}
                    <div className="ui-select-list">
                      <Combobox.List className="ui-selection-list">
                        {(item: (typeof options)[number]) => (
                          <Combobox.Item
                            key={item.value}
                            value={item}
                            disabled={item.disabled}
                            className="nav-link ui-select-option"
                          >
                            <span lang={item.lang}>{item.label}</span>
                            <Combobox.ItemIndicator className="ui-select-indicator">
                              <Check size={16} />
                            </Combobox.ItemIndicator>
                          </Combobox.Item>
                        )}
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
            <PopupBounds gap={12}>
              {(bounds) => (
                <ListSelect.Positioner
                  {...bounds}
                  className="ui-select-positioner"
                  positionMethod="fixed"
                  collisionBoundary={[]}
                  align="start"
                  alignItemWithTrigger={false}
                >
                  <ListSelect.Popup className="ui-panel ui-select-popup">
                    <ListSelect.List className="ui-selection-list ui-select-list">
                      {options.map((item) => (
                        <ListSelect.Item
                          key={item.value}
                          value={item.value}
                          label={item.label}
                          disabled={item.disabled}
                          className="nav-link ui-select-option"
                        >
                          <ListSelect.ItemText lang={item.lang}>{item.label}</ListSelect.ItemText>
                          <ListSelect.ItemIndicator className="ui-select-indicator">
                            <Check size={16} />
                          </ListSelect.ItemIndicator>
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
