import { zWorkplaceCreate } from "@bod/api-client/zod.gen";
import {
  Button,
  CommandForm,
  DetailList,
  EmptyState,
  ErrorState,
  FormGrid,
  Input,
  LoadingState,
  Panel,
  PanelHeader,
  PanelToolbar,
  RecordRow,
  toast,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { personnelQueries, usePersonnelActions } from "../api";

export function WorkplacesPanel({ institutionId }: { institutionId: string }) {
  const { t } = useTranslation("school");
  const can = usePermissions();
  const canRead = can("personnel.read");
  const canWrite = can("personnel.write");
  const query = useQuery(personnelQueries.workplaces(institutionId, canRead));
  const [creating, setCreating] = useState(false);

  return (
    <Panel stack>
      <PanelHeader
        title={t("personnel.workplaces.title")}
        description={t("personnel.workplaces.hint")}
      />
      {canWrite && (
        <PanelToolbar
          align="end"
          actions={
            <Button disabled={!institutionId} onClick={() => setCreating(true)}>
              {t("personnel.workplaces.add")}
            </Button>
          }
        >
          {null}
        </PanelToolbar>
      )}
      {!institutionId ? (
        <EmptyState title={t("personnel.needInstitution")} />
      ) : !canRead ? (
        <EmptyState title={t("personnel.workplaces.hint")} />
      ) : query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !query.data.length ? (
        <EmptyState title={t("personnel.workplaces.empty")} />
      ) : (
        <ul className="ui-plain-list">
          {query.data.map((workplace) => (
            <RecordRow key={workplace.id} title={workplace.name}>
              <DetailList
                layout="summary"
                items={[
                  {
                    key: "code",
                    label: t("personnel.workplaces.code"),
                    value: workplace.code,
                  },
                ]}
              />
            </RecordRow>
          ))}
        </ul>
      )}
      {creating && institutionId && (
        <WorkplaceForm institutionId={institutionId} onClose={() => setCreating(false)} />
      )}
    </Panel>
  );
}

function WorkplaceForm({ institutionId, onClose }: { institutionId: string; onClose: () => void }) {
  const { t } = useTranslation("school");
  const actions = usePersonnelActions();
  const [values, setValues] = useState({ code: "", name: "" });
  const valid = !!values.code.trim() && !!values.name.trim();

  return (
    <CommandForm
      presentation="dialog"
      recoverable
      title={t("personnel.workplaces.add")}
      values={values}
      disabled={!valid}
      onClose={onClose}
      onSubmit={() =>
        actions.createWorkplace({
          institution_id: institutionId,
          code: values.code.trim(),
          name: values.name.trim(),
        })
      }
      onSaved={() => {
        toast.success(t("personnel.workplaces.created"));
        onClose();
      }}
    >
      <FormGrid>
        <Input
          required
          maxLength={zWorkplaceCreate.shape.code.maxLength ?? undefined}
          label={t("personnel.workplaces.code")}
          value={values.code}
          onChange={(event) => setValues({ ...values, code: event.target.value })}
        />
        <Input
          required
          maxLength={zWorkplaceCreate.shape.name.maxLength ?? undefined}
          label={t("personnel.workplaces.name")}
          value={values.name}
          onChange={(event) => setValues({ ...values, name: event.target.value })}
        />
      </FormGrid>
    </CommandForm>
  );
}
