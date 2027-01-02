import { Panel, PanelHeader, Skeleton, usePermissions } from "@bod/core";

// pro jednu polozku katalogu pouzij stejny panel i dostupne akce jako po nacteni.
export function PendingResource() {
  const can = usePermissions();
  return (
    <li>
      <Panel surface="card" className="booking-resource">
        <PanelHeader
          level="h3"
          title={<Skeleton variant="title" />}
          eyebrow={<Skeleton variant="value" />}
        />
        <div className="page-actions">
          {can("reservations.manage") && <Skeleton variant="control" />}
          {can("reservations.use") && <Skeleton variant="control" />}
        </div>
      </Panel>
    </li>
  );
}
