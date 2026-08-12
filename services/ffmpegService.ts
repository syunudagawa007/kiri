import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';
import { AspectRatio, ClipSegment } from '../types';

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

const mapFfmpegError = (error: unknown): Error => {
  let errorMessage = "動画の処理に失敗しました。";
  if (error instanceof Error) {
    if (error.message.includes('out of memory')) {
      errorMessage = "メモリ不足です。ブラウザを再起動して、別の動画を試してください。";
    } else if (error.message.includes('CORS')) {
      errorMessage = "CORSエラー: 外部URLの動画にアクセスできません。";
    } else if (error.message.includes('empty')) {
      errorMessage = "出力ファイルが生成されませんでした。動画形式を確認してください。";
    } else if (error.message.includes('Cross-Origin')) {
      errorMessage = error.message;
    } else {
      errorMessage = `エラー: ${error.message}`;
    }
  }
  return new Error(errorMessage);
};

export const processVideoClip = async (
  videoFile: File,
  videoWidth: number,
  videoHeight: number,
  startTime: string,
  endTime: string,
  aspectRatio: AspectRatio,
  onProgress: (progress: number) => void,
  overlayBlob?: Blob | null
): Promise<Blob> => {
  console.log("processVideoClip start:", { startTime, endTime, aspectRatio });
  const ffmpegInstance = await loadFFmpeg();
  console.log("FFmpeg loaded successfully");

  const inputFileName = 'input_video';
  const outputFileName = 'output.mp4';

  try {
    // Write file to memory
    const { fetchFile } = await import('@ffmpeg/util');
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


    // --------------------------------------------

    // Progress Handler
    const progressCallback = ({ progress }: { progress: number }) => {
      onProgress(Math.round(progress * 100));
    };

    ffmpegInstance.on('progress', progressCallback);

    // --- Filter Chain Construction ---
    // Start with the crop/letterbox logic as the base 'v' stream
    let filterComplex = `[0:v]${scaleFilter},${padFilter}[base]`;

    // Inputs array for exec command
    const args = [
      '-ss', `${startSec}`,
      '-i', inputFileName,
      '-t', `${duration}`
    ];

    let currentStream = '[base]';
    let inputIndex = 1; // 0 is main video

    // Handle Single Overlay
    if (overlayBlob) {
      await ffmpegInstance.writeFile('overlay.png', await fetchFile(overlayBlob));
      args.push('-i', 'overlay.png');

      // Overlay at 0:0. 
      // We ensure the overlay size matches TARGET_WIDTH in scaling if needed, 
      // but html-to-image from ClipCard should match the container ratio.
      // We scale the overlay input to match the target dimensions just in case,
      // to avoid mismatch if the screen preview was small.
      filterComplex += `;[${inputIndex}:v]scale=${TARGET_WIDTH}:${targetHeight}[ov];${currentStream}[ov]overlay=0:0[v${inputIndex}]`;
      currentStream = `[v${inputIndex}]`;
      inputIndex++;
    }

    // Map the final stream
    args.push(
      '-filter_complex', filterComplex,
      '-map', currentStream, // Map the final video stream
      '-map', '0:a',         // Keep original audio
      '-c:v', 'libx264',
      '-preset', 'ultrafast',
      '-threads', '4',       // MT optimization
      '-pix_fmt', 'yuv420p',
      '-c:a', 'copy',        // Speed optimization: Copy audio stream instead of re-encoding
      outputFileName
    );

    // Command execution
    await ffmpegInstance.exec(args);

    // Read output
    const data = await ffmpegInstance.readFile(outputFileName);

    // Explicitly cast to Uint8Array to avoid any ambiguity
    const uint8Data = new Uint8Array(data as any);

    if (uint8Data.length === 0) {
      throw new Error("FFmpeg output file is empty.");
    }

    const blob = new Blob([uint8Data.buffer], { type: 'video/mp4' });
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
    throw mapFfmpegError(error);
  }
};

// 編集指示書ベース: 元動画の複数区間をtrim+letterboxしたうえでconcatフィルタで結合し、
// 最後に1回だけ(動画全体で固定の)テキストオーバーレイを合成する
export const processMultiSegmentClip = async (
  videoFile: File,
  aspectRatio: AspectRatio,
  segments: ClipSegment[],
  onProgress: (progress: number) => void,
  overlayBlob?: Blob | null
): Promise<Blob> => {
  if (segments.length === 0) {
    throw new Error("結合するセグメントがありません。");
  }

  const ffmpegInstance = await loadFFmpeg();

  const inputFileName = 'input_video';
  const outputFileName = 'output.mp4';

  try {
    await ffmpegInstance.writeFile(inputFileName, await fetchFile(videoFile));

    const TARGET_WIDTH = 1080;
    let targetHeight = 1920;
    if (aspectRatio === '4:5') targetHeight = 1350;
    if (aspectRatio === '1:1') targetHeight = 1080;

    const scaleFilter = `scale=w=${TARGET_WIDTH}:h=${targetHeight}:force_original_aspect_ratio=decrease`;
    const padFilter = `pad=${TARGET_WIDTH}:${targetHeight}:(ow-iw)/2:(oh-ih)/2:black`;

    const progressCallback = ({ progress }: { progress: number }) => {
      onProgress(Math.round(progress * 100));
    };
    ffmpegInstance.on('progress', progressCallback);

    // 同一ファイルを区間ごとに個別入力として複数回開き、各区間をtrimする
    const args: string[] = [];
    segments.forEach(seg => {
      const startSec = parseTimeToSeconds(seg.start);
      const endSec = parseTimeToSeconds(seg.end);
      const duration = Math.max(0, endSec - startSec);
      args.push('-ss', `${startSec}`, '-i', inputFileName, '-t', `${duration}`);
    });

    const filterParts: string[] = [];
    let concatInputs = '';
    segments.forEach((_, index) => {
      filterParts.push(`[${index}:v]${scaleFilter},${padFilter},setpts=PTS-STARTPTS[v${index}]`);
      filterParts.push(`[${index}:a]asetpts=PTS-STARTPTS[a${index}]`);
      concatInputs += `[v${index}][a${index}]`;
    });
    filterParts.push(`${concatInputs}concat=n=${segments.length}:v=1:a=1[vout][aout]`);

    let currentVideoStream = '[vout]';

    if (overlayBlob) {
      await ffmpegInstance.writeFile('overlay.png', await fetchFile(overlayBlob));
      const overlayInputIndex = segments.length;
      args.push('-i', 'overlay.png');
      filterParts.push(`[${overlayInputIndex}:v]scale=${TARGET_WIDTH}:${targetHeight}[ov]`);
      filterParts.push(`${currentVideoStream}[ov]overlay=0:0[vfinal]`);
      currentVideoStream = '[vfinal]';
    }

    args.push(
      '-filter_complex', filterParts.join(';'),
      '-map', currentVideoStream,
      '-map', '[aout]',
      '-c:v', 'libx264',
      '-preset', 'ultrafast',
      '-threads', '4',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      outputFileName
    );

    await ffmpegInstance.exec(args);

    const data = await ffmpegInstance.readFile(outputFileName);
    const uint8Data = new Uint8Array(data as any);

    if (uint8Data.length === 0) {
      throw new Error("FFmpeg output file is empty.");
    }

    return new Blob([uint8Data.buffer], { type: 'video/mp4' });

  } catch (error) {
    console.error("FFmpeg multi-segment processing error:", error);

    if (ffmpegInstance) {
      try {
        ffmpegInstance.terminate();
      } catch (e) { /* ignore termination errors */ }
    }
    ffmpeg = null;
    throw mapFfmpegError(error);
  }
};