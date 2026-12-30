import type { ReactElement, ReactNode } from "react";

import { Tooltip as Hint } from "@base-ui/react/tooltip";
import { createContext, useContext, useLayoutEffect, useMemo, useState } from "react";

import { observeViewport } from "../layout/viewport";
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
  const [create, setCreate] = useState<Element | null>(null);
  // Při změně šířky se samotné plus změní na celé tlačítko. Přepočet
  // pozice uvnitř ResizeObserver v Safari vyvolával další změnu rozměrů.
  useLayoutEffect(() => {
    if (!create) return;
    const start = create.getBoundingClientRect();
    return observeViewport(
      () => {
        const rect = create.getBoundingClientRect();
        if (rect.width !== start.width || rect.x !== start.x || rect.y !== start.y) handle.close();
      },
      () => true,
      [create],
    );
  }, [create, handle]);
  const inPopover = container?.hasAttribute("popover");
  return (
    <Hint.Root
      handle={handle}
      onOpenChangeComplete={(open) => {
        if (!open) {
          setContainer(null);
          setCreate(null);
        }
      }}
      onOpenChange={(open, { trigger }) => {
        // portal v body by zustal pod otevrenym dialogem nebo nabidkou
        if (open) {
          setCreate(trigger?.hasAttribute("data-create") ? trigger : null);
          setContainer(trigger?.closest<HTMLElement>("dialog[open], :popover-open") ?? null);
        }
      }}
    >
      {({ payload }) => (
        <Hint.Portal container={container ?? undefined}>
          <PopupBounds gap={8}>
            {(bounds) => (
              <Hint.Positioner
                disableAnchorTracking={!!create}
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
