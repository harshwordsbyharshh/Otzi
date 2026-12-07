import type { AssetType } from "../../types/homepage.ts";

/**
 * Determines whether a media asset should be rendered and controlled as a playable video.
 */
export function isPlayableVideoAsset(
  mediaUrl?: string | null,
  assetType?: AssetType | string | null
): boolean {
  if (!mediaUrl) return false;

  const lower = mediaUrl.toLowerCase();
  const isVideoFile = lower.includes(".mp4") || lower.includes(".webm");
  const isImageExtension = /\.(jpe?g|png|webp|gif|svg)(\?.*)?$/i.test(mediaUrl);

  return (
    isVideoFile ||
    (!isImageExtension &&
      (assetType === "REEL" || assetType === "SHORT FILM"))
  );
}
