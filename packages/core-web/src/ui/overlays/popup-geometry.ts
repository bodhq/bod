import { viewportInsets } from "../layout/viewport";

// oba typy nabidek ctou stejne rozestupy v px z motivu hostitele
export function popupGeometry(style: CSSStyleDeclaration | undefined, minimum?: number) {
  const offset = Number.parseFloat(style?.getPropertyValue("--popup-gap") ?? "");
  const inset = Number.parseFloat(style?.getPropertyValue("--popup-inset") ?? "");
  return {
    collisionPadding: viewportInsets(style, minimum ?? (Number.isFinite(inset) ? inset : 12)),
    sideOffset: Number.isFinite(offset) ? offset : 6,
  };
}
