import type { ReactNode } from "react";

import { EntryHeader } from "../../ui/brand/EntryHeader";

// stejny zacatek pro staticke HTML i cekani na relaci, bez aktivnich prvku a WebGL.
export function EntryPreview({ children }: { children?: ReactNode }) {
  return (
    <div className="login-scene auth-preview">
      <div className="login-glass ui-glass-art" aria-hidden="true" />
      <div className="login-view">
        <EntryHeader />
        {children}
      </div>
    </div>
  );
}
