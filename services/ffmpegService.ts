import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';
import { AspectRatio } from '../types';

let ffmpeg: FFmpeg | null = null;

// Check if the environment supports SharedArrayBuffer (required for ffmpeg.wasm)
const isCrossOriginIsolated = () => {
  if ('crossOriginIsolated' in window && window.crossOriginIsolated) {
    return true;
  }
  return false;
};

const loadFFmpeg = async () => {
  if (ffmpeg) return ffmpeg;

  const instance = new FFmpeg();
  const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.10/dist/esm';

  console.log("Loading FFmpeg instance...");
  try {
    console.log("Fetching core from:", baseURL);
    await instance.load({
      coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
      wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
    });
    ffmpeg = instance;
    return ffmpeg;
  } catch (error) {
    console.error("Failed to load FFmpeg core:", error);
    ffmpeg = null;

    if (!isCrossOriginIsolated()) {
      throw new Error("ブラウザのセキュリティ制限によりFFmpegが起動できませんでした。Cross-Origin-Opener-Policy等の設定が必要です。");
    }
    throw new Error("FFmpegの読み込みに失敗しました。");
  }
};

const parseTimeToSeconds = (timeStr: string): number => {
  if (!timeStr) return 0;
  const parts = timeStr.split(':').map(Number);
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
};

// Helper to ensure dimensions are even numbers (required by many codecs)
const makeEven = (n: number) => {
  const val = Math.floor(n);
  return val % 2 === 0 ? val : val - 1;
};

export const processVideoClip = async (
  videoFile: File,
  videoWidth: number,
  videoHeight: number,
  startTime: string,
  endTime: string,
  aspectRatio: AspectRatio,
  onProgress: (progress: number) => void
): Promise<Blob> => {
  console.log("processVideoClip start:", { startTime, endTime, aspectRatio });
  const ffmpegInstance = await loadFFmpeg();
  console.log("FFmpeg loaded successfully");

  const inputFileName = 'input.mp4';
  const outputFileName = 'output.mp4';

  try {
    // Write file to memory
    await ffmpegInstance.writeFile(inputFileName, await fetchFile(videoFile));

    const startSec = parseTimeToSeconds(startTime);
    const endSec = parseTimeToSeconds(endTime);
    const duration = Math.max(0, endSec - startSec);

    // --- Letterbox Logic (Fit to Box and Pad) ---
    // Standardize width to 1080px for high quality
    const TARGET_WIDTH = 1080;
    let targetHeight = 1920; // Default 9:16

    if (aspectRatio === '4:5') targetHeight = 1350;
    if (aspectRatio === '1:1') targetHeight = 1080;

    // Filter chain:
    // 1. scale: Resize input to fit within target box (maintaining aspect ratio)
    // 2. pad: Add black borders to fill the target box and center the video
    // force_original_aspect_ratio=decrease ensures it fits INSIDE the box
    // trunc(iw/2)*2 and trunc(ih/2)*2 ensures even dimensions for libx264
    const scaleFilter = `scale=w=${TARGET_WIDTH}:h=${targetHeight}:force_original_aspect_ratio=decrease`;
    const padFilter = `pad=${TARGET_WIDTH}:${targetHeight}:(ow-iw)/2:(oh-ih)/2:black`;

    const cropFilter = `${scaleFilter},${padFilter}`;
    // --------------------------------------------

    // Progress Handler
    const progressCallback = ({ progress }: { progress: number }) => {
      const p = Math.min(Math.max(progress * 100, 0), 100);
      onProgress(Math.round(p));
    };

    ffmpegInstance.on('progress', progressCallback);

    // Command execution
    await ffmpegInstance.exec([
      '-ss', `${startSec}`,
      '-i', inputFileName,
      '-t', `${duration}`,
      '-vf', cropFilter,
      '-c:v', 'libx264',
      '-preset', 'ultrafast',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      outputFileName
    ]);

    // Read output
    const data = await ffmpegInstance.readFile(outputFileName);

    // Explicitly cast to Uint8Array to avoid any ambiguity
    const uint8Data = new Uint8Array(data as any);

    if (uint8Data.length === 0) {
      throw new Error("FFmpeg output file is empty.");
    }

    const blob = new Blob([uint8Data.buffer], { type: 'video/mp4' });


    // Cleanup files
    await ffmpegInstance.deleteFile(inputFileName);
    await ffmpegInstance.deleteFile(outputFileName);

    // Cleanup listener
    ffmpegInstance.off('progress', progressCallback);

    return blob;

  } catch (error) {
    console.error("FFmpeg processing error:", error);
    // Important: If a fatal error occurred, reset the instance
    if (ffmpegInstance) {
      try {
        ffmpegInstance.terminate();
      } catch (e) { /* ignore termination errors */ }
    }
    ffmpeg = null;
    throw error;
  }
};