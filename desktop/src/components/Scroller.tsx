import type { ReactNode, RefObject, UIEventHandler } from "react";
import { ScrollArea } from "@base-ui/react/scroll-area";
import { cx } from "~/lib/util";

/** Full-window scrolling with a scrollbar that floats above the content. */
export function Scroller({ className, viewport, label, covered, inert, closing, onScroll, children }: {
  className: string;
  viewport: RefObject<HTMLDivElement | null>;
  label?: string;
  covered?: boolean;
  inert?: boolean;
  closing?: boolean;
  onScroll: UIEventHandler<HTMLDivElement>;
  children: ReactNode;
}) {
  return (
    <ScrollArea.Root className={cx("scroller", className)} role={label ? "region" : "main"} aria-label={label}
      data-covered={covered || undefined} data-closing={closing || undefined} inert={inert}>
      <ScrollArea.Viewport className="scroller-viewport" ref={viewport} onScroll={onScroll} tabIndex={-1}>
        {children}
      </ScrollArea.Viewport>
      <ScrollArea.Scrollbar className="scrollbar"><ScrollArea.Thumb className="scrollbar-thumb" /></ScrollArea.Scrollbar>
    </ScrollArea.Root>
  );
}
