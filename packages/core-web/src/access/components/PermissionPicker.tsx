import type { PermissionRead } from "@bod/api-client/types.gen";
import type { ContentState } from "../../ui/feedback/AsyncContent";

import { useState } from "react";

import { messageLabel, useTranslation } from "../../i18n/runtime";
import { useExtension } from "../../modules/extensions";
import { AsyncList } from "../../ui/feedback/AsyncContent";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { Input } from "../../ui/forms/Input";
import { Select } from "../../ui/forms/Select";
import { SwitchField } from "../../ui/forms/Switch";
import { DetailList, DetailSection } from "../../ui/layout/Detail";
import { FormGrid } from "../../ui/layout/FormGrid";
import { SettingsList } from "../../ui/layout/Settings";
import { searchText } from "../../ui/search";
import { usePermissionLabel } from "../hooks/usePermissionLabel";
import { PermissionOption } from "./PermissionOption";

export function PermissionPicker({
  permissions,
  selected,
  disabled,
  state,
  onRetry,
  onChange,
}: {
  permissions: PermissionRead[];
  selected: string[];
  disabled: boolean;
  state: ContentState<PermissionRead[]>;
  onRetry: () => unknown;
  onChange: (codes: string[]) => void;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const [area, setArea] = useState("");
  const [onlySelected, setOnlySelected] = useState(false);
  const extensions = useExtension("access.permission-groups") ?? {};
  const notes = useExtension("access.permission-notes") ?? [];
  const relevant = notes.filter(
    ({ code, unless }) =>
      selected.includes(code) &&
      (!unless || !selected.includes(unless)) &&
      permissions.some((row) => row.code === code),
  );
  const labels: Record<string, string> = {
    ...extensions,
    profile: t("access.areaProfile"),
    users: t("access.accounts"),
    roles: t("access.roles"),
    audit: t("access.audit"),
    other: t("access.areaOther"),
  };
  const group = (permission: PermissionRead) => {
    const prefix = permission.code.split(".")[0] ?? "";
    return Object.hasOwn(labels, prefix) ? prefix : "other";
  };
  const label = usePermissionLabel(permissions);
  const filtered = permissions
    .filter(
      (permission) =>
        (!area || group(permission) === area) &&
        (!onlySelected || selected.includes(permission.code)) &&
        searchText(`${label(permission.code)} ${permission.code}`).includes(searchText(search)),
    )
    .sort((a, b) => label(a.code).localeCompare(label(b.code)));
  return (
    <DetailSection title={t("access.permissions")}>
      <FormGrid layout="filters">
        <Input
          type="search"
          label={t("access.searchPermission")}
          placeholder={t("access.permissionSearchHint")}
          value={search}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.preventDefault();
          }}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Select label={t("access.permissionArea")} value={area} onValueChange={setArea}>
          <option value="">{t("access.allAreas")}</option>
          {[...new Set(permissions.map(group))]
            .sort((a, b) => (labels[a] ?? a).localeCompare(labels[b] ?? b))
            .map((key) => (
              <option key={key} value={key}>
                {labels[key]}
              </option>
            ))}
        </Select>
      </FormGrid>
      <SettingsList>
        <SwitchField
          label={t("access.onlyAssigned")}
          description={t("access.permissionCount", { count: selected.length })}
          checked={onlySelected}
          onChange={setOnlySelected}
        />
      </SettingsList>
      {relevant.length > 0 && (
        <DetailList
          items={relevant.map(({ code, message }) => ({
            key: `${message.namespace}:${code}`,
            label: label(code),
            value: messageLabel(message),
          }))}
        />
      )}
      <AsyncList
        state={state.status === "ready" ? { ...state, data: filtered } : state}
        onRetry={onRetry}
        label={t("access.permissions")}
        className="ui-plain-list"
        layout="columns"
        getKey={(permission) => permission.code}
        loadingCount={6}
        empty={<EmptyState title={t("access.noMatchingPermissions")} />}
      >
        {(value) => (
          <li>
            <PermissionOption
              value={value}
              selected={selected}
              disabled={disabled}
              onChange={(code, checked) =>
                onChange(
                  checked
                    ? [...new Set([...selected, code])]
                    : selected.filter((item) => item !== code),
                )
              }
            />
          </li>
        )}
      </AsyncList>
    </DetailSection>
  );
}
