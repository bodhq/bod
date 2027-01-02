import {
  CreateButton,
  LoadingState,
  ModuleLayout,
  Panel,
  PanelHeader,
  Skeleton,
  usePermissions,
  useTranslation,
  ViewSwitcher,
} from "@bod/core";

import "../../styles.css";
import { AssignmentBoardFilters } from "../../workflow/components/AssignmentBoardFilters";
import { AssignmentRow } from "../../workflow/components/AssignmentRow";
import { useAssignmentNavigation } from "../hooks/useAssignmentNavigation";

// zachovej stejne sloupce terminu, zadani a akci jako v nactenem seznamu.
export function AssignmentBoardPlaceholder() {
  return (
    <Panel className="ui-stack assignment-lane" data-skeleton-group="" aria-hidden="true">
      <Skeleton variant="title" />
      <ul className="ui-group-list">
        {["first", "second", "third"].map((key) => (
          <AssignmentRow key={key} pending />
        ))}
      </ul>
    </Panel>
  );
}

export function AssignmentsLoadingView() {
  const { t } = useTranslation("assignments");
  const canWrite = usePermissions()("assignments.write");
  const { area, items, canHost, setArea } = useAssignmentNavigation();
  const board = area === "assignments";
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
          <Panel stack>
            <PanelHeader variant="page" title={t("pageTitle")} description={t("listHint")} />
            <AssignmentBoardFilters
              actions={canWrite && <CreateButton disabled>{t("newAssignment")}</CreateButton>}
            />
          </Panel>
          <AssignmentBoardPlaceholder />
        </>
      ) : area === "quizzes" ? (
        <Panel stack>
          <PanelHeader
            variant="page"
            title={t(canHost ? "author.title" : "activity.quizzes")}
            description={t(canHost ? "author.titleHint" : "activity.listHint")}
          />
          <LoadingState layout="list" />
        </Panel>
      ) : area === "live" ? (
        <Panel stack>
          <PanelHeader
            variant="page"
            title={t(canHost ? "host.title" : "game.join")}
            description={canHost ? t("host.titleHint") : undefined}
          />
          <LoadingState layout="list" />
        </Panel>
      ) : (
        <LoadingState layout="detail" />
      )}
    </ModuleLayout>
  );
}
