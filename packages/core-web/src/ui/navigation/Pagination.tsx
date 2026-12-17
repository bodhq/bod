import { useTranslation } from "../../i18n/runtime";
import { NavigationButton } from "./NavigationButton";

export function Pagination({
  offset,
  count,
  total,
  pageSize = 50,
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
  if (offset === 0 && count < pageSize) return null;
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
