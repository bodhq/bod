import { useUnsavedChanges } from "@bod/core";
import { createContext, type ReactNode, useContext, useRef, useState } from "react";

type Upload = { commandId: string; id?: string };
type FileDrafts = {
  files: Record<string, File[]>;
  update: (key: string, value: File[]) => void;
  uploads: Map<File, Upload>;
};
const Context = createContext<FileDrafts | null>(null);
export function MessageFileDrafts({ children }: { children: ReactNode }) {
  const [files, setFiles] = useState<Record<string, File[]>>({});
  const uploads = useRef(new Map<File, Upload>());
  useUnsavedChanges(Object.values(files).some((value) => value.length > 0));
  return (
    <Context.Provider
      value={{
        files,
        update: (key, value) => setFiles((current) => ({ ...current, [key]: value })),
        uploads: uploads.current,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useMessageFileDraft(key: string) {
  const context = useContext(Context);
  if (!context) throw new Error("MessageFileDrafts provider required");
  return {
    files: context.files[key] ?? [],
    setFiles: (files: File[]) => context.update(key, files),
    uploads: context.uploads,
  };
}
