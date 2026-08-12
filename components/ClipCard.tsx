import React from 'react';
import { ClipSuggestion, AspectRatio } from '../types';
import { DownloadIcon, PlayIcon, LoaderIcon } from './Icons';
import RichTextEditor from './RichTextEditor';

interface ClipCardProps {
  clip: ClipSuggestion;
  onPlay: (start: string) => void;
  onDownload: (clip: ClipSuggestion, overlayBlob?: Blob | null) => void;
  isProcessing: boolean;
  progress: number;
  aspectRatio: AspectRatio;
  videoSrc?: string;
}

const ClipCard: React.FC<ClipCardProps> = ({ clip, onPlay, onDownload, isProcessing, progress, aspectRatio, videoSrc }) => {
  const getScoreColor = (score: number) => {
    if (score >= 90) return 'text-purple-400 bg-purple-400/10 border-purple-400/20';
    if (score >= 80) return 'text-brand-400 bg-brand-400/10 border-brand-400/20';
    if (score >= 70) return 'text-yellow-400 bg-yellow-400/10 border-yellow-400/20';
    return 'text-gray-400 bg-gray-400/10 border-gray-400/20';
  };

  // Calculate Layout Zones based on Aspect Ratio
  // Assuming Source is 16:9 (Landscape)
  const getZoneHeights = () => {
    // Height Percentages
    switch (aspectRatio) {
      case '9:16':
        // Video Height % = 31.64%. Black Bar ~ 34.18% each
        return { bar: '34%', video: '32%' };
      case '4:5':
        // Video Height % = 45%. Black Bar = 27.5% each
        return { bar: '27.5%', video: '45%' };
      case '1:1':
        // Video Height % = 56.25%. Black Bar = 21.875% each
        return { bar: '21.8%', video: '56.4%' };
      default:
        return { bar: '34%', video: '32%' };
    }
  };

  const { bar: barHeight, video: videoHeight } = getZoneHeights();

  /* State for Text Overlay (編集指示書ベースのクリップは固定テキストを初期表示する) */
  const [topText, setTopText] = React.useState(clip.topText || '');
  const [bottomText, setBottomText] = React.useState(clip.bottomText || '');
  const [showOverlay, setShowOverlay] = React.useState(!!(clip.topText || clip.bottomText));
  const [thumbnailUrl, setThumbnailUrl] = React.useState<string | null>(null);
  const overlayRef = React.useRef<HTMLDivElement>(null);
  const videoRef = React.useRef<HTMLVideoElement>(null);

  // Generate thumbnail on mount or when videoSrc changes
  React.useEffect(() => {
    if (!videoSrc) return;

    const generateThumbnail = async () => {
      try {
        const video = document.createElement('video');
        video.src = videoSrc;
        video.crossOrigin = 'anonymous';
        video.preload = 'metadata';

        const parseTimeToSeconds = (timeStr: string): number => {
          if (!timeStr) return 0;
          const parts = timeStr.split(':').map(Number);
          if (parts.length === 2) return parts[0] * 60 + parts[1];
          if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
          return 0;
        };

        video.onloadedmetadata = () => {
          const startSec = parseTimeToSeconds(clip.startTime);
          video.currentTime = startSec;
        };

        video.onseeked = () => {
          const canvas = document.createElement('canvas');
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0);
            const url = canvas.toDataURL('image/jpeg', 0.8);
            setThumbnailUrl(url);
          }
          video.pause();
          video.src = '';
        };
      } catch (error) {
        console.error('Failed to generate thumbnail:', error);
      }
    };

    generateThumbnail();
  }, [videoSrc, clip.startTime]);

  const handleReset = () => {
    setTopText('');
    setBottomText('');
    setShowOverlay(false);
  };

  const handleReflect = () => {
    setShowOverlay(true);
  };

  const handleDownloadWithOverlay = async () => {
    // Generate Single Overlay Blob if showing overlay
    let overlayBlob: Blob | null = null;

    try {
      if (showOverlay && overlayRef.current) {
        if (topText || bottomText) {
          const { toBlob } = await import('html-to-image');

          // Calculate pixelRatio to hit exactly 1080px width
          // Container width in DOM
          const clientWidth = overlayRef.current.clientWidth;
          // Target width
          const targetWidth = 1080;
          const ratio = targetWidth / clientWidth;

          console.log("Generating overlay with ratio:", ratio, "from width:", clientWidth);

          overlayBlob = await toBlob(overlayRef.current, {
            cacheBust: true,
            pixelRatio: ratio,
            width: clientWidth,
            height: overlayRef.current.clientHeight
          });
        }
      }
    } catch (error) {
      console.error("Failed to generate overlay images", error);
      window.alert("テキスト画像の生成に失敗しました。");
      return;
    }

    onDownload(clip, overlayBlob);
  };

  return (
    <div className="bg-dark-surface/40 backdrop-blur-sm border border-gray-700/50 rounded-2xl p-5 hover:border-brand-500/50 hover:bg-dark-surface/60 transition-all duration-300 flex flex-col justify-between group shadow-lg hover:shadow-brand-500/10">
      <div className="mb-4">
        {/* Header (Time & Score) */}
        <div className="flex justify-between items-center mb-3">
          <div className="bg-black/40 border border-white/5 text-xs px-2.5 py-1 rounded-md text-gray-300 font-mono tracking-wide">
            {clip.startTime} - {clip.endTime}
          </div>
          <div className={`text-xs font-bold px-2 py-0.5 rounded border ${getScoreColor(clip.viralityScore)}`}>
            Score: {clip.viralityScore}
          </div>
        </div>

        <h3 className="text-white font-bold text-lg leading-snug mb-3 line-clamp-2 group-hover:text-brand-200 transition-colors">
          {clip.title}
        </h3>

        {/* Preview Area with Overlay */}
        <div className="relative aspect-[9/16] bg-black/50 rounded-lg mb-4 overflow-hidden border border-gray-700/50">
          {/* Thumbnail Background */}
          {thumbnailUrl && (
            <img
              src={thumbnailUrl}
              alt="Thumbnail"
              className="absolute inset-0 w-full h-full object-cover opacity-40"
            />
          )}
          
          {/* Placeholder or Loading state */}
          <div className="absolute inset-0 flex items-center justify-center text-gray-600 text-xs text-center px-4 pointer-events-none">
            {!thumbnailUrl ? 'Preview (Loading...)' : 'Preview'}
          </div>

          {/* Single Overlay Container covering whole video */}
          <div
            ref={overlayRef}
            className={`absolute inset-0 flex flex-col pointer-events-none z-10 ${showOverlay ? 'opacity-100' : 'opacity-0'} transition-opacity`}
          >
            {/* TOP ZONE */}
            <div style={{ height: barHeight }} className="flex items-center justify-center w-full px-4">
              <div
                className="text-white font-bold text-center drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]"
                style={{
                  fontSize: '24px',
                  lineHeight: '1.2',
                  textShadow: '2px 2px 0 #000, -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000'
                }}
                dangerouslySetInnerHTML={{ __html: topText }}
              />
            </div>

            {/* MIDDLE ZONE (Video Placeholder) - Spacer */}
            <div style={{ height: videoHeight }} className="w-full"></div>

            {/* BOTTOM ZONE */}
            <div style={{ height: barHeight }} className="flex items-center justify-center w-full px-4">
              <div
                className="text-white font-bold text-center drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]"
                style={{
                  fontSize: '24px',
                  lineHeight: '1.2',
                  textShadow: '2px 2px 0 #000, -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000'
                }}
                dangerouslySetInnerHTML={{ __html: bottomText }}
              />
            </div>
          </div>
        </div>

        {/* Text Editors */}
        <div className="space-y-4 mb-4">
          <RichTextEditor
            label="上部テキスト (任意)"
            initialHtml={topText}
            onChange={setTopText}
          />

          <RichTextEditor
            label="下部テキスト (任意)"
            initialHtml={bottomText}
            onChange={setBottomText}
          />

          <div className="flex gap-2">
            <button
              onClick={handleReset}
              className="flex-1 bg-gray-700 hover:bg-gray-600 text-gray-200 py-2 rounded-lg text-sm font-medium transition-colors"
            >
              リセット
            </button>
            <button
              onClick={handleReflect}
              className="flex-1 bg-brand-600 hover:bg-brand-500 text-white py-2 rounded-lg text-sm font-medium transition-colors"
            >
              テキスト反映
            </button>
          </div>
        </div>
      </div>

      <div className="flex gap-3 pt-4 border-t border-white/5">
        <button
          onClick={() => onPlay(clip.startTime)}
          className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-200 hover:text-white text-sm py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 transition-all font-medium border border-gray-700"
        >
          <PlayIcon className="w-4 h-4" />
          プレビュー
        </button>
        <button
          onClick={handleDownloadWithOverlay}
          disabled={isProcessing}
          className={`flex-1 text-white text-sm py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 transition-all font-medium shadow-lg shadow-brand-900/20 ${isProcessing
            ? 'bg-brand-900/50 cursor-not-allowed border border-brand-500/20 text-brand-200'
            : 'bg-brand-600 hover:bg-brand-500 border border-brand-500 hover:border-brand-400 hover:shadow-brand-500/25'
            }`}
        >
          {isProcessing ? (
            <>
              <LoaderIcon className="w-4 h-4" />
              <span className="font-mono">{progress}%</span>
            </>
          ) : (
            <>
              <DownloadIcon className="w-4 h-4" />
              保存 (MP4)
            </>
          )}
        </button>
      </div>
    </div>
  );


};

export default ClipCard;