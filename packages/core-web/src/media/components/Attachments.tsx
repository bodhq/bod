import type { SourceAction } from "./AttachmentPreview";

import { Paperclip } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { usePermissions } from "../../auth/hooks/usePermissions";
import { useAuthStore } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { Button } from "../../ui/actions/Button";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { Stack } from "../../ui/layout/Flow";
import { ItemTitle } from "../../ui/layout/Panel";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { useConfirm } from "../../ui/overlays/ConfirmProvider";
import { Dialog } from "../../ui/overlays/Dialog";
import { useAttachmentList, useAttachments } from "../hooks/useAttachments";
import { AttachmentGallery } from "./AttachmentGallery";
import { AttachmentPicker } from "./AttachmentQueue";

export function Attachments(props: Parameters<typeof AttachmentSession>[0]) {
  const session = useAuthStore((state) => state.sessionVersion);
  const key = JSON.stringify([session, props.sourceType, props.sourceId, !!props.editable]);
  return <AttachmentSession key={key} {...props} />;
}

function AttachmentSession({
  sourceType,
  sourceId,
  sourceLabel,
  editable = false,
  onBusyChange,
  onChange,
  keepLastHint,
}: {
  sourceType: string;
  sourceId: string;
  sourceLabel?: string;
  editable?: boolean;
  onBusyChange?: (busy: boolean) => void;
  keepLastHint?: string;
  onChange?: () => void;
}) {
  const { t } = useTranslation();
  const state = useAttachments(sourceType, sourceId, onChange);
  const confirm = useConfirm();
  const [files, setFiles] = useState<File[]>([]);
  const busy = state.upload.isPending || state.remove.isPending;
  const keepLast = keepLastHint && state.query.data?.length === 1;
  useEffect(() => onBusyChange?.(busy), [onBusyChange, busy]);
  return (
    <Stack>
      {state.remove.isError && <ErrorState error={state.remove.error} />}
      {state.query.isSuccess && !state.query.data.length && !editable && (
        <EmptyState title={t("media.empty")} />
      )}
      <AttachmentGallery
        query={state.query}
        sourceLabel={sourceLabel}
        busy={busy}
        remove={
          editable && !keepLast
            ? (item) =>
                confirm({
                  title: t("media.remove"),
                  description: item.filename,
                  confirmLabel: t("media.remove"),
                  destructive: true,
                  onConfirm: () => state.remove.mutateAsync(item.id),
                })
            : undefined
        }
      />
      {keepLast && <p className="media-meta">{keepLastHint}</p>}
      {editable && (
        <div className="media-add">
          <AttachmentPicker
            multiple
            files={files}
            disabled={busy}
            onChange={(next) => {
              if (state.upload.isError) state.upload.reset();
              setFiles(next);
            }}
          />
          {state.upload.isError && <ErrorState error={state.upload.error} />}
          {!!files.length && (
            <div className="media-toolbar">
              <span className="media-meta" role="status">
                {state.upload.isPending
                  ? t("media.uploading", {
                      current: state.upload.variables.files.length - files.length + 1,
                      count: state.upload.variables.files.length,
                    })
                  : t("media.selected", { count: files.length })}
              </span>
              <Button
                disabled={state.remove.isPending}
                isLoading={state.upload.isPending}
                onClick={() =>
                  state.upload.mutate({
                    files,
                    linked: (file) => setFiles((queue) => queue.filter((item) => item !== file)),
                  })
                }
              >
                {t("media.attachSelected")}
              </Button>
            </div>
          )}
        </div>
      )}
    </Stack>
  );
}

type AttachmentSource = {
  sourceType: string;
  sourceId: string;
  sourceLabel?: string;
  editable?: boolean;
};

type RecordFilesProps = AttachmentSource & {
  sourceAction?: SourceAction;
  embedded?: boolean;
  expected?: boolean;
};

// pro prilohy ulozeneho zaznamu, nove soubory patri do AttachmentQueue.
export function RecordAttachments(props: RecordFilesProps) {
  const can = usePermissions();
  if (!can("profile.self.read")) return null;
  if (props.editable && can("profile.self.update") && !props.embedded) {
    return <Attachments key={`${props.sourceType}:${props.sourceId}`} {...props} />;
  }
  return <RecordFiles key={`${props.sourceType}:${props.sourceId}`} {...props} />;
}

function RecordFiles({ sourceAction, embedded, expected, ...source }: RecordFilesProps) {
  const { t } = useTranslation();
  const element = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(!embedded);
  useEffect(() => {
    if (visible || !element.current) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "240px" },
    );
    observer.observe(element.current);
    return () => observer.disconnect();
  }, [visible]);
  const query = useAttachmentList(source.sourceType, source.sourceId, visible);
  const hasFiles = !!query.data?.length;
  if (!hasFiles && query.isSuccess && !expected) return null;
  if (
    !expected &&
    query.isError &&
    "status" in query.error &&
    (query.error.status === 403 || query.error.status === 404)
  )
    return null;
  return (
    <div
      ref={element}
      className="media-record"
      data-embedded={embedded || undefined}
      data-expected={expected || undefined}
    >
      {!embedded && hasFiles && <ItemTitle>{t("media.attachments")}</ItemTitle>}
      {(visible || expected) && (!query.isPending || expected) && (
        <AttachmentGallery
          query={query}
          sourceLabel={source.sourceLabel}
          sourceAction={sourceAction}
        />
      )}
      {expected && query.isSuccess && !hasFiles && (
        <span className="media-meta">{t("media.empty")}</span>
      )}
    </div>
  );
}

export function AttachmentButton(
  props: AttachmentSource & {
    label?: string;
    iconOnly?: boolean;
    variant?: "default" | "inline";
  },
) {
  const { t } = useTranslation();
  const can = usePermissions();
  const [open, setOpen] = useState(false);
  if (!can("profile.self.read")) return null;
  return (
    <>
      {props.iconOnly ? (
        <NavigationButton
          aria-label={props.label ?? props.sourceLabel ?? t("media.attachments")}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          <Paperclip aria-hidden="true" />
        </NavigationButton>
      ) : props.variant === "inline" ? (
        <NavigationButton
          size="default"
          aria-label={props.label ?? props.sourceLabel ?? t("media.attachments")}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          <Paperclip aria-hidden="true" />
          {props.label ?? t("media.attachments")}
        </NavigationButton>
      ) : (
        <Button variant="secondary" onClick={() => setOpen(true)}>
          {t("media.attachments")}
        </Button>
      )}
      {open && <AttachmentDialog {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

// pro samostatne prohlizeni prilohy, pro kratky popis staci FileSummary.
export function AttachmentDialog({
  onClose,
  ...source
}: AttachmentSource & { onClose: () => void; onChange?: () => void; keepLastHint?: string }) {
  const { t } = useTranslation();
  const can = usePermissions();
  const [busy, setBusy] = useState(false);
  if (!can("profile.self.read")) return null;
  return (
    <Dialog
      open
      title={t("media.attachments")}
      description={source.sourceLabel}
      onClose={() => {
        if (!busy) onClose();
      }}
      busy={busy}
      showCancel
    >
      <Attachments
        {...source}
        editable={source.editable && can("profile.self.update")}
        onBusyChange={setBusy}
      />
    </Dialog>
  );
}
