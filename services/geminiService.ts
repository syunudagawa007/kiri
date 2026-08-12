import { ClipSuggestion } from "../types";

export const generateClips = async (
  context: string,
  count: number,
  videoTimeRange: string,
  videoDuration: number,
  targetClipDuration: number
): Promise<ClipSuggestion[]> => {
  const res = await fetch("/api/generate-clips", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ context, count, videoTimeRange, videoDuration, targetClipDuration }),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || "AI分析に失敗しました");
  }

  const { clips } = await res.json();
  return clips as ClipSuggestion[];
};
