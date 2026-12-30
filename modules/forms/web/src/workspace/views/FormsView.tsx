import type { ApiError } from "@bod/core";

import {
  EmptyState,
  ErrorState,
  LoadingState,
  ModuleLayout,
  NavigationButton,
  Panel,
  PanelHeader,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";

import { FormBuilder } from "../../authoring/views/FormBuilder";
import { useFormVersion } from "../../library/api";
import { FormDetail } from "../../library/views/FormDetail";
import { FormLibrary } from "../../library/views/FormLibrary";

export function FormsView() {
  const { t } = useTranslation("forms");
  const canWrite = usePermissions()("forms.write");
  const [requested, select] = useQueryValue("form");
  const selected = requested === "new" && !canWrite ? "" : requested;
  const detail = useFormVersion(selected);
  const close = () => select("", { formTab: "" });
  const unavailable =
    selected === "new" || [403, 404, 422].includes((detail.error as ApiError | null)?.status ?? 0);

  return (
    <ModuleLayout title={t("pageTitle")} contentKey={selected}>
      {selected === "new" && canWrite ? (
        <FormBuilder
          onClose={() => select("")}
          onCreated={(item) => select(item.id, { filter: "all", formTab: "settings" })}
        />
      ) : selected ? (
        detail.isSuccess ? (
          <FormDetail key={detail.data.id} form={detail.data} onClose={close} />
        ) : (
          <Panel>
            <PanelHeader
              variant="page"
              title={t("pageTitle")}
              actions={
                <NavigationButton size="default" onClick={close}>
                  {t("back")}
                </NavigationButton>
              }
            />
            {unavailable ? (
              <EmptyState title={t("unavailable")} />
            ) : detail.isError ? (
              <ErrorState error={detail.error} onRetry={() => detail.refetch()} />
            ) : (
              <LoadingState layout="detail" />
            )}
          </Panel>
        )
      ) : (
        <FormLibrary
          onCreate={() => select("new")}
          onOpen={(row, personal) =>
            select(row.id, {
              formTab: personal
                ? "mine"
                : row.can_manage
                  ? row.status === "draft"
                    ? "settings"
                    : "responses"
                  : "preview",
            })
          }
        />
      )}
    </ModuleLayout>
  );
}
