import type { MediaAttachmentRead } from "@bod/api-client";
import type { ReactNode } from "react";

import { CornerUpRight, Download, Info } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { DateText } from "../../time/components/DateText";
import { EmptyState } from "../../ui/feedback/EmptyState";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { DataTable } from "../../ui/layout/DataTable";
import { Stack } from "../../ui/layout/Flow";
import { Link } from "../../ui/navigation/Link";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { observeScrollEdges } from "../../ui/navigation/scroll-edges";
import { Dialog } from "../../ui/overlays/Dialog";
import { Tooltip } from "../../ui/overlays/Tooltip";
import { previewTable } from "../delimited";
import { useAttachmentPreview } from "../hooks/useAttachments";
import {
  isMediaImage,
  isMediaSource,
  mediaFormat,
  mediaPath,
  mediaPreview,
  mediaType,
} from "../upload";
import { FileSummary, fileSize } from "./FileSummary";
import { MediaPager, MediaViewport } from "./MediaViewport";
import { PdfPreview } from "./PdfPreview";

export type SourceAction = { label: string; open: () => void };

type PreviewProps = {
  name: string;
  onClose: () => void;
  sourceLabel?: string;
  sourceAction?: SourceAction;
  gallery?: { index: number; count: number; select: (index: number) => void };
};

// pro stazeni ulozene prilohy, pro prohlizeni pouzij AttachmentPreview.
export function AttachmentDownload({ id, name }: { id: string; name: string }) {
  const { t } = useTranslation();
  return (
    <Link
      href={mediaPath(id)}
      reloadDocument
      download
      className="nav-link ui-navigation-button"
      data-size="icon"
      title={t("media.download")}
      aria-label={t("copy.labelValue", { label: t("media.download"), value: name })}
    >
      <Download size={18} aria-hidden="true" />
    </Link>
  );
}

