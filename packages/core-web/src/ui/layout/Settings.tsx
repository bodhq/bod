import { Fragment, type ReactNode, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { EmptyState } from "../feedback/EmptyState";
import { LoadingState } from "../feedback/LoadingState";
import { Skeleton } from "../feedback/Skeleton";
import { ChoiceGroup } from "../forms/ChoiceGroup";
import { Input } from "../forms/Input";
import { Select } from "../forms/Select";
import { CommandNavigation } from "../navigation/commands";
import { type NavItem, NavList } from "../navigation/NavList";
import { NavigationIconsOnly } from "../navigation/ResponsiveNavigation";
import { observeScrollEdges } from "../navigation/scroll-edges";
import { textMatcher } from "../search";
import { Stack } from "./Flow";
import { PanelHeader } from "./Panel";

// pro nastaveni s vlastnimi adresami zachovej odkazy a ochranu rozpracovanych zmen.
export function SettingsWorkspace({
  label,
  items,
  children,
}: {
  label: string;
  items: NavItem[];
  children: ReactNode;
}) {
  return (
    <SettingsFrame
      navigation={
        items.length > 1 && (
          <CommandNavigation.Provider value>
            <NavigationIconsOnly.Provider value={false}>
              <NavList ariaLabel={label} items={items} orientation="horizontal" />
            </NavigationIconsOnly.Provider>
          </CommandNavigation.Provider>
        )
      }
    >
      {children}
    </SettingsFrame>
  );
}

function SettingsFrame({ navigation, children }: { navigation?: ReactNode; children: ReactNode }) {
  return (
    <div className="ui-settings-browser">
      <div className="ui-settings-split">
        {navigation && (
          <div ref={observeScrollEdges} className="ui-settings-navigation">
            {navigation}
          </div>
        )}
        <Stack className="ui-settings-content">{children}</Stack>
      </div>
    </div>
  );
}

// pri nacitani nevymyslej pocet dostupnych sekci ani opravneni uctu.
export function SettingsPending({ single = false }: { single?: boolean }) {
  return (
    <LoadingState
      placeholder={
        <SettingsFrame navigation={!single && <Skeleton variant="control" />}>
          <Stack spacing="compact">
            <Skeleton variant="title" />
            <Skeleton variant="block" />
          </Stack>
        </SettingsFrame>
      }
    />
  );
}

// pro clenene nastaveni s vyberem oblasti, pro jednu skupinu pouzij SettingsList.
export function SettingsBrowser({
  label,
  search,
  filtering,
  footer,
  options,
  value,
  onChange,
  children,
}: {
  label: string;
  search?: ReactNode;
  filtering?: boolean;
  footer?: ReactNode;
  options: { value: string; label: string; description?: string; icon?: ReactNode }[];
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  const current = options.find((option) => option.value === value);
  return (
    <SettingsFrame
      navigation={
        <>
          {search}
          {!filtering && (
            <>
              <ChoiceGroup
                label={label}
                options={options.map(({ value, label, icon }) => ({ value, label, icon }))}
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
            </>
          )}
        </>
      }
    >
      <Stack spacing="compact" className="ui-settings-groups">
        {!filtering && current && (
          <div className="ui-settings-heading">
            <PanelHeader level="h2" title={current.label} description={current.description} />
          </div>
        )}
        {children}
      </Stack>
      {!filtering && footer && <div className="ui-settings-footer">{footer}</div>}
    </SettingsFrame>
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
      <Stack spacing="compact">{children}</Stack>
    </div>
  );
}

// pro okamzite ukladane volby. pri hledani zustane puvodni oblast vybrana.
// formulare s rozpracovanymi poli pri filtrovani neodpojuj.
export function SearchableSettings({
  label,
  searchLabel,
  emptyLabel,
  footer,
  groups,
  value,
  onChange,
}: {
  label: string;
  searchLabel: string;
  emptyLabel: string;
  footer?: ReactNode;
  groups: {
    value: string;
    label: string;
    icon?: ReactNode;
    rows: { id: string; terms: string[]; content: ReactNode }[];
  }[];
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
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
    <SettingsBrowser
      label={label}
      footer={footer}
      options={groups}
      value={active?.value ?? value}
      onChange={onChange}
      filtering={!!query.trim()}
      search={
        <Input
          type="search"
          aria-label={searchLabel}
          placeholder={t("select.placeholder")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      }
    >
      {query.trim() ? (
        results.length ? (
          results.map((group) => (
            <section key={group.value} className="ui-stack" data-compact="true">
              <PanelHeader level="h2" title={group.label} />
              {list(group.rows)}
            </section>
          ))
        ) : (
          <EmptyState role="status" title={emptyLabel} />
        )
      ) : (
        active && list(active.rows)
      )}
    </SettingsBrowser>
  );
}
