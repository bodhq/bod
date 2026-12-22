import type { ReactNode } from "react";
import type { EmojiPickerProps } from "./EmojiPicker";

import { Plus } from "lucide-react";
import { useId, useRef, useState } from "react";

import { NavigationButton } from "../navigation/NavigationButton";
import { ActionMenu } from "../overlays/ActionMenu";
import { useOverlayPresence } from "../overlays/useOverlayPresence";
import { EmojiPicker } from "./EmojiPicker";

export function ReactionPicker({
  children,
  label,
  moreLabel,
  ...picker
}: Omit<EmojiPickerProps, "autoFocus"> & {
  children: ReactNode;
  label: string;
  moreLabel: string;
}) {
  const id = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const library = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const present = useOverlayPresence(library, expanded);
  const focusSearch = useRef(false);

  return (
    <div
      className="ui-reaction-chooser"
      data-expanded={expanded}
      onKeyDownCapture={(event) => {
        if (!expanded || event.key !== "Escape" || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        setExpanded(false);
        toggle.current?.focus({ preventScroll: true });
      }}
    >
      <ActionMenu className="ui-reaction-picker" orientation="horizontal" label={label}>
        {children}
        <NavigationButton
          ref={toggle}
          aria-label={moreLabel}
          title={moreLabel}
          aria-controls={id}
          aria-expanded={expanded}
          onClick={(event) => {
            // na dotykove obrazovce by klavesnice zakryla vyber
            focusSearch.current = event.detail === 0;
            setExpanded(!expanded);
          }}
        >
          <Plus size={20} aria-hidden="true" />
        </NavigationButton>
      </ActionMenu>
      <div id={id} ref={library} className="ui-reaction-library" inert={!expanded}>
        <div>{present && <EmojiPicker {...picker} autoFocus={focusSearch.current} />}</div>
      </div>
    </div>
  );
}
