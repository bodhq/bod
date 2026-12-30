import {
  MasterDetail,
  Panel,
  PanelHeader,
  Skeleton,
  useAuthUser,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";

// pred nactenim kodu a pri prvnim dotazu zachovame rozlozeni stejneho pohledu
export function GradebookPlaceholder() {
  const { t } = useTranslation("grading");
  const can = usePermissions();
  const user = useAuthUser();
  const [grade] = useQueryValue("grade");
  const [subject] = useQueryValue("subject");
  const staff = can("grading.write") || can("grading.manage");
  const parent = (user?.active_context ?? user?.active_role) === "parent";
  const detail = (
    <Panel stack>
      <Skeleton variant="title" grouped />
      <Skeleton variant="block" grouped />
    </Panel>
  );
  if (grade) return detail;
  const navigation = (
    <Panel stack>
      <PanelHeader
        variant="page"
        description={t(staff ? "bookHint" : "myGradesHint")}
        title={t(staff ? "gradebook" : parent ? "pageTitle" : "myGrades")}
      />
      {parent && <Skeleton variant="control" grouped className="w-full" />}
      <Skeleton variant="control" grouped className="w-full" />
      <Skeleton variant="control" grouped className="w-full" />
      <Skeleton variant="block" grouped />
    </Panel>
  );
  return staff ? (
    navigation
  ) : (
    <MasterDetail active={!!subject} navigation={navigation}>
      {detail}
    </MasterDetail>
  );
}
