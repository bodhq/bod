import { FileImage, FileSpreadsheet, FileText, Presentation } from "lucide-react";

import { useTranslation } from "../../i18n/runtime";
import { isMediaImage, mediaFormats } from "../upload";
import { PdfThumbnail } from "./PdfPreview";

function fileSize(bytes: number, language: string) {
  const scale = bytes >= 1024 ** 2 ? 2 : bytes >= 1024 ? 1 : 0;
  const amount = new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(
    bytes / 1024 ** scale,
  );
  return `${amount} ${["B", "KiB", "MiB"][scale]}`;
}

export function FileSummary({
  type,
  size,
  name,
  src,
}: {
  type: string;
  size: number;
  name?: string;
  src?: string;
}) {
  const { t, i18n } = useTranslation();
  const format = mediaFormats.get(type);
  const Icon = isMediaImage(type)
    ? FileImage
    : format === "PPTX"
      ? Presentation
      : format === "CSV" || format === "XLSX"
        ? FileSpreadsheet
        : FileText;
  return (
    <span className="media-summary">
      <span className="media-mark" aria-hidden="true">
        {src && isMediaImage(type) ? <img src={src} alt="" /> : <Icon size={20} />}
        {src && type === "application/pdf" && size <= 2 * 1024 ** 2 && (
          <PdfThumbnail key={src} src={src} />
        )}
      </span>
      <span className="media-copy">
        {name && <strong dir="auto">{name}</strong>}
        <span className="media-meta">
          <span>{format ?? t("media.file")}</span>
          <span>{fileSize(size, i18n.language)}</span>
        </span>
      </span>
    </span>
  );
}
