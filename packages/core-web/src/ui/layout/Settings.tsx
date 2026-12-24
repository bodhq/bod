import { Fragment, type ReactNode, useState } from "react";

import { EmptyState } from "../feedback/EmptyState";
import { ChoiceGroup } from "../forms/ChoiceGroup";
import { Input } from "../forms/Input";
import { Select } from "../forms/Select";
import { textMatcher } from "../search";
import { PanelHeader } from "./Panel";

// pro clenene nastaveni s vyberem oblasti, pro jednu skupinu pouzij SettingsList.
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

// pro souvisejici radky nastaveni, pro tabulkova data pouzij DataTable.
export function SettingsList({ children }: { children: ReactNode }) {
  return <div className="ui-setting-list">{children}</div>;
}

// pro jedno nastaveni s ovladacem, samostatne pole formulare patri do Field.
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

// pro okamzite ukladane volby. pri hledani zustane puvodni oblast vybrana.
// formulare s rozpracovanymi poli pri filtrovani neodpojuj.
export function SearchableSettings({
  label,
  searchLabel,
  emptyLabel,
  groups,
  value,
  onChange,
}: {
  label: string;
  searchLabel: string;
  emptyLabel: string;
  groups: {
    value: string;
    label: string;
    rows: { id: string; terms: string[]; content: ReactNode }[];
  }[];
  value: string;
  onChange: (value: string) => void;
}) {
  const [query, setQuery] = useState("");
  const active = groups.find((group) => group.value === value) ?? groups[0];
  const matches = textMatcher(query, "words");
  const results = groups
    .map((group) => ({
      ...group,
      rows: group.rows.filter((row) => matches(group.label, ...row.terms)),
    }))
    .filter((group) => group.rows.length);
  const list = (rows: (typeof groups)[number]["rows"]) => (
    <SettingsList>
      {rows.map((row) => (
        <Fragment key={row.id}>{row.content}</Fragment>
      ))}
    </SettingsList>
  );
  return (
    <>
      <Input
        type="search"
        aria-label={searchLabel}
        placeholder={searchLabel}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {query.trim() ? (
        results.length ? (
          results.map((group) => (
            <section key={group.value} className="ui-stack" data-compact="true">
              <PanelHeader level="h3" title={group.label} />
              {list(group.rows)}
            </section>
          ))
        ) : (
          <EmptyState role="status" title={emptyLabel} />
        )
      ) : (
        active && (
          <SettingsBrowser label={label} options={groups} value={active.value} onChange={onChange}>
            {list(active.rows)}
          </SettingsBrowser>
        )
      )}
    </>
  );
}
