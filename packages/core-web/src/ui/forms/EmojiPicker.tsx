import { lazy, Suspense } from "react";

import { LoadingState } from "../feedback/LoadingState";

const Content = lazy(() => import("./EmojiPickerContent"));

export interface EmojiPickerProps {
  onSelect: (emoji: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  selected?: string[];
}

export function EmojiPicker(props: EmojiPickerProps) {
  return (
    <Suspense fallback={<LoadingState layout="inline" />}>
      <Content {...props} />
    </Suspense>
  );
}
