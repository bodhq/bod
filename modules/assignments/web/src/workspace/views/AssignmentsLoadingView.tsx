import {
  CreateButton,
  LoadingState,
  ModuleLayout,
  Panel,
  PanelHeader,
  Skeleton,
  usePermissions,
  useQueryValue,
  useTranslation,
  ViewSwitcher,
} from "@bod/core";

import "../../styles.css";
import { AssignmentBoardFilters } from "../../workflow/components/AssignmentBoardFilters";
import { useAssignmentNavigation } from "../hooks/useAssignmentNavigation";

// zachovej stejne sloupce terminu, zadani a akci jako v nactenem seznamu.
export function AssignmentBoardPlaceholder() {
  return (
    <Panel className="assignment-lane" aria-hidden="true">
      <Skeleton variant="title" />
      <ul className="assignment-cards">
        {["first", "second", "third"].map((key) => (
          <li key={key} className="assignment-card">
            <Skeleton count={2} />
            <div className="assignment-copy">
              <Skeleton />
              <Skeleton variant="title" />
            </div>
            <div className="page-actions">
              <Skeleton variant="control" />
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
export function AssignmentsLoadingView() {
  const { t } = useTranslation("assignments");
  const [selected] = useQueryValue("assignment");
  const canWrite = usePermissions()("assignments.write");
  const { area, items, setArea } = useAssignmentNavigation();
  const board = area === "assignments" && !selected;
  return (
    <ModuleLayout
      title={t("activity.workspaceTitle")}
      navigation={
        items.length > 1 ? (
          <ViewSwitcher
            label={t("activity.workspaceTitle")}
            items={items}
            value={area ?? ""}
            onChange={(value) => setArea(value)}
          />
        ) : undefined
      }
    >
      {board ? (
        <>
          <Panel>
            <PanelHeader
              variant="page"
              title={t("pageTitle")}
              actions={canWrite && <CreateButton disabled>{t("newAssignment")}</CreateButton>}
            />
            <AssignmentBoardFilters />
          </Panel>
          <AssignmentBoardPlaceholder />
        </>
      ) : (
        <LoadingState layout="detail" />
      )}
    </ModuleLayout>
  );
}
