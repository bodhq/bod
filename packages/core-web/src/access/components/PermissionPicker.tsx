import type { PermissionRead } from "@bod/api-client/types.gen";
import type { ContentState } from "../../ui/feedback/AsyncContent";

import { useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { useExtension } from "../../modules/extensions";
import { AsyncList } from "../../ui/feedback/AsyncContent";
import { BadgeGroup } from "../../ui/feedback/Badge";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { Checkbox } from "../../ui/forms/Checkbox";
import { Input } from "../../ui/forms/Input";
import { Select } from "../../ui/forms/Select";
import { DetailSection } from "../../ui/layout/Detail";
import { ValueText } from "../../ui/layout/ValueText";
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
  const extensions = useExtension<Record<string, string>>("access.permission-groups") ?? {};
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
      <BadgeGroup>
        <ValueText>{t("access.permissionCount", { count: selected.length })}</ValueText>
      </BadgeGroup>
      <div className="ui-form-grid" data-layout="filters">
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
      </div>
      <Checkbox
        label={t("access.onlyAssigned")}
        checked={onlySelected}
        onChange={(event) => setOnlySelected(event.target.checked)}
      />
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
