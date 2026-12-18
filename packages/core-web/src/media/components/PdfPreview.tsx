import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import type { ReactNode } from "react";

import { useEffect, useRef, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { MediaPager, MediaViewport } from "./MediaViewport";

async function loadPdf(src: string, cancelled: () => boolean) {
  const [pdf, worker] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  if (cancelled()) return;
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  return pdf.getDocument({ url: src, maxImageSize: 24_000_000, useWasm: false });
}

// nahledy zpracovavame po jednom, aby dlouha konverzace nevytvorila desitky workeru
let thumbnails = Promise.resolve();
export function PdfThumbnail({ src }: { src: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const element = canvas.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    let disposed = false;
    let stop: (() => void) | undefined;
    async function draw(target: HTMLCanvasElement) {
      if (disposed) return;
      const task = await loadPdf(src, () => disposed);
      if (!task) return;
      stop = () => void task.destroy();
      try {
        const document = await task.promise;
        const sheet = await document.getPage(1);
        if (disposed) return;
        const size = sheet.getViewport({ scale: 1 });
        const viewport = sheet.getViewport({ scale: 160 / Math.max(size.width, size.height) });
        target.width = Math.ceil(viewport.width);
        target.height = Math.ceil(viewport.height);
        await sheet.render({ canvas: target, viewport }).promise;
        if (!disposed) setReady(true);
      } finally {
        if (!disposed) await task.destroy();
        stop = undefined;
      }
    }
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      thumbnails = thumbnails.then(() => draw(element)).catch(() => undefined);
    });
    observer.observe(element);
    return () => {
      disposed = true;
      observer.disconnect();
      stop?.();
    };
  }, [src]);
  return <canvas ref={canvas} data-ready={ready || undefined} />;
}

export function PdfPreview({
  src,
  name,
  onError,
  tools,
}: {
  src: string;
  name: string;
  onError: () => void;
  tools: ReactNode;
}) {
  const { t } = useTranslation();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [document, setDocument] = useState<PDFDocumentProxy>();
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [rendered, setRendered] = useState(0);
  const [pageText, setPageText] = useState("");
  useEffect(() => {
    let disposed = false;
    let destroy: (() => void) | undefined;
    async function open() {
      const task = await loadPdf(src, () => disposed);
      if (!task) return;
      destroy = () => {
        void task.destroy();
      };
      const loaded = await task.promise;
      if (!disposed) setDocument(loaded);
    }
    void open().catch(() => {
      if (!disposed) onError();
    });
    return () => {
      disposed = true;
      destroy?.();
    };
  }, [src, onError]);
  useEffect(() => {
    const target = canvas.current;
    if (!document || !target) return;
    let disposed = false;
    let task: RenderTask | undefined;
    async function render(pdf: PDFDocumentProxy, element: HTMLCanvasElement) {
      const sheet = await pdf.getPage(page);
      if (disposed) return;
      const size = sheet.getViewport({ scale: 1 });
      // po gestu doostrime jen aktualni stranku, behem kresleni zustava puvodni nahled viditelny
      const refine = zoom > 1;
      const scale = refine
        ? Math.min(
            (element.clientWidth * zoom * window.devicePixelRatio) / size.width,
            4096 / Math.max(size.width, size.height),
            Math.sqrt(8_000_000 / (size.width * size.height)),
          )
        : Math.min(1800 / size.width, 2600 / size.height);
      const viewport = sheet.getViewport({ scale });
      if (refine && viewport.width <= element.width * 1.1) return;
      const surface = refine ? element.ownerDocument.createElement("canvas") : element;
      surface.width = Math.ceil(viewport.width);
      surface.height = Math.ceil(viewport.height);
      task = sheet.render({ canvas: surface, viewport });
      await task.promise;
      if (disposed) return;
      if (refine) {
        const context = element.getContext("2d");
        if (!context) return;
        element.width = surface.width;
        element.height = surface.height;
        context.drawImage(surface, 0, 0);
        sheet.cleanup();
        return;
      }
      setRendered(page);
      sheet.cleanup();
    }
    void render(document, target).catch(() => {
      if (!disposed && zoom === 1) onError();
    });
    return () => {
      disposed = true;
      task?.cancel();
    };
  }, [document, page, onError, zoom]);
  // zmena meritka nesmi prerusit nacitani textu pro ctecky
  useEffect(() => {
    if (!document || rendered !== page) return;
    let disposed = false;
    void document
      .getPage(page)
      .then((sheet) => sheet.getTextContent())
      .then((text) => {
        if (!disposed)
          setPageText(text.items.map((item) => ("str" in item ? item.str : "")).join(" "));
      })
      .catch(() => {
        if (!disposed) setPageText("");
      });
    return () => {
      disposed = true;
    };
  }, [document, page, rendered]);
  const count = document?.numPages ?? 0;
  const label = t("media.page", { current: page, count });
  return (
    <MediaViewport
      ready={rendered === page}
      onZoomSettled={setZoom}
      tools={
        <>
          {tools}
          {count > 1 && (
            <MediaPager
              kind="page"
              current={page}
              count={count}
              select={(next) => {
                setZoom(1);
                setRendered(0);
                setPageText("");
                setPage(next);
              }}
            />
          )}
        </>
      }
    >
      {rendered !== page && <LoadingState layout="inline" />}
      <canvas
        ref={canvas}
        aria-hidden={rendered !== page || undefined}
        role="img"
        aria-label={t("copy.labelValue", { label: name, value: label })}
      />
      {rendered === page && pageText && <p className="sr-only">{pageText}</p>}
    </MediaViewport>
  );
}
