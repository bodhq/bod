import { lazy, Suspense } from "react";

import { LoadingState } from "../feedback/LoadingState";

type Props = {
  value: string;
  size: number;
  label: string;
  unavailable: string;
};

const Code = lazy(async () => {
  try {
    const { QRCodeSVG } = await import("qrcode.react");
    return {
      default: ({ value, size, label }: Props) => (
        <QRCodeSVG
          value={value}
          size={size}
          level="M"
          marginSize={4}
          role="img"
          aria-label={label}
        />
      ),
    };
  } catch {
    return {
      default: ({ unavailable }: Props) => (
        <p role="alert" className="field-error">
          {unavailable}
        </p>
      ),
    };
  }
});

// pro strojove cteni hodnoty, nabidni i pristupnou alternativu bez kamery.
export function QrCode(props: Props) {
  return (
    <Suspense fallback={<LoadingState layout="inline" />}>
      <Code {...props} />
    </Suspense>
  );
}
