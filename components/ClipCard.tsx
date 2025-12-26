import React from 'react';
import { ClipSuggestion } from '../types';
import { DownloadIcon, PlayIcon, LoaderIcon } from './Icons';

interface ClipCardProps {
  clip: ClipSuggestion;
  onPlay: (start: string) => void;
  onDownload: (clip: ClipSuggestion) => void;
  isProcessing: boolean;
  progress: number;
}

const ClipCard: React.FC<ClipCardProps> = ({ clip, onPlay, onDownload, isProcessing, progress }) => {
  const getScoreColor = (score: number) => {
    if (score >= 90) return 'text-purple-400 bg-purple-400/10 border-purple-400/20';
    if (score >= 80) return 'text-brand-400 bg-brand-400/10 border-brand-400/20';
    if (score >= 70) return 'text-yellow-400 bg-yellow-400/10 border-yellow-400/20';
    return 'text-gray-400 bg-gray-400/10 border-gray-400/20';
  };

  return (
    <div className="bg-dark-surface/40 backdrop-blur-sm border border-gray-700/50 rounded-2xl p-5 hover:border-brand-500/50 hover:bg-dark-surface/60 transition-all duration-300 flex flex-col justify-between group shadow-lg hover:shadow-brand-500/10">
      <div className="mb-4">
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
        
        <p className="text-gray-400 text-sm line-clamp-3 leading-relaxed">
          {clip.reason}
        </p>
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
          onClick={() => onDownload(clip)}
          disabled={isProcessing}
          className={`flex-1 text-white text-sm py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 transition-all font-medium shadow-lg shadow-brand-900/20 ${
            isProcessing 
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