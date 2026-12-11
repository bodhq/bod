import { Paperclip } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { queryContent } from "../api/query-content";
import { useTranslation } from "../i18n/runtime";
import { usePermissions } from "../records/hooks";
import { Button, ButtonLink } from "../ui/actions/Button";
import { AsyncList } from "../ui/feedback/AsyncContent";
import { EmptyState } from "../ui/feedback/EmptyState";
import { ErrorState } from "../ui/feedback/ErrorState";
import { Input } from "../ui/forms/Input";
import { DetailSection } from "../ui/layout/Detail";
import { RecordRow } from "../ui/layout/RecordRow";
import { NavigationButton } from "../ui/navigation/NavigationButton";
import { Pagination } from "../ui/navigation/Pagination";
import { useConfirm } from "../ui/overlays/ConfirmProvider";
import { Dialog } from "../ui/overlays/Dialog";
import { mediaAccept, validMediaFile } from "./upload";
import { useAttachments } from "./useAttachments";

export function Attachments({
  sourceType,
  sourceId,
  editable = false,
  onBusyChange,
}: {
  sourceType: string;
  sourceId: string;
  editable?: boolean;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { t } = useTranslation();
  const state = useAttachments(sourceType, sourceId);
  const confirm = useConfirm();
  const [file, setFile] = useState<File | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const valid = file && validMediaFile(file);
  useEffect(
    () => onBusyChange?.(state.upload.isPending || state.remove.isPending),
    [onBusyChange, state.upload.isPending, state.remove.isPending],
  );
  return (
    <DetailSection title={t("media.attachments")}>
      {editable && (
        <div className="ui-stack">
          <Input
            ref={input}
            label={t("media.file")}
            type="file"
            accept={mediaAccept}
            description={t("media.accepted")}
            disabled={state.upload.isPending}
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
          {file && !valid && <p role="alert">{t("media.invalid")}</p>}
          <Button
            disabled={!valid}
            isLoading={state.upload.isPending}
            onClick={() => {
              if (file)
                state.upload.mutate(file, {
                  onSuccess: () => {
                    setFile(null);
                    if (input.current) input.current.value = "";
                  },
                });
            }}
          >
            {t("media.attach")}
          </Button>
        </div>
      )}
      {state.upload.isError && <ErrorState error={state.upload.error} />}
      {state.remove.isError && <ErrorState error={state.remove.error} />}
      <AsyncList
        state={queryContent(state.query)}
        onRetry={() => state.query.refetch()}
        label={t("media.attachments")}
        empty={<EmptyState title={t("media.empty")} />}
        getKey={(row) => row.id}
        className="ui-plain-list"
      >
        {(item) =>
          item.status === "loading" ? (
            <RecordRow pending />
          ) : (
            <RecordRow
              title={item.data.filename}
              actions={
                <div className="page-actions">
                  <ButtonLink
                    href={`/api/v1/media/files/${item.data.file_id}`}
                    download
                    reloadDocument
                  >
                    {t("media.download")}
                  </ButtonLink>
                  {editable && (
                    <Button
                      variant="secondary"
                      tone="danger"
                      disabled={state.remove.isPending}
                      onClick={() =>
                        confirm({
                          title: t("media.remove"),
                          description: item.data.filename,
                          confirmLabel: t("media.remove"),
                          destructive: true,
                          onConfirm: () => state.remove.mutateAsync(item.data.id),
                        })
                      }
                    >
                      {t("media.remove")}
                    </Button>
                  )}
                </div>
              }
            >
              <p>{t("media.size", { size: Math.ceil(item.data.size_bytes / 1024) })}</p>
            </RecordRow>
          )
        }
      </AsyncList>
      <Pagination
        offset={state.query.offset}
        count={state.query.data?.length ?? 0}
        pending={state.query.isFetching}
        onChange={state.query.setOffset}
      />
    </DetailSection>
  );
}

export function AttachmentButton(props: {
  sourceType: string;
  sourceId: string;
  editable?: boolean;
  sourceLabel?: string;
  iconOnly?: boolean;
}) {
  const { t } = useTranslation();
  const can = usePermissions();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!can("profile.self.read")) return null;
  return (
    <>
      {props.iconOnly ? (
        <NavigationButton
          aria-label={props.sourceLabel ?? t("media.attachments")}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          <Paperclip aria-hidden="true" />
        </NavigationButton>
      ) : (
        <Button variant="secondary" onClick={() => setOpen(true)}>
          {t("media.attachments")}
        </Button>
      )}
      {open && (
        <Dialog
          open
          title={t("media.attachments")}
          description={props.sourceLabel}
          onClose={() => {
            if (!busy) setOpen(false);
          }}
          busy={busy}
          showCancel
        >
          <Attachments
            {...props}
            editable={props.editable && can("profile.self.update")}
            onBusyChange={setBusy}
          />
        </Dialog>
      )}
    </>
  );
}
