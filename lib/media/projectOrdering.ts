/**
 * Strict 3-tier ordering required for public ÖTZI project display:
 * Priority 1: Featured reels, ordered by saved manual position (1..5).
 * Priority 2: All other published reels, newest first.
 * Priority 3: Static posts, campaign artwork, photography projects, and case studies, newest first.
 * Tie-breaker: Deterministic sort by id DESC.
 */
export type OrderableProject = {
  id?: string;
  asset_type: string;
  is_featured?: boolean | null;
  featured_order?: number | null;
  created_at: string;
};

export function compareProjectsForDisplay(
  a: OrderableProject,
  b: OrderableProject
): number {
  const aIsReel = a.asset_type === "REEL";
  const bIsReel = b.asset_type === "REEL";

  const aFeatured = Boolean(
    a.is_featured &&
      aIsReel &&
      a.featured_order &&
      a.featured_order >= 1 &&
      a.featured_order <= 5
  );
  const bFeatured = Boolean(
    b.is_featured &&
      bIsReel &&
      b.featured_order &&
      b.featured_order >= 1 &&
      b.featured_order <= 5
  );

  // Priority 1: Both are featured reels -> sort by manual position ascending (1..5)
  if (aFeatured && bFeatured) {
    return (a.featured_order || 0) - (b.featured_order || 0);
  }
  if (aFeatured) return -1;
  if (bFeatured) return 1;

  // Priority 2 vs Priority 3: Unpinned reels vs non-reels
  if (aIsReel && !bIsReel) return -1;
  if (!aIsReel && bIsReel) return 1;

  // Within the same tier: newest first by created_at DESC with deterministic tie-break
  const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
  const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
  if (timeB !== timeA) {
    return timeB - timeA;
  }
  return (b.id || "").localeCompare(a.id || "");
}
