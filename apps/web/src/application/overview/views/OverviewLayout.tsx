import type { OverviewModel } from "../hooks/useOverview";

import { ModuleLayout, NavigationButton, NavigationLink, useTranslation } from "@bod/core";
import { createContext, type ReactNode, useContext, useRef, useState } from "react";

import { OverviewHeader } from "../components/OverviewHeader";
import { OverviewSettings } from "../components/OverviewSettings";
import "../overview.css";

const LayoutContext = createContext({ stacked: false, sideFirst: false });

// pro spolecny ram prehledu role, obsah rozdel pres OverviewColumns.
export function OverviewLayout({
  children,
  model,
  loading,
}: {
  children: ReactNode;
  model: OverviewModel;
  loading?: boolean;
}) {
  const { t } = useTranslation();
  const { t: overview } = useTranslation("overview");
  const [editing, setEditing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const { layout, sideFirst, compact, glass } = model.preferences.values;
  return (
    <ModuleLayout title={t("nav.overview")} variant="wide" className="overview">
      <OverviewHeader compact={compact} glass={glass}>
        <div className="page-actions">
          {model.pinned.map(({ id, href, title, icon: Icon }) => (
            <NavigationLink key={id} href={href}>
              <Icon aria-hidden="true" size={16} />
              {title}
            </NavigationLink>
          ))}
          <NavigationButton
            ref={trigger}
            size="default"
            disclosure
            aria-expanded={editing}
            disabled={loading}
            onClick={() => setEditing(!editing)}
          >
            {overview(editing ? "settings.done" : "settings.edit")}
          </NavigationButton>
        </div>
      </OverviewHeader>
      {editing && (
        <OverviewSettings
          model={model}
          onClose={() => {
            setEditing(false);
            trigger.current?.focus();
          }}
        />
      )}
      <LayoutContext.Provider value={{ stacked: layout === "stack", sideFirst }}>
        <div className="ui-stack overview-body">{children}</div>
      </LayoutContext.Provider>
    </ModuleLayout>
  );
}

// poradi sloupcu urcuje i poradi cteni a pohybu klavesnici.
export function OverviewColumns({ main, side }: { main?: ReactNode; side?: ReactNode }) {
  const { stacked, sideFirst } = useContext(LayoutContext);
  const columns = [
    { id: "main", content: main },
    { id: "side", content: side },
  ];
  if (sideFirst) columns.reverse();
  return (
    <div className="ui-split overview-columns" data-stacked={stacked}>
      {columns.map(
        ({ id, content }, index) =>
          content && (
            <div
              key={id}
              className={index === 0 ? "ui-stack overview-primary" : "ui-stack overview-secondary"}
            >
              {content}
            </div>
          ),
      )}
    </div>
  );
}
