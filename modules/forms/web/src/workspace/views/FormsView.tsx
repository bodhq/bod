import type { ApiError } from "@bod/core";

import {
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  ModuleLayout,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { useRef } from "react";

import { FormBuilder } from "../../authoring/views/FormBuilder";
import { useFormVersion } from "../../library/api";
import { FormDetail } from "../../library/views/FormDetail";
import { FormLibrary } from "../../library/views/FormLibrary";
import { ResponseForm } from "../../responses/views/ResponseForm";

export function FormsView() {
  const { t } = useTranslation("forms");
  const canWrite = usePermissions()("forms.write");
  const [requested, select] = useQueryValue("form");
  const selected = requested === "new" && !canWrite ? "" : requested;
  const detail = useFormVersion(selected);
  const [tab] = useQueryValue("formTab");
  const form = detail.isSuccess ? detail.data : undefined;
  const answering =
    form?.can_respond && (tab === "mine" || (!form.can_manage && (!tab || tab === "questions")));
  const closeAnswer = useRef<(() => void) | null>(null);
  const close = () => select("", { formTab: "" });
  const unavailable =
    selected === "new" || [403, 404, 422].includes((detail.error as ApiError | null)?.status ?? 0);

  return (
    <ModuleLayout title={t("pageTitle")}>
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
      {selected === "new" && canWrite ? (
        <FormBuilder
          onClose={close}
          onCreated={(item) => select(item.id, { formTab: "settings" }, { replace: true })}
        />
      ) : selected ? (
        <Dialog
          key={selected}
          showCancel
          open
          size="wide"
          title={form?.title ?? t("pageTitle")}
          onClose={() => (closeAnswer.current ?? close)()}
        >
          {answering && form ? (
            <ResponseForm form={form} onClose={close} closeRef={closeAnswer} />
          ) : form ? (
            <FormDetail form={form} />
          ) : unavailable ? (
            <EmptyState title={t("unavailable")} />
          ) : detail.isError ? (
            <ErrorState error={detail.error} onRetry={() => detail.refetch()} />
          ) : (
            <LoadingState layout="detail" />
          )}
        </Dialog>
      ) : null}
    </ModuleLayout>
  );
}
