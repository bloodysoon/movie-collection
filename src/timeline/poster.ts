import { known } from "./history";

const SIZED = /\._V1_[^/]*\.(jpg|jpeg|png)$/i;

/** Amazon's image host resizes on request; everything else is returned untouched. */
export function resized(source: string | null | undefined, width: number) {
  const src = known(source);
  if (!src) return null;
  return /^https:\/\/m\.media-amazon\.com\/images\/M\//.test(src) ? src.replace(SIZED, `._V1_QL85_UX${width}_.$1`) : src;
}

/** A stable colour for titles without artwork. */
export function hueOf(text: string) {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return hash % 360;
}
