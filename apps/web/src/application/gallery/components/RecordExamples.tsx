import {
  Badge,
  Button,
  DataTable,
  DisclosureSummary,
  Distribution,
  Inline,
  NavigationLink,
  Panel,
  PanelHeader,
  ProgressMeter,
  Quantity,
  RecordRow,
  RowActions,
  SectionLink,
  Stack,
  SupportingText,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

const firstGroup = { id: "A", assigned: 16, capacity: 16 };
const groups = [
  firstGroup,
  { id: "B", assigned: 10, capacity: 12 },
  { id: "C", assigned: 7, capacity: 14 },
];

export function RecordExamples({
  navigationHref,
  openGroup,
}: {
  navigationHref: string;
  openGroup: (id: string) => void;
}) {
  const { t } = useTranslation("gallery");
  const [selected, setSelected] = useState(firstGroup.id);
  const group = groups.find((row) => row.id === selected) ?? firstGroup;
  return (
    <>
      <Panel stack>
        <PanelHeader
          title={t("links")}
          actions={<SectionLink href={navigationHref}>{t("navigation")}</SectionLink>}
          actionLayout="inline"
        />
        <ul className="ui-flat-list">
          {groups.slice(0, 2).map((row) => (
            <RecordRow
              key={row.id}
              title={t("exampleGroup", { id: row.id })}
              open={{ onClick: () => openGroup(row.id), label: t("preview") }}
            />
          ))}
        </ul>
        <details>
          <DisclosureSummary>{t("groupDetails")}</DisclosureSummary>
          <SupportingText>{t("groupHint")}</SupportingText>
        </details>
      </Panel>
      <Panel stack>
        <PanelHeader title={t("table")} />
        <DataTable
          label={t("table")}
          rows={groups}
          getKey={(row) => row.id}
          columns={[
            { key: "group", label: t("group"), render: (row) => t("exampleGroup", { id: row.id }) },
            { key: "assigned", label: t("assigned"), numeric: true, render: (row) => row.assigned },
            { key: "capacity", label: t("capacity"), numeric: true, render: (row) => row.capacity },
          ]}
          selection={{
            value: selected,
            onChange: setSelected,
            label: (row) => t("exampleGroup", { id: row.id }),
          }}
        />
        <Stack spacing="related">
          <Inline spread>
            <strong>{t("exampleGroup", { id: group.id })}</strong>
            {group.assigned === group.capacity ? (
              <Badge tone="warning">{t("full")}</Badge>
            ) : (
              <Badge tone="success">{t("available")}</Badge>
            )}
          </Inline>
          <ProgressMeter value={group.assigned} max={group.capacity} label={t("assigned")} />
        </Stack>
        <Quantity label={t("capacity")} value={group.capacity} />
        <Distribution
          label={t("assigned")}
          items={groups.map((row) => ({
            id: row.id,
            label: t("exampleGroup", { id: row.id }),
            value: row.assigned,
          }))}
        />
      </Panel>
      <Panel stack>
        <PanelHeader title={t("actions")} />
        <ul className="ui-group-list">
          <RecordRow
            title={t("exampleGroup", { id: group.id })}
            metadata={t("long")}
            actions={
              <>
                <Button size="sm" variant="secondary" onClick={() => openGroup(group.id)}>
                  {t("preview")}
                </Button>
                <NavigationLink href={navigationHref}>{t("navigation")}</NavigationLink>
                <RowActions
                  label={t("group")}
                  actions={groups
                    .filter((row) => row.id !== selected)
                    .map((row) => ({
                      label: t("exampleGroup", { id: row.id }),
                      onClick: () => setSelected(row.id),
                    }))}
                />
              </>
            }
          />
        </ul>
      </Panel>
    </>
  );
}
