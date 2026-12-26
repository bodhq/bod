import type { Area } from "react-easy-crop";

import { useMutation } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useState } from "react";
import "react-easy-crop/react-easy-crop.css";

import { useDiscardChanges } from "../../hooks/useDiscardChanges";
import { useTranslation } from "../../i18n/runtime";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { Skeleton } from "../../ui/feedback/Skeleton";
import { FormActions } from "../../ui/forms/FormActions";
import { Slider } from "../../ui/forms/Slider";
import { Stack } from "../../ui/layout/Flow";
import { Dialog } from "../../ui/overlays/Dialog";
import { cropAvatar } from "../crop-avatar";

const Cropper = lazy(() => import("react-easy-crop"));

// pro orez noveho obrazku, pro nahled ulozeneho pouzij Avatar.
export function AvatarCropDialog({
  file,
  onSave,
  onClose,
}: {
  file: File;
  onSave: (cropped: File) => Promise<unknown>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [source, setSource] = useState("");
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Area>();
  const [loadError, setLoadError] = useState(false);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSource(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const save = useMutation({
    mutationFn: async () => {
      if (!area) return;
      await onSave(await cropAvatar(file, area));
    },
    onSuccess: onClose,
  });
  const dirty = !loadError && !save.isSuccess;
  const close = useDiscardChanges(dirty, save.isPending, onClose);
  return (
    <Dialog
      open
      title={t("profile.cropTitle")}
      description={loadError ? undefined : t("profile.cropDescription")}
      onClose={close}
      showCancel={loadError}
      busy={save.isPending}
      size="compact"
    >
      {loadError ? (
        <ErrorState message={t("profile.photoLoadError")} />
      ) : (
        <Stack>
          <div className="avatar-crop-canvas" aria-busy={!area}>
            {source && (
              <Suspense fallback={<Skeleton className="size-full" />}>
                <Cropper
                  image={source}
                  crop={crop}
                  zoom={zoom}
                  aspect={1}
                  cropShape="round"
                  showGrid={false}
                  zoomWithScroll={false}
                  disableAutomaticStylesInjection
                  onCropChange={setCrop}
                  onZoomChange={setZoom}
                  onCropComplete={(_percent, pixels) => setArea(pixels)}
                  cropperProps={{ "aria-label": t("profile.cropPosition"), role: "group" }}
                  mediaProps={{ alt: "", onError: () => setLoadError(true) }}
                />
              </Suspense>
            )}
          </div>
          <Slider
            label={t("profile.cropZoom")}
            value={zoom}
            min={1}
            max={3}
            step={0.01}
            disabled={save.isPending}
            onChange={(event) => setZoom(event.target.valueAsNumber)}
          />
          {save.isError && <ErrorState message={t("profile.cropError")} />}
          <FormActions
            onCancel={close}
            dirty={dirty}
            pending={save.isPending}
            disabled={!area}
            submitLabel={t("profile.cropSave")}
            onSubmit={() => save.mutate()}
          />
        </Stack>
      )}
    </Dialog>
  );
}
