import { useEffect, useRef } from "react";

// fokus presuneme az po zmene kroku a odemceni poli, nikdy pri prvnim zobrazeni
export function useStepFocus<T extends string>(
  field: T | null,
  focus: (field: T) => void,
  pending = false,
) {
  const previous = useRef(field);
  useEffect(() => {
    if (pending || previous.current === field) return;
    previous.current = field;
    if (field) focus(field);
  }, [field, focus, pending]);
}
