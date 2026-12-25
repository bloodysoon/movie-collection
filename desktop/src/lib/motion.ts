import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { createStore } from "~/lib/store";

/** Same critically damped spring as --spring-smooth in tokens.css. */
export const SPRING =
  "linear(0, 0.0379, 0.1246, 0.232, 0.3433, 0.449, 0.5445, 0.6277, 0.6987, 0.758, 0.8069, 0.8468, 0.8791, 0.905, 0.9256, 0.9419, 0.9548, 0.9649, 0.9728, 0.979, 0.9838, 0.9876, 0.9904, 0.9927, 0.9944, 0.9957, 0.9967, 0.9975, 1)";

/** "auto" does what Windows does. */
export type Motion = "auto" | "on" | "off";
const MOTION = "mc:motion";
const windowsSaysCalm = matchMedia("(prefers-reduced-motion: reduce)");
export const motion = createStore<Motion>((localStorage.getItem(MOTION) as Motion | null) ?? "auto");
export const windowsMotionOff = createStore(windowsSaysCalm.matches);

/** The styles and everything below look at this one attribute. */
const applyMotion = () => {
  const choice = motion.get();
  windowsMotionOff.set(windowsSaysCalm.matches);
  // Tells the shared timeline that this app decides, not the browser.
  document.documentElement.setAttribute("data-motion", choice);
  document.documentElement.toggleAttribute("data-calm", choice === "off" || (choice === "auto" && windowsSaysCalm.matches));
};
windowsSaysCalm.addEventListener("change", applyMotion);
applyMotion();

export function setMotion(choice: Motion) {
  localStorage.setItem(MOTION, choice);
  motion.set(choice);
  applyMotion();
}

export const reducedMotion = () => document.documentElement.hasAttribute("data-calm");

/**
 * Glides grid items to their new places when the list changes. Only what is
 * on screen moves, so large collections stay smooth.
 */
export function useFlip(grid: RefObject<HTMLElement | null>, order: string) {
  const places = useRef(new Map<string, { x: number; y: number }>());

  const measure = useCallback(() => {
    const next = new Map<string, { x: number; y: number }>();
    for (const child of (grid.current?.children ?? []) as Iterable<HTMLElement>) {
      next.set(child.dataset.id!, { x: child.offsetLeft, y: child.offsetTop });
    }
    return next;
  }, [grid]);

  useLayoutEffect(() => {
    const element = grid.current;
    if (!element) return;
    const before = places.current;
    const after = measure();
    places.current = after;
    if (before.size === 0 || reducedMotion()) return;

    const top = -element.getBoundingClientRect().top - 300;
    const bottom = top + window.innerHeight + 600;
    for (const child of element.children as Iterable<HTMLElement>) {
      const to = after.get(child.dataset.id!)!;
      if (to.y < top || to.y > bottom) continue;
      const from = before.get(child.dataset.id!);
      if (!from || Math.abs(from.y - to.y) > window.innerHeight) {
        child.animate({ opacity: [0, 1], transform: ["scale(.92)", "none"] }, { duration: 420, easing: SPRING });
      } else if (from.x !== to.x || from.y !== to.y) {
        child.animate(
          { transform: [`translate(${from.x - to.x}px, ${from.y - to.y}px)`, "none"] },
          { duration: 520, easing: SPRING }
        );
      }
    }
  }, [order, grid, measure]);

  // Resizing reflows the grid; the next change must start from there.
  useEffect(() => {
    if (!grid.current) return;
    const observer = new ResizeObserver(() => { places.current = measure(); });
    observer.observe(grid.current);
    return () => observer.disconnect();
  }, [grid, measure]);
}
