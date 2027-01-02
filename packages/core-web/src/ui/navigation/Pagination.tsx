import { useTranslation } from "../../i18n/runtime";
import { NavigationButton } from "./NavigationButton";
import { PAGE_SIZE } from "./page-size";

export function pageIndex(value: string) {
  return /^\d{1,6}$/.test(value) ? Number(value) : 0;
}

// po filtrovani nebo odebrani posledni polozky zustan na existujici strance
export function clampPageOffset(offset: number, total: number, pageSize: number) {
  if (total <= 0 || pageSize <= 0) return 0;
  const last = Math.floor((total - 1) / pageSize) * pageSize;
  return Math.max(0, Math.min(offset, last));
}

// pro prechod na konkretni stranku vysledku, pro pripojeni dalsi davky pouzij LoadMore.
export function Pagination({
  offset,
  count,
  total,
  pageSize = PAGE_SIZE,
  pending = false,
  onChange,
  label,
}: {
  offset: number;
  count: number;
  total?: number | null;
  pageSize?: number;
  pending?: boolean;
  onChange: (offset: number) => void;
  label?: string;
}) {
  const { t } = useTranslation();
  if (offset === 0 && (count < pageSize || (total != null && count >= total))) return null;
  return (
    <nav aria-label={label ?? t("pagination.label")} className="ui-pagination">
      <span role="status">
        {pending && !count
          ? t("common.loading")
          : t("pagination.summary", { page: Math.floor(offset / pageSize) + 1, count })}
      </span>
      <div>
        <NavigationButton
          size="default"
          aria-label={t("pagination.previous")}
          disabled={pending || offset === 0}
          onClick={() => onChange(Math.max(0, offset - pageSize))}
        >
          {t("pagination.previous")}
        </NavigationButton>
        <NavigationButton
          size="default"
          aria-label={t("pagination.next")}
          disabled={pending || count < pageSize || (total != null && offset + count >= total)}
          onClick={() => onChange(offset + pageSize)}
        >
          {t("pagination.next")}
        </NavigationButton>
      </div>
    </nav>
  );
}
