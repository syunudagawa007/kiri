import * as XLSX from 'xlsx';
import { AspectRatio, ClipSegment } from '../types';

export interface InstructionClip {
  videoName: string;
  segments: ClipSegment[];
  topText: string;
  bottomText: string;
  aspectRatio: AspectRatio;
}

// 弊社独自テンプレート形式の列見出し(表記ゆれに備えaliasを許容)
const HEADER_ALIASES = {
  videoName: ['動画名'],
  start: ['開始'],
  end: ['終了'],
  topText: ['上部テキスト'],
  bottomText: ['下部テキスト'],
  aspectRatio: ['アスペクト比'],
} as const;

function findColumn(row: Record<string, unknown>, aliases: readonly string[]): string {
  for (const key of Object.keys(row)) {
    if (aliases.includes(key.trim())) {
      return String(row[key] ?? '').trim();
    }
  }
  return '';
}

function parseWorkbookRows(data: ArrayBuffer): Record<string, unknown>[] {
  const workbook = XLSX.read(data, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) return [];
  const sheet = workbook.Sheets[sheetName];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
}

function buildInstructionClips(rows: Record<string, unknown>[]): InstructionClip[] {
  const grouped = new Map<string, InstructionClip>();

  for (const row of rows) {
    const videoName = findColumn(row, HEADER_ALIASES.videoName);
    const start = findColumn(row, HEADER_ALIASES.start);
    const end = findColumn(row, HEADER_ALIASES.end);
    if (!videoName || !start || !end) continue;

    const topText = findColumn(row, HEADER_ALIASES.topText);
    const bottomText = findColumn(row, HEADER_ALIASES.bottomText);
    const aspectRatioRaw = findColumn(row, HEADER_ALIASES.aspectRatio);
    const aspectRatio: AspectRatio =
      aspectRatioRaw === '4:5' || aspectRatioRaw === '1:1' ? aspectRatioRaw : '9:16';

    let clip = grouped.get(videoName);
    if (!clip) {
      clip = { videoName, segments: [], topText: '', bottomText: '', aspectRatio };
      grouped.set(videoName, clip);
    }
    clip.segments.push({ start, end });
    // 上部/下部テキストは動画名ごとに1回入力される想定のため、値がある行を優先して反映する
    if (topText) clip.topText = topText;
    if (bottomText) clip.bottomText = bottomText;
  }

  return Array.from(grouped.values());
}

function resolveGoogleSheetsCsvUrl(url: string): string {
  const match = url.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (!match) return url;
  const gidMatch = url.match(/[?&#]gid=([0-9]+)/);
  const gid = gidMatch ? gidMatch[1] : '0';
  return `https://docs.google.com/spreadsheets/d/${match[1]}/export?format=csv&gid=${gid}`;
}

export async function parseInstructionFile(file: File): Promise<InstructionClip[]> {
  const buffer = await file.arrayBuffer();
  return buildInstructionClips(parseWorkbookRows(buffer));
}

export async function parseInstructionUrl(url: string): Promise<InstructionClip[]> {
  const targetUrl = resolveGoogleSheetsCsvUrl(url);
  const response = await fetch(targetUrl);
  if (!response.ok) {
    throw new Error(`指示書の取得に失敗しました(HTTP ${response.status})`);
  }
  const buffer = await response.arrayBuffer();
  return buildInstructionClips(parseWorkbookRows(buffer));
}
