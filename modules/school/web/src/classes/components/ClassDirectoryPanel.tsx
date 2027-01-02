import type { ReactNode } from "react";
import type { useSchoolClasses } from "../hooks/useSchoolClasses";

import {
  Button,
  CreateButton,
  EmptyState,
  Input,
  NavigationLink,
  Panel,
  PanelHeader,
  PanelToolbar,
  usePermissions,
  useTranslation,
} from "@bod/core";

import { ClassDirectory } from "./ClassDirectory";

// stejna hlavicka a filtry pri nacitani modulu, roku i samotnych trid
export function ClassDirectoryPanel({
  model,
  filters,
  actions,
  children,
}: {
  model?: ReturnType<typeof useSchoolClasses>;
  filters: ReactNode;
  actions: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation("school");
  const can = usePermissions();
  const missingYear = model && !model.yearId;
  return (
    <Panel stack>
      <PanelHeader variant="page" title={t("classes.title")} description={t("classes.titleHint")} />
      {missingYear ? (
        <EmptyState title={t("classes.needYear")}>
          <NavigationLink href="/app/school?evidence=school_years">
            {t("classes.openYears")}
          </NavigationLink>
        </EmptyState>
      ) : (
        <>
          <PanelToolbar
            compact
            align="end"
            actions={
              <>
                {actions}
                <CreateButton disabled={!model} onClick={() => model?.setEditor({})}>
                  {t("classes.create")}
                </CreateButton>
              </>
            }
          >
            {filters}
            <Input
              type="search"
              disabled={!model}
              label={t(can("school.manage") ? "classes.searchStudents" : "classes.search")}
              value={model?.search ?? ""}
              onChange={(event) => model?.setSearch(event.target.value)}
              fieldWidth="standard"
            />
          </PanelToolbar>
          {children}
        </>
      )}
    </Panel>
  );
}

export function ClassDirectoryPlaceholder() {
  const { t } = useTranslation("school");
  const can = usePermissions();
  return (
    <ClassDirectoryPanel
      actions={
        can("school.manage") && (
          <Button disabled variant="secondary">
            {t("enrollment.open")}
          </Button>
        )
      }
      filters={
        <Input
          disabled
          fieldWidth="short"
          label={t("scope.year")}
          placeholder={t("scope.loading")}
        />
      }
    >
      <ClassDirectory pending />
    </ClassDirectoryPanel>
  );
}
