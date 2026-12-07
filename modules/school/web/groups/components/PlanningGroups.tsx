import {
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  field,
  Input,
  LoadingState,
  Panel,
  PanelHeader,
  RecordDialog,
  rowLabel,
  Select,
  searchText,
  useTranslation,
} from "@bod/core";

import "../groups.css";
import { usePlanningGroups } from "../hooks/usePlanningGroups";
import { groupMembers } from "../membership";
import { AutomaticGroupBuilder } from "./AutomaticGroupBuilder";
import { GroupRelations } from "./GroupRelations";
import { ManualGroupDialog } from "./ManualGroupDialog";

export function PlanningGroups() {
  const studio = usePlanningGroups();
  const { t } = useTranslation("school");
  const classOptions = Object.fromEntries(
    studio.classes
      .filter(
        (classroom) =>
          !studio.groups.some(
            (group) =>
              group.source_class_id === classroom.id &&
              group.membership_mode === "class_enrollment",
          ),
      )
      .map((classroom) => [String(classroom.id), rowLabel(classroom)]),
  );
  const {
    data,
    scope,
    can,
    setSelectedId,
    search,
    setSearch,
    adding,
    setAdding,
    creationMethod,
    setCreationMethod,
    accounts,
    groups,
    classes,
    selected,
    context,
    open,
  } = studio;
  if (!can("school.manage"))
    return (
      <EmptyState title="Skupiny připravuje správce školy">
        Pro výběr žáků a kontrolu překryvů potřebujete přístup k evidenci školy.
      </EmptyState>
    );
  if (data.loading) return <LoadingState>Načítám složení skupin…</LoadingState>;
  if (data.errors.length)
    return <ErrorState title="Složení skupin není kompletní" onRetry={data.retry} />;
  return (
    <section className="ui-stack">
      <Panel className="ui-stack">
        <PanelHeader
          title="Výukové skupiny"
          description={t("groups.description")}
          actions={
            <Button disabled={!scope} onClick={open}>
              + Sestavit skupinu
            </Button>
          }
        />
        {!can("users.manage") && (
          <p className="text-sm text-(--color-muted-foreground)">
            Jmenný výběr žáků je dostupný s oprávněním ke správě účtů.
          </p>
        )}
      </Panel>
      {accounts.isError && (
        <ErrorState
          title="Jmenný seznam se nepodařilo načíst"
          error={accounts.error}
          onRetry={() => accounts.refetch()}
        />
      )}
      {groups.length > 0 && (
        <Panel as="div" className="flex flex-wrap items-end gap-3">
          <Input
            label="Najít skupinu"
            fieldWidth="standard"
            placeholder="Třída, jazyk, tělocvik…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Select
            label="Skupina pro kontrolu"
            fieldWidth="standard"
            value={String(selected?.id ?? "")}
            onValueChange={(value) => setSelectedId(value)}
          >
            {groups
              .filter(
                (row) =>
                  row.id === selected?.id || searchText(rowLabel(row)).includes(searchText(search)),
              )
              .map((row) => (
                <option key={String(row.id)} value={String(row.id)}>
                  {rowLabel(row)},{" "}
                  {new Set(groupMembers(row.id, context).map((item) => item.student_id)).size} žáků
                </option>
              ))}
          </Select>
        </Panel>
      )}
      {selected ? (
        <GroupRelations model={studio} />
      ) : (
        <EmptyState title="Začněte sestavením první skupiny">
          {t("groups.emptyDescription")}
        </EmptyState>
      )}
      <Dialog
        open={adding && creationMethod === "choose"}
        onClose={() => setAdding(false)}
        title="Jak chcete vytvořit skupiny?"
        showCancel
        description={t("groups.creationDescription")}
        className="max-w-3xl"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Button
            variant="secondary"
            disabled={!Object.keys(classOptions).length}
            onClick={() => setCreationMethod("class")}
            className="h-auto min-h-36 justify-start p-5 text-left"
            contentClassName="flex-col items-start gap-3"
          >
            <span className="text-lg font-semibold">{t("groups.wholeClass")}</span>
            <span className="text-sm font-normal text-(--color-muted-foreground)">
              {t("groups.wholeClassDescription")}
            </span>
          </Button>
          <Button
            variant="secondary"
            className="h-auto min-h-36 justify-start p-5 text-left"
            contentClassName="flex-col items-start gap-3"
            onClick={() => setCreationMethod("automatic")}
          >
            <span className="text-lg font-semibold">Rozdělit automaticky</span>
            <span className="text-sm font-normal text-(--color-muted-foreground)">
              Abecedně do stejně velkých skupin nebo podle pravidel zaměření. S náhledem počtů před
              vytvořením.
            </span>
          </Button>
          <Button
            variant="secondary"
            className="h-auto min-h-36 justify-start p-5 text-left"
            contentClassName="flex-col items-start gap-3"
            disabled={!can("users.manage") || !accounts.isSuccess}
            onClick={() => setCreationMethod("manual")}
          >
            <span className="text-lg font-semibold">Vybrat žáky ručně</span>
            <span className="text-sm font-normal text-(--color-muted-foreground)">
              Vyfiltrujte žáky napříč školou a spojte je do jedné skupiny. Výběr zůstává zachovaný
              při změně filtrů.
            </span>
          </Button>
        </div>
      </Dialog>
      {adding && creationMethod === "class" && (
        <RecordDialog
          title={t("groups.wholeClass")}
          description={t("groups.wholeClassDescription")}
          fields={[
            field("source_class_id", t("groups.class"), "uuid", {
              required: true,
              options: Object.keys(classOptions),
              optionLabels: classOptions,
            }),
          ]}
          onClose={() => setAdding(false)}
          onSave={(body) => studio.createClassGroup.mutateAsync(body)}
          label={t("groups.createClassGroup")}
        />
      )}
      <AutomaticGroupBuilder
        key={scope?.interval.start}
        open={adding && creationMethod === "automatic"}
        classes={classes}
        specializations={data.rows("specializations")}
        studyFields={data.rows("study_fields")}
        context={context}
        onClose={() => setAdding(false)}
        onBack={() => setCreationMethod("choose")}
        onCreated={(id) => {
          setSelectedId(id);
          setAdding(false);
        }}
      />
      <ManualGroupDialog model={studio} />
    </section>
  );
}
