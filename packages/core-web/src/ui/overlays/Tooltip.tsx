import type { ReactElement, ReactNode } from "react";

import { Tooltip as Hint } from "@base-ui/react/tooltip";
import { createContext, useContext, useMemo, useState } from "react";

import { PopupBounds } from "./PopupBounds";

type HintContent = {
  label: string;
  side: "top" | "right" | "bottom" | "left";
};

const TooltipHandle = createContext<Hint.Handle<HintContent> | null>(null);

// vsechny popisky v aplikaci sdileji jednu plochu, vcetne bunek tabulek a rozvrhu
// pro spolecnou obsluhu napoved v koreni aplikace, neopakuj u kazde ikony.
export function TooltipProvider({ children }: { children: ReactNode }) {
  const [handle] = useState(() => Hint.createHandle<HintContent>());
  return (
    <TooltipHandle.Provider value={handle}>
      {children}
      <TooltipLayer handle={handle} />
    </TooltipHandle.Provider>
  );
}

// nabidka s rozostrenym pozadim by orezala i popisek s pevnou pozici
function showAbovePopover(element: HTMLDivElement | null) {
  if (element?.isConnected && !element.matches(":popover-open")) element.showPopover();
}

function TooltipLayer({ handle }: { handle: Hint.Handle<HintContent> }) {
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const inPopover = container?.hasAttribute("popover");
  return (
    <Hint.Root
      handle={handle}
      onOpenChangeComplete={(open) => {
        if (!open) setContainer(null);
      }}
      onOpenChange={(open, { trigger }) => {
        // portal v body by zustal pod otevrenym dialogem nebo nabidkou
        if (open)
          setContainer(trigger?.closest<HTMLElement>("dialog[open], :popover-open") ?? null);
      }}
    >
      {({ payload }) => (
        <Hint.Portal container={container ?? undefined}>
          <PopupBounds gap={8}>
            {(bounds) => (
              <Hint.Positioner
                {...bounds}
                className="ui-tooltip-positioner"
                ref={inPopover ? showAbovePopover : undefined}
                popover={inPopover ? "manual" : undefined}
                positionMethod="fixed"
                collisionBoundary={[]}
                side={payload?.side}
              >
                <Hint.Popup role="tooltip" className="ui-tooltip">
                  {payload?.label}
                </Hint.Popup>
              </Hint.Positioner>
            )}
          </PopupBounds>
        </Hint.Portal>
      )}
    </Hint.Root>
  );
}

type TooltipProps = {
  label?: string | null;
  children: ReactElement<{ id?: string; "aria-label"?: string; children?: ReactNode }>;
  disabled?: boolean;
  side?: HintContent["side"];
};

// pro doplnujici napovedu pri fokusu a najeti, povinny popisek nech viditelny.
export function Tooltip({ label, children, ...options }: TooltipProps) {
  if (!label) return children;
  return (
    <TooltipTrigger {...options} label={label}>
      {children}
    </TooltipTrigger>
  );
}

function TooltipTrigger({
  label,
  children,
  disabled = false,
  side = "top",
}: TooltipProps & { label: string }) {
  const shared = useContext(TooltipHandle);
  const [handle] = useState(() => shared ?? Hint.createHandle<HintContent>());
  const payload = useMemo(() => ({ label, side }), [label, side]);
  const described = label === children.props["aria-label"] || label === children.props.children;
  return (
    <>
      <Hint.Trigger
        id={children.props.id}
        render={children}
        handle={handle}
        payload={payload}
        aria-description={disabled || described ? undefined : label}
        disabled={disabled}
        delay={360}
      />
      {!shared && <TooltipLayer handle={handle} />}
    </>
  );
}
