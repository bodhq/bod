import type { ReactNode } from "react";

import { ChoiceGroup } from "../forms/ChoiceGroup";
import { Select } from "../forms/Select";
import { PanelHeader } from "./Panel";

export function SettingsBrowser({
  label,
  options,
  value,
  onChange,
  children,
}: {
  label: string;
  options: { value: string; label: string; description?: string }[];
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  const current = options.find((option) => option.value === value);
  return (
    <div className="ui-settings-browser">
      <div className="ui-settings-split">
        <ChoiceGroup
          label={label}
          options={options.map(({ value, label }) => ({ value, label }))}
          value={value}
          onChange={onChange}
          layout="list"
          variant="filter"
        />
        <Select
          description={current?.description}
          aria-label={label}
          value={value}
          onValueChange={onChange}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
        <div className="ui-stack" data-compact="true">
          {current && (
            <div className="ui-settings-heading">
              <PanelHeader level="h3" title={current.label} description={current.description} />
            </div>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}

export function SettingsList({ children }: { children: ReactNode }) {
  return <div className="ui-setting-list">{children}</div>;
}

export function SettingRow({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="ui-setting-row">
      <div>
        <p>{title}</p>
        {description && <p className="field-description">{description}</p>}
      </div>
      <div className="ui-stack" data-compact="true">
        {children}
      </div>
    </div>
  );
}
