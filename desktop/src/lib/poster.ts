import { known } from "~/lib/util";

const STEPS = [40, 220, 400, 640, 1000];

/**
 * Amazon's image host resizes on request: "._V1_SX300.jpg" can become any
 * width. Everything else is returned untouched.
 */
export function posterUrl(source: string | null | undefined, cssWidth: number) {
  const src = known(source);
  if (!src) return null;
  if (!/^https:\/\/m\.media-amazon\.com\/images\/M\//.test(src)) return src;
  const wanted = cssWidth <= 40 ? 40 : cssWidth * Math.min(window.devicePixelRatio || 1, 2);
  const width = STEPS.find((step) => step >= wanted) ?? STEPS[STEPS.length - 1];
  return src.replace(/\._V1_[^/]*\.(jpg|jpeg|png)$/i, `._V1_QL85_UX${width}_.$1`);
}
