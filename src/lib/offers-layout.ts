export type OffersLayoutMode = "hidden" | "grid" | "carousel";

export function getOffersLayoutMode(count: number): OffersLayoutMode {
  if (count <= 0) return "hidden";
  if (count <= 3) return "grid";
  return "carousel";
}
