import {
  FileArchive,
  FileAudio,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Presentation,
} from "lucide-react";

import { useTranslation } from "../../i18n/runtime";
import { isMediaSource, mediaFormat } from "../upload";
import { PdfThumbnail } from "./PdfPreview";

export function fileSize(bytes: number, language: string) {
  const scale = bytes >= 1024 ** 2 ? 2 : bytes >= 1024 ? 1 : 0;
  const amount = new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(
    bytes / 1024 ** scale,
  );
  return `${amount} ${["B", "KiB", "MiB"][scale]}`;
}

function fileIcon(type: string, format?: string) {
  if (isMediaSource(type)) return FileCode2;
  if (type.startsWith("image/")) return FileImage;
  if (type.startsWith("audio/")) return FileAudio;
  if (type.startsWith("video/")) return FileVideo;
  if (format === "ZIP") return FileArchive;
  if (format === "PPTX" || format === "ODP") return Presentation;
  if (format && ["CSV", "TSV", "XLSX", "ODS"].includes(format)) return FileSpreadsheet;
  return FileText;
}

// pro nazev a vlastnosti souboru, pro obsah pouzij AttachmentPreview.
export function FileSummary({
  type,
  size,
  name,
  hideName,
  src,
}: {
  type: string;
  size: number;
  name?: string;
  hideName?: boolean;
  src?: string;
}) {
  const { t, i18n } = useTranslation();
  const format = mediaFormat(type, name);
  const Icon = fileIcon(type, format);
  return (
    <span className="media-summary">
      <span className="media-mark" aria-hidden="true">
        {src && type.startsWith("image/") ? <img src={src} alt="" /> : <Icon size={20} />}
        {src && type === "application/pdf" && size <= 2 * 1024 ** 2 && (
          <PdfThumbnail key={src} src={src} />
        )}
      </span>
      <span className="media-copy">
        {name && !hideName && <strong dir="auto">{name}</strong>}
        <span className="media-meta">
          <span>{format ?? t("media.file")}</span>
          <span>{fileSize(size, i18n.language)}</span>
        </span>
      </span>
    </span>
  );
}
