import type { MediaAttachmentRead } from "@bod/api-client";
import type { SourceAction } from "./AttachmentPreview";

import { Trash2 } from "lucide-react";
import { useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { Skeleton } from "../../ui/feedback/Skeleton";
import { ContentColumns } from "../../ui/layout/ContentColumns";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { Pagination } from "../../ui/navigation/Pagination";
import { type useAttachmentList, useAttachmentPreview } from "../hooks/useAttachments";
import { isMediaImage, mediaFormats, mediaPath } from "../upload";
import { AttachmentDownload, AttachmentPreview } from "./AttachmentPreview";
import { FileSummary } from "./FileSummary";

function TextExcerpt({ id }: { id: string }) {
  const { data, error } = useAttachmentPreview(id);
  if (error || data?.id !== id || data.kind !== "text" || !data.text?.trim()) return null;
  return (
    <span aria-hidden="true" className="media-excerpt" dir="auto">
      {data.text.trim().slice(0, 320)}
    </span>
  );
}

function AttachmentTile({ file, onOpen }: { file: MediaAttachmentRead; onOpen: () => void }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  return (
    <NavigationButton
      className="media-tile"
      size="default"
      title={file.filename}
      aria-label={t("media.previewFile", { name: file.filename })}
      aria-haspopup="dialog"
      onClick={onOpen}
    >
      {isMediaImage(file.content_type) && !failed ? (
        <img
          src={`${mediaPath(file.file_id)}/inline`}
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={({ currentTarget: image }) => {
            const ratio = image.naturalWidth / image.naturalHeight;
            image
              .closest("li")
              ?.style.setProperty("--media-ratio", String(Math.max(0.6, Math.min(3, ratio))));
          }}
          onError={() => setFailed(true)}
        />
      ) : (
        <>
          {mediaFormats.has(file.content_type) &&
            !isMediaImage(file.content_type) &&
            file.content_type !== "application/pdf" && <TextExcerpt id={file.file_id} />}
          <FileSummary
            name={file.filename}
            type={file.content_type}
            size={file.size_bytes}
            src={
              file.content_type === "application/pdf"
                ? `${mediaPath(file.file_id)}/inline`
                : undefined
            }
          />
        </>
      )}
    </NavigationButton>
  );
}

export function AttachmentGallery({
  query,
  sourceLabel,
  sourceAction,
  remove,
  busy,
}: {
  query: ReturnType<typeof useAttachmentList>;
  sourceLabel?: string;
  sourceAction?: SourceAction;
  remove?: (item: MediaAttachmentRead) => void;
  busy?: boolean;
}) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<string>();
  if (query.isPending) return <Skeleton variant="control" />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  const files = query.data;
  const index = files.findIndex((file) => file.id === selected);
  const current = files[index];
  return (
    <>
      {!!files.length && (
        <ContentColumns
          as="ul"
          layout="paired"
          aria-label={t("media.attachments")}
          className="media-grid"
          data-pair={
            (files.length === 2 && files.every((file) => isMediaImage(file.content_type))) ||
            undefined
          }
        >
          {files.map((file) => (
            <li key={file.id}>
              <AttachmentTile file={file} onOpen={() => setSelected(file.id)} />
              <span className="media-actions">
                <AttachmentDownload id={file.file_id} name={file.filename} />
                {remove && (
                  <NavigationButton
                    title={t("media.remove")}
                    disabled={busy}
                    aria-label={t("copy.labelValue", {
                      label: t("media.remove"),
                      value: file.filename,
                    })}
                    onClick={() => remove(file)}
                  >
                    <Trash2 size={18} />
                  </NavigationButton>
                )}
              </span>
            </li>
          ))}
        </ContentColumns>
      )}
      <Pagination
        offset={query.offset}
        count={files.length}
        pending={query.isFetching}
        onChange={query.setOffset}
      />
      {current && (
        <AttachmentPreview
          id={current.file_id}
          name={current.filename}
          attachment={current}
          sourceLabel={sourceLabel}
          sourceAction={sourceAction}
          gallery={
            files.length > 1
              ? { index, count: files.length, select: (next) => setSelected(files[next]?.id) }
              : undefined
          }
          onClose={() => setSelected(undefined)}
        />
      )}
    </>
  );
}
