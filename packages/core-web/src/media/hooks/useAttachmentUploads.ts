import { useRef } from "react";

import { useCommandSession } from "../../api/hooks/useDomainCommand";
import { uploadMediaFile } from "../upload";

// opakovani po vypadku pouzije stejny prikaz a vynecha uz potvrzene soubory
export function useAttachmentUploads() {
  const uploads = useRef(new WeakMap<File, { command: string; id?: string }>());
  const checkSession = useCommandSession();
  return async (files: File[], onProgress?: (current: number) => void) => {
    checkSession();
    const ids: string[] = [];
    for (const file of files) {
      const upload = uploads.current.get(file) ?? { command: crypto.randomUUID() };
      uploads.current.set(file, upload);
      if (!upload.id) {
        onProgress?.(ids.length + 1);
        const result = await uploadMediaFile(file, upload.command);
        checkSession();
        upload.id = result.id;
      }
      ids.push(upload.id);
    }
    return ids;
  };
}
