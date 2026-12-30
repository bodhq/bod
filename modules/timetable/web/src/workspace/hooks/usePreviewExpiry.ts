import { useEffect, useState } from "react";

type Preview = { expires_at: string };

export function previewExpired(preview: Preview) {
  return !(Date.parse(preview.expires_at) > Date.now());
}

export function usePreviewExpiry(preview: Preview | undefined) {
  const deadline = preview?.expires_at;
  const [elapsed, setElapsed] = useState<string>();
  useEffect(() => {
    if (!deadline) return;
    const remaining = Date.parse(deadline) - Date.now();
    if (!(remaining > 0)) return;
    const timer = window.setTimeout(() => setElapsed(deadline), remaining);
    return () => window.clearTimeout(timer);
  }, [deadline]);
  return !!preview && (elapsed === deadline || previewExpired(preview));
}
