import type { EmojiPickerProps } from "./EmojiPicker";

import { EmojiPicker as Picker } from "frimousse";
import { useLayoutEffect, useRef, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { useScrollEdges } from "../navigation/scroll-edges";
import { Tooltip } from "../overlays/Tooltip";
import { resolveEmojiData } from "./emoji-data";
import { SearchControl } from "./SearchControl";

// pro vnitrni obsah otevrene nabidky, na strance pouzij EmojiPicker se spoustecem.
export default function EmojiPickerContent({
  onSelect,
  disabled = false,
  autoFocus = true,
  selected = [],
}: EmojiPickerProps) {
  const { t, i18n } = useTranslation();
  const viewport = useRef<HTMLDivElement>(null);
  const cell = useRef<HTMLSpanElement>(null);
  const viewportEdges = useScrollEdges(viewport);
  const [columns, setColumns] = useState(6);
  useLayoutEffect(() => {
    const grid = viewport.current;
    const ruler = cell.current;
    if (!grid || !ruler) return;
    const measure = () => {
      const size = Number.parseFloat(getComputedStyle(ruler).width);
      if (!grid.clientWidth || !Number.isFinite(size) || size <= 0) return;
      setColumns(Math.max(1, Math.floor(grid.clientWidth / size)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    observer.observe(ruler);
    return () => observer.disconnect();
  }, []);
  return (
    <Picker.Root
      className="ui-emoji-picker"
      locale={i18n.resolvedLanguage ?? "cs"}
      columns={columns}
      resolveEmojiData={resolveEmojiData}
      onEmojiSelect={(emoji) => {
        if (!disabled) onSelect(emoji.emoji);
      }}
    >
      <span className="ui-emoji-measure" ref={cell} aria-hidden="true" />
      <SearchControl>
        <Picker.Search
          autoFocus={autoFocus}
          type="search"
          onKeyDown={(event) => {
            if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
            const popover = event.currentTarget.closest<HTMLElement>(":popover-open");
            if (!popover) return;
            event.preventDefault();
            event.stopPropagation();
            popover.hidePopover();
          }}
          aria-label={t("emoji.search")}
          placeholder={t("emoji.search")}
          className="ui-control"
          disabled={disabled}
        />
      </SearchControl>
      <Picker.Viewport ref={viewportEdges} className="ui-emoji-viewport">
        <Picker.Loading className="ui-emoji-state">{t("emoji.loading")}</Picker.Loading>
        <Picker.Empty className="ui-emoji-state">{t("emoji.empty")}</Picker.Empty>
        <Picker.List
          components={{
            CategoryHeader: ({ category, ...props }) => (
              <div {...props} className="ui-emoji-category">
                {category.label}
              </div>
            ),
            Emoji: ({ emoji, ...props }) => (
              <Tooltip label={emoji.label}>
                {/* biome-ignore lint/a11y/useSemanticElements: virtualizovana mrizka Frimousse vyzaduje interaktivni gridcell mimo tabulku */}
                <button
                  {...props}
                  type="button"
                  role="gridcell"
                  className="ui-emoji-option"
                  disabled={disabled}
                  aria-selected={selected.includes(emoji.emoji)}
                >
                  {emoji.emoji}
                </button>
              </Tooltip>
            ),
          }}
        />
      </Picker.Viewport>
    </Picker.Root>
  );
}
