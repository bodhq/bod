import type { ReactNode } from "react";

// pro kratky text uvnitr radku, pro bloky pouzij TextContent.
export function InlineText({ children }: { children: string }) {
  const parts: ReactNode[] = [];
  let start = 0;
  for (const match of children.matchAll(/https?:\/\/[^\s<>"']+/giu)) {
    const index = match.index;
    let url = match[0].replace(/[.,;:!?]+$/u, "");
    for (const [open, close] of [
      ["(", ")"],
      ["[", "]"],
      ["{", "}"],
    ] as const) {
      const extra = url.split(close).length - url.split(open).length;
      for (let removed = 0; removed < extra && url.endsWith(close); removed++)
        url = url.slice(0, -1);
    }
    if (index > start) parts.push(children.slice(start, index));
    let valid = false;
    try {
      valid = ["http:", "https:"].includes(new URL(url).protocol);
    } catch {
      /* neplatny odkaz zustane textem */
    }
    parts.push(
      valid ? (
        <a
          key={index}
          className="ui-link"
          href={url}
          target="_blank"
          rel="noopener noreferrer nofollow"
        >
          {url}
        </a>
      ) : (
        url
      ),
    );
    start = index + url.length;
  }
  if (start < children.length) parts.push(children.slice(start));
  return <>{parts}</>;
}

// pro viceodstavcovy obsah, v radku pouzij InlineText.
export function TextContent({
  children,
  linkify = false,
}: {
  children: string;
  linkify?: boolean;
}) {
  return (
    <p className="ui-text-content">{linkify ? <InlineText>{children}</InlineText> : children}</p>
  );
}
