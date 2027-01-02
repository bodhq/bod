import { GripVertical } from "lucide-react";

// pro uchopeni presouvane polozky, vedle tazeni nabidni i presun klavesnici.
export function DragHandle({ touchOnly = false }: { touchOnly?: boolean }) {
  return (
    <span aria-hidden="true" className="ui-drag-handle" data-touch-only={touchOnly || undefined}>
      <GripVertical size={16} />
    </span>
  );
}
