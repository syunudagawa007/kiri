export type AspectRatio = '9:16' | '4:5' | '1:1';

export interface ClipSegment {
  start: string;
  end: string;
}

export interface ClipSuggestion {
  id: string;
  title: string;
  startTime: string;
  endTime: string;
  duration: string;
  reason: string;
  viralityScore: number;
  // 編集指示書ベースの生成の場合のみ設定される(AI提案の場合はundefined)
  segments?: ClipSegment[];
  topText?: string;
  bottomText?: string;
  aspectRatio?: AspectRatio;
}

export interface VideoConfig {
  videoFile: File | null;
  videoObjectUrl: string | null;
  videoDuration: number; // Duration in seconds
  videoWidth: number;
  videoHeight: number;
  videoUrl: string;
  instructionUrl: string;
  clipCount: number;
  clipDuration: number; // Target duration in seconds
  aspectRatio: AspectRatio;
  context: string;
  startTimeFilter: string;
  endTimeFilter: string;
}

export enum AppState {
  IDLE,
  ANALYZING,
  RESULTS,
  ERROR
}

export const CLIP_COUNTS = [10, 15, 20, 30];
export const CLIP_DURATIONS = [20, 30, 40, 60];
export const ASPECT_RATIOS: { value: AspectRatio; label: string; desc: string }[] = [
  { value: '9:16', label: '9:16', desc: 'TikTok / Shorts / Reels' },
  { value: '4:5', label: '4:5', desc: 'IG Feed (縦長)' },
  { value: '1:1', label: '1:1', desc: 'Square / X' },
];