// pro nahled jednoho souboru, nevkladej dalsi dialog do kazdeho nahledu.
export function AttachmentPreview({
  id,
  name,
  attachment,
  ...props
}: PreviewProps & { id: string; attachment?: MediaAttachmentRead }) {
  const { t, i18n } = useTranslation();
  const query = useAttachmentPreview(id);
  const file = query.data?.id === id ? query.data : undefined;
  const inline = `${mediaPath(id)}/inline`;
  const visual =
    file?.kind === "inline" &&
    file.inline_url === inline &&
    mediaPreview(file.content_type) === "inline"
      ? { src: inline, type: file.content_type }
      : undefined;
  return (
    <PreviewDialog
      {...props}
      id={id}
      name={file?.filename ?? name}
      visual={visual}
      summary={
        attachment && (
          <>
            <FileSummary
              name={attachment.filename}
              hideName
              type={attachment.content_type}
              size={attachment.size_bytes}
            />
            <span className="media-meta">
              {t("media.added")} <DateText value={attachment.created_at} includeTime />
            </span>
          </>
        )
      }
    >
      {query.isPending ? (
        <LoadingState layout="inline" />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : file?.kind === "text" && file.text?.trim() ? (
        <TextPreview
          key={id}
          type={file.content_type}
          text={file.text}
          truncated={file.truncated}
        />
      ) : file?.kind === "archive" && file.entries ? (
        <div className="media-archive ui-stack">
          <strong>{t("media.archiveContents")}</strong>
          {file.entries.length ? (
            <ul ref={observeScrollEdges} className="ui-stack">
              {file.entries.map((entry) => (
                <li key={entry.name}>
                  <bdi>{entry.name}</bdi>
                  <span className="media-meta">{fileSize(entry.size_bytes, i18n.language)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p>{t("media.archiveEmpty")}</p>
          )}
          {file.truncated && <p>{t("media.previewTruncated")}</p>}
        </div>
      ) : file?.kind === "download" ? (
        <Stack>
          {attachment && (
            <FileSummary name={name} type={file.content_type} size={attachment.size_bytes} />
          )}
          <p>{t("media.downloadOnly")}</p>
        </Stack>
      ) : (
        <EmptyState title={t("media.previewUnavailable")} />
      )}
    </PreviewDialog>
  );
}

function PreviewDialog({
  id,
  name,
  onClose,
  sourceLabel,
  sourceAction,
  gallery,
  summary,
  children,
  visual,
}: PreviewProps & {
  id?: string;
  children: ReactNode;
  summary: ReactNode;
  visual?: { type: string; src: string };
}) {
  const { t } = useTranslation();
  const root = useRef<HTMLDivElement>(null);
  const [details, setDetails] = useState(false);
  const detailsId = useId();
  useEffect(() => {
    const dialog = root.current?.closest("dialog");
    if (!dialog || !gallery) return;
    const move = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      )
        return;
      if (event.target instanceof Element && event.target.closest("pre, audio, video")) return;
      if (dialog.querySelector(".media-zoomed")) return;
      const direction = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      const next = gallery.index + direction;
      if (direction && next >= 0 && next < gallery.count) {
        event.preventDefault();
        event.stopPropagation();
        gallery.select(next);
      }
    };
    dialog.addEventListener("keydown", move);
    return () => dialog.removeEventListener("keydown", move);
  }, [gallery]);
  const pager = gallery && (
    <MediaPager
      kind="file"
      current={gallery.index + 1}
      count={gallery.count}
      select={(next) => gallery.select(next - 1)}
    />
  );
  return (
    <Dialog
      open
      size="viewer"
      title={
        details ? (
          t("media.details")
        ) : (
          <Tooltip label={name}>
            <span dir="auto">{name}</span>
          </Tooltip>
        )
      }
      onClose={onClose}
      showCancel
      contentKey={id}
      headerActions={
        <>
          {pager}
          <div className="ui-viewer-actions">
            {sourceAction && (
              <NavigationButton
                title={sourceAction.label}
                aria-label={sourceAction.label}
                onClick={() => {
                  onClose();
                  sourceAction.open();
                }}
              >
                <CornerUpRight />
              </NavigationButton>
            )}
            <NavigationButton
              title={t("media.details")}
              aria-label={t("media.details")}
              aria-expanded={details}
              aria-controls={detailsId}
              onClick={() => setDetails(!details)}
            >
              <Info />
            </NavigationButton>
            {id && <AttachmentDownload id={id} name={name} />}
          </div>
        </>
      }
    >
      <div
        className="media-viewer"
        data-viewer-space
        ref={root}
        data-gallery={!!gallery || undefined}
      >
        <div id={detailsId} className="media-details" hidden={!details}>
          <strong dir="auto">{name}</strong>
          {sourceLabel && <p>{sourceLabel}</p>}
          {summary && <div className="media-toolbar">{summary}</div>}
        </div>
        {visual ? (
          <VisualPreview key={visual.src} {...visual} name={name} details={details} />
        ) : (
          <div className="media-document">{children}</div>
        )}
      </div>
    </Dialog>
  );
}

function isPlainText(type: string) {
  return isMediaSource(type) || type.startsWith("text/") || type === "application/json";
}

function TextPreview({
  type,
  text,
  truncated,
}: {
  type: string;
  text: string;
  truncated?: boolean;
}) {
  const { t } = useTranslation();
  const format = mediaFormat(type);
  const table =
    format === "CSV" || format === "TSV" || format === "XLSX"
      ? previewTable(text, format !== "CSV")
      : null;
  const [plain, setPlain] = useState(false);
  return (
    <Stack>
      {isMediaSource(type) && <p className="media-meta">{t("media.sourcePreview")}</p>}
      {!isPlainText(type) && (
        <p className="media-meta">
          {t(
            format === "XLSX"
              ? "media.firstSheet"
              : format === "PPTX"
                ? "media.firstSlide"
                : "media.extract",
          )}
        </p>
      )}
      {table && (
        <div className="media-toolbar">
          <NavigationButton
            size="default"
            aria-label={t(plain ? "media.asTable" : "media.asText")}
            onClick={() => setPlain(!plain)}
          >
            {t(plain ? "media.asTable" : "media.asText")}
          </NavigationButton>
        </div>
      )}
      {table && !plain ? (
        <div ref={observeScrollEdges} className="media-table">
          <DataTable<(typeof table.rows)[number]>
            compact
            label={t("media.preview")}
            rows={table.rows}
            getKey={(row) => row.id}
            columns={table.head.map((label, column) => ({
              key: String(column),
              label,
              render: (row) => row.values[column],
            }))}
          />
        </div>
      ) : (
        <pre
          ref={observeScrollEdges}
          className="media-text"
          dir={isMediaSource(type) ? "ltr" : "auto"}
        >
          {text}
        </pre>
      )}
      {truncated && <p>{t("media.previewTruncated")}</p>}
    </Stack>
  );
}

function VisualPreview({
  src,
  type,
  name,
  details,
}: {
  src: string;
  type: string;
  name: string;
  details: boolean;
}) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const [dimensions, setDimensions] = useState("");
  const fail = useCallback(() => setFailed(true), []);
  if (failed)
    return (
      <div className="media-document">
        <EmptyState title={t("media.previewUnavailable")} />
      </div>
    );
  if (type.startsWith("audio/") || type.startsWith("video/")) {
    const Player = type.startsWith("audio/") ? "audio" : "video";
    return (
      <div className="media-playback">
        <Player
          controls
          playsInline
          preload="metadata"
          aria-label={name}
          src={src}
          onError={fail}
        />
      </div>
    );
  }
  if (!isMediaImage(type)) return <PdfPreview src={src} name={name} onError={fail} />;
  return (
    <>
      {details && dimensions && <span className="media-meta media-dimensions">{dimensions}</span>}
      <MediaViewport ready={!!dimensions}>
        {!dimensions && <LoadingState layout="inline" />}
        <img
          src={src}
          data-vector={type === "image/svg+xml" || undefined}
          alt={name}
          draggable={false}
          onError={fail}
          onLoad={({ currentTarget: image }) =>
            setDimensions(`${image.naturalWidth} × ${image.naturalHeight} px`)
          }
        />
      </MediaViewport>
    </>
  );
}

export function LocalAttachment({ file }: { file: File }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const type = mediaType(file);
  // SVG zobrazime az po kontrole, z puvodniho XML nevytvarime blob URL
  const vector = type === "image/svg+xml";
  const needUrl = !vector && mediaPreview(type) === "inline";
  useEffect(() => {
    if (!needUrl) {
      setUrl("");
      return;
    }
    const objectUrl = URL.createObjectURL(
      file.type === type ? file : file.slice(0, file.size, type),
    );
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file, needUrl, type]);
  return (
    <>
      <NavigationButton
        aria-label={t("media.previewFile", { name: file.name })}
        size="default"
        className="media-local"
        title={file.name}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <FileSummary src={url} name={file.name} type={type} size={file.size} />
      </NavigationButton>
      {open && (
        <PreviewDialog
          name={file.name}
          sourceLabel={t("media.queued")}
          summary={<FileSummary name={file.name} hideName type={type} size={file.size} />}
          visual={needUrl && url ? { src: url, type } : undefined}
          onClose={() => setOpen(false)}
        >
          {isPlainText(type) ? (
            <LocalText file={file} type={type} />
          ) : vector ? (
            <p>{t("media.vectorPending")}</p>
          ) : (
            <p>
              {t(
                mediaPreview(type) === "download"
                  ? "media.downloadOnly"
                  : mediaPreview(type) === "archive"
                    ? "media.archivePending"
                    : "media.afterUpload",
              )}
            </p>
          )}
        </PreviewDialog>
      )}
    </>
  );
}

function LocalText({ file, type }: { file: File; type: string }) {
  const [content, setContent] = useState<ReactNode>(<LoadingState />);
  useEffect(() => {
    let disposed = false;
    void file
      .slice(0, 32004)
      .text()
      .then(
        (text) => {
          if (!disposed)
            setContent(
              <TextPreview type={type} text={text.slice(0, 8000)} truncated={text.length > 8000} />,
            );
        },
        (error) => {
          if (!disposed) setContent(<ErrorState error={error} />);
        },
      );
    return () => {
      disposed = true;
    };
  }, [file, type]);
  return content;
}
