/// <reference lib="dom" />
import React, { useRef, useEffect, useState } from 'react';
import { AspectRatio } from '../types';
import { PlayIcon, PauseIcon, DownloadIcon, LoaderIcon } from './Icons';

interface VideoModalProps {
  isOpen: boolean;
  onClose: () => void;
  videoSrc: string | null;
  startTime: string;
  endTime: string;
  aspectRatio: AspectRatio;
  onDownload: (c: any, overlay?: Blob | null) => void;
  isProcessing: boolean;
  progress: number;
}

const VideoModal: React.FC<VideoModalProps> = ({ 
  isOpen, 
  onClose, 
  videoSrc, 
  startTime, 
  endTime, 
  aspectRatio, 
  onDownload, 
  isProcessing, 
  progress 
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0); // 0 to 100
  const [currentTimeDisplay, setCurrentTimeDisplay] = useState("00:00");
  
  const parseTimeToSeconds = (timeStr: string): number => {
    if (!timeStr) return 0;
    const parts = timeStr.split(':').map(Number);
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return 0;
  };

  const startSeconds = parseTimeToSeconds(startTime);
  const endSeconds = parseTimeToSeconds(endTime);
  const duration = endSeconds - startSeconds;

  // Reset video when opening or changing clip
  useEffect(() => {
    if (isOpen && videoRef.current && videoSrc) {
      videoRef.current.currentTime = startSeconds;
      const playPromise = videoRef.current.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      }
    }
  }, [isOpen, videoSrc, startTime]);

  const togglePlay = () => {
    if (videoRef.current) {
      if (isPlaying) {
        videoRef.current.pause();
      } else {
        videoRef.current.play();
      }
      setIsPlaying(!isPlaying);
    }
  };

  const handleTimeUpdate = () => {
    if (videoRef.current) {
      const current = videoRef.current.currentTime;
      
      // Loop Logic
      if (current >= endSeconds) {
        videoRef.current.currentTime = startSeconds;
        videoRef.current.play();
        return;
      }
      if (current < startSeconds) {
         videoRef.current.currentTime = startSeconds;
      }

      // Update progress
      const relativeTime = current - startSeconds;
      const percent = (relativeTime / duration) * 100;
      setVideoProgress(Math.min(Math.max(percent, 0), 100));
      
      // Format display time (relative 00:00)
      const mins = Math.floor(relativeTime / 60);
      const secs = Math.floor(relativeTime % 60);
      setCurrentTimeDisplay(`${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    const seekTime = startSeconds + (val / 100) * duration;
    if (videoRef.current) {
      videoRef.current.currentTime = seekTime;
      setVideoProgress(val);
    }
  };

  if (!isOpen || !videoSrc) return null;

  // Determine container aspect ratio class
  const getAspectRatioClass = () => {
    switch (aspectRatio) {
      case '9:16': return 'aspect-[9/16] max-h-[70vh]';
      case '4:5': return 'aspect-[4/5] max-h-[70vh]';
      case '1:1': return 'aspect-square max-h-[70vh]';
      default: return 'aspect-video';
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 backdrop-blur-sm p-4" onClick={onClose}>
      <div 
        className="relative w-full max-w-lg bg-dark-card border border-gray-700 rounded-xl overflow-hidden flex flex-col shadow-2xl" 
        onClick={e => e.stopPropagation()}
      >
        <div className="flex justify-between items-center p-3 border-b border-gray-800 bg-dark-bg">
          <h3 className="text-white font-semibold text-sm">Preview ({aspectRatio})</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-white transition-colors">
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>

        {/* Video Container */}
        <div className="flex-1 bg-black flex items-center justify-center overflow-hidden relative w-full py-4">
          <div className={`relative w-full ${getAspectRatioClass()} overflow-hidden bg-black mx-auto shadow-2xl border border-gray-800`}>
             <video
                ref={videoRef}
                src={videoSrc}
                className="w-full h-full object-cover pointer-events-auto"
                muted={false}
                playsInline
                // No controls
                onTimeUpdate={handleTimeUpdate}
                onClick={togglePlay}
             />
          </div>
        </div>

        {/* Custom Controls */}
        <div className="p-4 bg-dark-bg border-t border-gray-800 space-y-3">
          
          {/* Progress Bar */}
          <div className="w-full flex items-center gap-3">
            <span className="text-xs text-gray-400 font-mono w-10 text-right">{currentTimeDisplay}</span>
            <input 
              type="range" 
              min="0" 
              max="100" 
              value={videoProgress} 
              onChange={handleSeek}
              className="flex-1 h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer"
            />
            <span className="text-xs text-gray-400 font-mono w-10">
              {Math.floor(duration / 60).toString().padStart(2, '0')}:{Math.floor(duration % 60).toString().padStart(2, '0')}
            </span>
          </div>

          {/* Buttons */}
          <div className="flex justify-center items-center gap-6">
             <button 
               onClick={togglePlay}
               className="w-12 h-12 bg-white rounded-full flex items-center justify-center text-black hover:scale-105 transition-transform"
             >
               {isPlaying ? <PauseIcon className="w-5 h-5 fill-current" /> : <PlayIcon className="w-5 h-5 fill-current ml-1" />}
             </button>
          </div>
          
           {/* Download Button in Modal */}
           <div className="pt-2 border-t border-gray-800 flex justify-end">
              <button 
                onClick={onDownload}
                disabled={isProcessing}
                className={`text-xs px-3 py-2 rounded flex items-center gap-2 transition-colors ${
                  isProcessing 
                    ? 'bg-brand-900/50 text-brand-300 cursor-not-allowed' 
                    : 'bg-brand-600 hover:bg-brand-500 text-white'
                }`}
              >
                {isProcessing ? (
                  <>
                    <LoaderIcon className="w-3 h-3" />
                    生成中 {progress}%
                  </>
                ) : (
                  <>
                    <DownloadIcon className="w-3 h-3" />
                    保存 (MP4)
                  </>
                )}
              </button>
           </div>

          <div className="text-center text-xs text-gray-500">
            Original: {startTime} - {endTime}
          </div>
        </div>
      </div>
    </div>
  );
};

export default VideoModal;