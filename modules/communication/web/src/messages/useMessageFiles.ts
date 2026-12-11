import { uploadMediaFile, useTranslation, validMediaFile } from "@bod/core";
import { useState } from "react";

import { useMessageFileDraft } from "./MessageFileDrafts";

export function useMessageFiles(key: string) {
  const { t } = useTranslation("communication");
  const { files, setFiles, uploads } = useMessageFileDraft(key);
  const [error, setError] = useState<unknown>(null);

  return {
    files,
    error,
    add: (incoming: File[]) => {
      if (files.length + incoming.length > 20 || incoming.some((file) => !validMediaFile(file))) {
        setError(new Error(t("invalidFiles")));
        return;
      }
      setFiles([
        ...files,
        ...incoming.filter(
          (file) =>
            !files.some(
              (item) =>
                item.name === file.name &&
                item.size === file.size &&
                item.lastModified === file.lastModified,
            ),
        ),
      ]);
      setError(null);
    },
    remove: (file: File) => {
      setFiles(files.filter((item) => item !== file));
      uploads.delete(file);
    },
    clear: () => {
      setFiles([]);
      for (const file of files) uploads.delete(file);
      setError(null);
    },
    prepare: async () => {
      const ids: string[] = [];
      for (const file of files) {
        let entry = uploads.get(file);
        if (!entry) {
          entry = { commandId: crypto.randomUUID() };
          uploads.set(file, entry);
        }
        if (!entry.id) entry.id = (await uploadMediaFile(file, entry.commandId)).id;
        ids.push(entry.id);
      }
      return ids;
    },
  };
}
