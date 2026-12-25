import { Paperclip, X } from "lucide-react";
import { useId, useRef, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import {
  mediaAccept,
  mediaExtensionCount,
  mediaFileKey,
  mediaSizeLimit,
  mediaType,
  selectMediaFiles,
} from "../upload";
import { LocalAttachment } from "./AttachmentPreview";

const limitMiB = mediaSizeLimit / 1024 ** 2;

export function useMediaSelection() {
  const { t } = useTranslation();
  return (files: File[], incoming: File[], multiple = true, limit?: number) => {
    const selection = selectMediaFiles(multiple ? files : [], incoming, multiple ? limit : 1);
    const skipped = selection.rejected[0];
    if (!skipped) return { files: selection.files, error: "" };
    if (!multiple) return { files, error: t("media.invalid", { limitMiB }) };
    const reason = !skipped.size
      ? t("media.emptyFile")
      : skipped.size > mediaSizeLimit
        ? t("media.tooLarge", { limitMiB })
        : !mediaType(skipped)
          ? t("media.unsupported")
          : t("media.tooMany");
    return {
      files: selection.files,
      error: t("media.skipped", { name: skipped.name, reason, count: selection.rejected.length }),
    };
  };
}

// pro dosud neodeslane soubory, ulozene zobraz pres StoredAttachments.
export function AttachmentQueue({
  files,
  onChange,
  disabled,
}: {
  files: File[];
  onChange: (files: File[]) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  if (!files.length) return null;
  return (
    <ul className="media-queue" aria-label={t("media.attachments")}>
      {files.map((file) => (
        <li key={mediaFileKey(file)}>
          <LocalAttachment file={file} />
          <NavigationButton
            title={t("media.remove")}
            disabled={disabled}
            aria-label={t("copy.labelValue", { label: t("media.remove"), value: file.name })}
            onClick={() => onChange(files.filter((other) => other !== file))}
          >
            <X size={17} />
          </NavigationButton>
        </li>
      ))}
    </ul>
  );
}

// pro pridani souboru, omezeni typu a poctu predej podle agendy.
export function AttachmentPicker({
  files,
  onChange,
  disabled,
  multiple = false,
  limit,
}: {
  files: File[];
  onChange: (files: File[]) => void;
  disabled?: boolean;
  multiple?: boolean;
  limit?: number;
}) {
  const { t } = useTranslation();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [warning, setWarning] = useState<{ message: string; selection: File[]; limit?: number }>();
  const error =
    warning &&
    warning.limit === limit &&
    warning.selection.length === files.length &&
    warning.selection.every((file, i) => file === files[i])
      ? warning.message
      : undefined;
  const [dragging, setDragging] = useState(false);
  const choose = useMediaSelection();
  const select = (incoming: File[]) => {
    if (disabled || !incoming.length) return;
    const next = choose(files, incoming, multiple, limit);
    setWarning(next.error ? { message: next.error, selection: next.files, limit } : undefined);
    if (next.files.length && (!multiple || next.files.length > files.length)) onChange(next.files);
  };
  const label = t(
    multiple ? "media.chooseFiles" : files.length ? "media.replaceFile" : "media.chooseFile",
  );
  return (
    <div className="media-picker">
      <input
        ref={input}
        hidden
        type="file"
        multiple={multiple}
        disabled={disabled}
        accept={mediaAccept}
        aria-label={label}
        onChange={(event) => {
          select(Array.from(event.currentTarget.files ?? []));
          event.currentTarget.value = "";
        }}
      />
      <NavigationButton
        size="default"
        className="media-drop"
        aria-label={label}
        aria-describedby={id}
        title={t("media.accepted", { formats: mediaExtensionCount, limitMiB })}
        onPaste={(event) => {
          if (!event.clipboardData.files.length) return;
          event.preventDefault();
          select([...event.clipboardData.files]);
        }}
        disabled={disabled}
        data-dragging={dragging || undefined}
        onClick={() => input.current?.click()}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = disabled ? "none" : "copy";
          setDragging(!disabled);
        }}
        onDragLeave={(event) => {
          if (
            !(event.relatedTarget instanceof Node) ||
            !event.currentTarget.contains(event.relatedTarget)
          )
            setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (!event.currentTarget.matches(":disabled")) select([...event.dataTransfer.files]);
        }}
      >
        <Paperclip aria-hidden="true" size={18} />
        <span className="media-drop-label">{label}</span>
        <span className="media-drop-hint">
          {t(multiple ? "media.dropFiles" : "media.dropFile")}
        </span>
        <span className="media-meta">{t("media.maxSize", { limitMiB })}</span>
        <span id={id} className="sr-only">
          {t("media.accepted", { formats: mediaExtensionCount, limitMiB })}
        </span>
      </NavigationButton>
      {error && (
        <p className="media-error" role="alert">
          {error}
        </p>
      )}
      <AttachmentQueue
        files={files}
        onChange={(next) => {
          setWarning(undefined);
          onChange(next);
        }}
        disabled={disabled}
      />
    </div>
  );
}
