import { forwardRef } from "react";

interface FileInputProps {
  accept: string;
  multiple?: boolean;
  disabled?: boolean;
  "aria-label"?: string;
  onFiles: (files: File[]) => void;
}

// Skrytý výběr spouštěj přes ref z pojmenovaného tlačítka. Validaci určuje příjemce.
export const FileInput = forwardRef<HTMLInputElement, FileInputProps>(function FileInput(
  { onFiles, ...props },
  ref,
) {
  return (
    <input
      {...props}
      ref={ref}
      hidden
      type="file"
      onChange={({ currentTarget }) => {
        const files = Array.from(currentTarget.files ?? []);
        // Tentýž soubor lze vybrat znovu i po chybě nebo během asynchronního zpracování.
        currentTarget.value = "";
        if (files.length) onFiles(files);
      }}
    />
  );
});
