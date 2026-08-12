import React, { useState, useRef, useEffect } from 'react';

import { AppState, ClipSuggestion, VideoConfig, CLIP_COUNTS, CLIP_DURATIONS, ASPECT_RATIOS } from './types';
import { generateClips } from './services/geminiService';
import { processVideoClip, processMultiSegmentClip } from './services/ffmpegService';
import { parseInstructionFile, parseInstructionUrl, InstructionClip } from './services/sheetInstructionService';
import { ScissorsIcon, SparklesIcon, RefreshIcon, UploadIcon } from './components/Icons';
import ClipCard from './components/ClipCard';
import VideoModal from './components/VideoModal';

const DEFAULT_CONTEXT = "雑談配信。最近あった面白い話、視聴者からのコメントへの鋭いツッコミ、そして将来の夢について語っている動画。";

const App: React.FC = () => {
  const [appState, setAppState] = useState<AppState>(AppState.IDLE);
  const [config, setConfig] = useState<VideoConfig>({
    videoFile: null,
    videoObjectUrl: null,
    videoDuration: 0,
    videoWidth: 0,
    videoHeight: 0,
    videoUrl: '',
    instructionUrl: '',
    clipCount: 10,
    clipDuration: 60,
    aspectRatio: '9:16',
    context: '',
    startTimeFilter: '',
    endTimeFilter: ''
  });
  const [clips, setClips] = useState<ClipSuggestion[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isFetchingVideo, setIsFetchingVideo] = useState(false);

  // 編集指示書(Excel/スプレッドシート)ベースの生成フロー
  const [instructionClips, setInstructionClips] = useState<InstructionClip[] | null>(null);
  const [instructionFileName, setInstructionFileName] = useState<string | null>(null);
  const instructionFileInputRef = useRef<HTMLInputElement>(null);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [activeClip, setActiveClip] = useState<ClipSuggestion | null>(null);

  // Processing State
  const [processingClipId, setProcessingClipId] = useState<string | null>(null);
  const [processingProgress, setProcessingProgress] = useState(0);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const mainVideoRef = useRef<HTMLVideoElement>(null);

  // Clean up object URL on unmount
  useEffect(() => {
    return () => {
      if (config.videoObjectUrl) {
        URL.revokeObjectURL(config.videoObjectUrl);
      }
    };
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Use currentTarget for safer access in React events or cast target
    const file = e.target.files?.[0];
    if (file) {
      if (config.videoObjectUrl) {
        URL.revokeObjectURL(config.videoObjectUrl);
      }
      const url = URL.createObjectURL(file);
      setConfig(prev => ({
        ...prev,
        videoFile: file,
        videoObjectUrl: url,
        videoDuration: 0,
        videoWidth: 0,
        videoHeight: 0
      }));
    }
  };

  const isYouTubeUrl = (url: string) => /(?:youtube\.com|youtu\.be)/i.test(url);

  const handleVideoUrlSubmit = async () => {
    if (!config.videoUrl.trim()) {
      setError("動画URLを入力してください");
      return;
    }

    try {
      setError(null);
      setIsFetchingVideo(true);

      let blob: Blob;
      let fileName = 'video_from_url.mp4';

      if (isYouTubeUrl(config.videoUrl)) {
        // サーバー(yt-dlp)経由でYouTube動画を解決・ストリーミング取得する
        const response = await fetch('/api/resolve-youtube', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ url: config.videoUrl }),
        });
        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          throw new Error(body.error || `HTTPエラー: ${response.status}`);
        }
        blob = await response.blob();
        fileName = 'youtube_video.mp4';
      } else {
        const response = await fetch(config.videoUrl);
        if (!response.ok) {
          throw new Error(`HTTPエラー: ${response.status}`);
        }
        blob = await response.blob();
        if (!blob.type.startsWith('video/')) {
          throw new Error("URLは動画ファイルではありません");
        }
      }

      const file = new File([blob], fileName, { type: blob.type || 'video/mp4' });

      if (config.videoObjectUrl) {
        URL.revokeObjectURL(config.videoObjectUrl);
      }

      const objectUrl = URL.createObjectURL(file);
      setConfig(prev => ({
        ...prev,
        videoFile: file,
        videoObjectUrl: objectUrl,
        videoDuration: 0,
        videoWidth: 0,
        videoHeight: 0
      }));
    } catch (err: any) {
      setError(`URLから動画を読み込めませんでした: ${err.message}`);
    } finally {
      setIsFetchingVideo(false);
    }
  };

  const handleInstructionUrlSubmit = async () => {
    if (!config.instructionUrl.trim()) {
      setError("指示書URLを入力してください");
      return;
    }

    try {
      setError(null);
      const parsed = await parseInstructionUrl(config.instructionUrl);
      if (parsed.length === 0) {
        throw new Error("指示書から有効な行を読み取れませんでした。列見出し(動画名/開始/終了)を確認してください。");
      }
      setInstructionClips(parsed);
      setInstructionFileName(null);
    } catch (err: any) {
      setError(`指示書を読み込めませんでした: ${err.message}`);
    }
  };

  const handleInstructionFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setError(null);
      const parsed = await parseInstructionFile(file);
      if (parsed.length === 0) {
        throw new Error("指示書から有効な行を読み取れませんでした。列見出し(動画名/開始/終了)を確認してください。");
      }
      setInstructionClips(parsed);
      setInstructionFileName(file.name);
      setConfig(prev => ({ ...prev, instructionUrl: '' }));
    } catch (err: any) {
      setError(`指示書を読み込めませんでした: ${err.message}`);
    } finally {
      e.target.value = '';
    }
  };

  const clearInstructionSheet = () => {
    setInstructionClips(null);
    setInstructionFileName(null);
  };

  const handleMetadataLoaded = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const target = e.currentTarget;
    const { duration, videoWidth, videoHeight } = target;
    setConfig(prev => ({ ...prev, videoDuration: duration, videoWidth, videoHeight }));
  };

  const handleAnalysis = async () => {
    if (!config.videoFile) {
      setError("動画ファイルをアップロードしてください");
      return;
    }
    if (!instructionClips && !config.context.trim()) {
      setError("AIへの指示を入力するか、編集指示書を読み込んでください");
      return;
    }

    setAppState(AppState.ANALYZING);
    setError(null);
    setClips([]);

    try {
      // 編集指示書がある場合はAIを一切呼ばず、指示書の内容をそのままクリップとして採用する
      if (instructionClips && instructionClips.length > 0) {
        const generatedClips: ClipSuggestion[] = instructionClips.map((ic, index) => ({
          id: `instruction-${Date.now()}-${index}`,
          title: ic.videoName,
          // プレビュー/サムネイルには先頭区間のみ使用する(結合結果はダウンロード後に確認)
          startTime: ic.segments[0].start,
          endTime: ic.segments[0].end,
          duration: '',
          reason: `編集指示書の${ic.segments.length}区間を結合して生成(プレビューは先頭区間のみ)`,
          viralityScore: 0,
          segments: ic.segments,
          topText: ic.topText,
          bottomText: ic.bottomText,
          aspectRatio: ic.aspectRatio,
        }));
        setClips(generatedClips);
        setAppState(AppState.RESULTS);
        return;
      }

      const contextToUse = config.context.trim() || `(No context provided. Assuming general content for video: ${config.videoFile.name}) ${DEFAULT_CONTEXT}`;
      const timeRange = config.startTimeFilter && config.endTimeFilter ? `${config.startTimeFilter} to ${config.endTimeFilter}` : "Full Video";

      const generatedClips = await generateClips(
        contextToUse,
        config.clipCount,
        timeRange,
        config.videoDuration,
        config.clipDuration
      );
      setClips(generatedClips);
      setAppState(AppState.RESULTS);
    } catch (err: any) {
      console.error("AI Analysis Error:", err);
      const errorMessage = err.message || "不明なエラー";
      setError(`AI分析中にエラーが発生しました: ${errorMessage}`);
      setAppState(AppState.ERROR);
    }
  };

  const reset = () => {
    setAppState(AppState.IDLE);
    setClips([]);
    setError(null);
  };

  const handlePlayClip = (clipId: string) => {
    const clip = clips.find(c => c.id === clipId);
    if (clip) {
      setActiveClip(clip);
      setIsModalOpen(true);
    }
  };

  const handleDownloadClip = async (clip: ClipSuggestion, overlayBlob?: Blob | null) => {
    console.log("handleDownloadClip started for clip:", clip.id);
    if (!config.videoFile) {
      console.error("No video file selected");
      return;
    }

    setProcessingClipId(clip.id);
    setProcessingProgress(0);

    try {
      let width = config.videoWidth;
      let height = config.videoHeight;

      if (width === 0 && mainVideoRef.current) {
        width = mainVideoRef.current.videoWidth;
        height = mainVideoRef.current.videoHeight;
      }

      console.log("Starting FFmpeg processing...", { width, height, clip, hasOverlay: !!overlayBlob });

      const aspectRatio = clip.aspectRatio || config.aspectRatio;

      // 1. Generate Video
      const rawBlob = clip.segments && clip.segments.length > 0
        ? await processMultiSegmentClip(
            config.videoFile,
            aspectRatio,
            clip.segments,
            (progress) => setProcessingProgress(progress),
            overlayBlob
          )
        : await processVideoClip(
            config.videoFile,
            width,
            height,
            clip.startTime,
            clip.endTime,
            aspectRatio,
            (progress) => setProcessingProgress(progress),
            overlayBlob
          );

      // ★ Fix: Explicitly define as video/mp4 to ensure browser respects filename
      const blob = new Blob([rawBlob], { type: 'video/mp4' });

      console.log("Blob fixed type:", blob.type, "size:", blob.size);

      if (blob.size === 0) {
        throw new Error("生成されたファイルが空です。動画形式やファイルサイズを確認してください。");
      }

      // 2. Generate Safe Filename
      // Use strictly alphanumeric characters to prevent download failures
      const timestamp = new Date().getTime();
      const safeTitle = (clip.title || 'clip')
        .replace(/[^a-zA-Z0-9]/g, '_') // Replace non-alphanumeric with underscore
        .substring(0, 20); // Truncate length

      const filename = `MovieCut_${safeTitle}_${timestamp}.mp4`;

      // 3. Execute Download
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.style.display = 'none';
      a.href = url;
      a.download = filename;

      document.body.appendChild(a);
      a.click();

      // Cleanup
      setTimeout(() => {
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
      }, 1000);

    } catch (error: any) {
      console.error("Video processing failed", error);
      const errorMessage = error.message || "不明なエラーが発生しました。ブラウザのコンソールを確認してください。";
      window.alert(`動画の生成に失敗しました:\n${errorMessage}`);
    } finally {
      setProcessingClipId(null);
      setProcessingProgress(0);
    }
  };



  const triggerFileUpload = () => {
    fileInputRef.current?.click();
  };

  return (
    <div className="min-h-screen text-slate-100 flex flex-col font-sans selection:bg-brand-500/30">
      {/* Header */}
      <header className="border-b border-white/5 bg-dark-bg/60 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3 cursor-pointer group" onClick={reset}>
            <div className="w-9 h-9 bg-brand-600 rounded-xl flex items-center justify-center text-white shadow-lg shadow-brand-500/20 group-hover:scale-105 transition-transform">
              <ScissorsIcon className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-bold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-white via-slate-200 to-slate-400">
              MovieCut
            </h1>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl mx-auto w-full p-4 md:p-8">

        {appState === AppState.IDLE || appState === AppState.ANALYZING || appState === AppState.ERROR ? (
          <div className="max-w-4xl mx-auto space-y-8 mt-4 md:mt-10 animate-fade-in-up">
            <div className="text-center space-y-4 mb-10">
              <h2 className="text-4xl md:text-5xl font-extrabold tracking-tight text-white drop-shadow-sm">
                Shorts動画を
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-brand-400 to-emerald-400">一瞬で作成</span>
              </h2>
              <p className="text-gray-400 text-lg md:max-w-2xl mx-auto leading-relaxed">
                長尺動画をアップロードするだけ。AIが「バズる」瞬間を検出し、<br className="hidden md:block" />
                タイトル・要約付きでショート動画用に切り抜きます。
              </p>
            </div>

            <div className="glass-panel rounded-3xl p-6 md:p-10 space-y-10 shadow-2xl relative overflow-hidden">
              {/* Decorative background blur */}
              <div className="absolute -top-20 -right-20 w-64 h-64 bg-brand-500/10 rounded-full blur-3xl pointer-events-none"></div>

              {/* File Upload Area */}
              <div className="space-y-4 relative z-10">
                <label className="flex items-center gap-2 text-sm font-semibold text-gray-300 uppercase tracking-wider">
                  <span className="w-1.5 h-1.5 rounded-full bg-brand-500"></span>
                  Step 1: 動画をアップロード
                </label>

                {/* URL Input */}
                <div className="space-y-2">
                  <label className="text-xs text-gray-400">またはYouTube URL/動画URLを入力</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="https://www.youtube.com/watch?v=... または https://example.com/video.mp4"
                      className="flex-1 bg-dark-surface/50 border border-gray-700 rounded-xl px-4 py-3 text-white placeholder-gray-600 focus:ring-2 focus:ring-brand-500/50 focus:border-brand-500/50 outline-none transition-all"
                      value={config.videoUrl}
                      onChange={(e) => setConfig({ ...config, videoUrl: e.target.value })}
                      disabled={isFetchingVideo}
                    />
                    <button
                      onClick={handleVideoUrlSubmit}
                      disabled={isFetchingVideo}
                      className="px-4 py-3 bg-brand-600 hover:bg-brand-500 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl font-medium transition-all whitespace-nowrap"
                    >
                      {isFetchingVideo ? '取得中...' : '読み込み'}
                    </button>
                  </div>
                </div>

                <div
                  onClick={triggerFileUpload}
                  className={`relative border-2 border-dashed rounded-2xl p-10 flex flex-col items-center justify-center cursor-pointer transition-all duration-300 group ${config.videoFile
                    ? 'border-brand-500/50 bg-brand-500/5'
                    : 'border-gray-700 hover:border-brand-500/50 hover:bg-gray-800/50'
                    }`}
                >
                  <input
                    type="file"
                    ref={fileInputRef}
                    className="hidden"
                    accept="video/*"
                    onChange={handleFileChange}
                  />
                  {config.videoFile ? (
                    <div className="text-center w-full">
                      <div className="w-16 h-16 bg-gradient-to-br from-brand-500 to-emerald-600 rounded-2xl flex items-center justify-center mx-auto mb-4 text-white shadow-lg shadow-brand-500/20">
                        <UploadIcon className="w-8 h-8" />
                      </div>
                      <p className="text-brand-300 font-bold text-lg truncate max-w-sm mx-auto mb-1">{config.videoFile.name}</p>
                      <p className="text-xs text-gray-400">クリックしてファイルを変更</p>
                      <video
                        ref={mainVideoRef}
                        className="hidden"
                        src={config.videoObjectUrl || ''}
                        onLoadedMetadata={handleMetadataLoaded}
                      />
                    </div>
                  ) : (
                    <div className="text-center text-gray-400">
                      <div className="w-16 h-16 bg-dark-surface rounded-2xl flex items-center justify-center mx-auto mb-4 border border-gray-700 group-hover:border-brand-500/30 group-hover:scale-110 transition-transform duration-300">
                        <UploadIcon className="w-8 h-8 opacity-70 group-hover:opacity-100 group-hover:text-brand-400 transition-colors" />
                      </div>
                      <p className="font-semibold text-lg text-gray-300 group-hover:text-white transition-colors">ここに動画をドラッグ&ドロップ</p>
                      <p className="text-sm text-gray-500 mt-2">またはクリックしてファイルを選択 (MP4, MOV)</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Configuration Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 relative z-10">

                {/* Left Column: Metadata */}
                <div className="space-y-6">
                  <label className="flex items-center gap-2 text-sm font-semibold text-gray-300 uppercase tracking-wider">
                    <span className="w-1.5 h-1.5 rounded-full bg-brand-500"></span>
                    Step 2: 基本情報 (任意)
                  </label>

                  <div className="space-y-4">
                    <div className="space-y-2">
                      <label className="text-xs text-gray-400">編集指示書 (任意・Excel/スプレッドシートURL)</label>
                      {instructionClips ? (
                        <div className="flex items-center justify-between gap-2 bg-brand-500/10 border border-brand-500/30 rounded-xl px-4 py-3">
                          <div className="text-sm text-brand-200 truncate">
                            {instructionFileName || config.instructionUrl || '指示書'}を読込済み
                            <span className="text-gray-400"> ({instructionClips.length}本の動画)</span>
                          </div>
                          <button
                            onClick={clearInstructionSheet}
                            className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 text-gray-200 rounded-lg text-xs font-medium whitespace-nowrap"
                          >
                            クリア
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="flex gap-2">
                            <input
                              type="text"
                              placeholder="GoogleスプレッドシートのURL"
                              className="flex-1 bg-dark-surface/50 border border-gray-700 rounded-xl px-4 py-3 text-white placeholder-gray-600 focus:ring-2 focus:ring-brand-500/50 focus:border-brand-500/50 outline-none transition-all"
                              value={config.instructionUrl}
                              onChange={(e) => setConfig({ ...config, instructionUrl: e.target.value })}
                            />
                            <button
                              onClick={handleInstructionUrlSubmit}
                              className="px-3 py-3 bg-brand-600 hover:bg-brand-500 text-white rounded-xl font-medium transition-all whitespace-nowrap text-sm"
                            >
                              読み込み
                            </button>
                          </div>
                          <input
                            type="file"
                            ref={instructionFileInputRef}
                            className="hidden"
                            accept=".xlsx,.xls,.csv"
                            onChange={handleInstructionFileChange}
                          />
                          <button
                            onClick={() => instructionFileInputRef.current?.click()}
                            className="text-xs text-gray-400 hover:text-brand-300 underline underline-offset-2"
                          >
                            またはExcelファイルをアップロード
                          </button>
                        </div>
                      )}
                      <p className="text-xs text-gray-500">
                        指示書がある場合、AIによる再解釈を行わず指示書の内容通りに複数区間を結合して生成します。
                      </p>
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs text-gray-400">抽出範囲 (開始 - 終了)</label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          placeholder="00:00"
                          className="w-full bg-dark-surface/50 border border-gray-700 rounded-xl px-4 py-3 text-white placeholder-gray-600 focus:ring-2 focus:ring-brand-500/50 focus:border-brand-500/50 outline-none transition-all text-center"
                          value={config.startTimeFilter}
                          onChange={(e) => setConfig({ ...config, startTimeFilter: e.target.value })}
                        />
                        <span className="flex items-center text-gray-500">-</span>
                        <input
                          type="text"
                          placeholder="終了なし"
                          className="w-full bg-dark-surface/50 border border-gray-700 rounded-xl px-4 py-3 text-white placeholder-gray-600 focus:ring-2 focus:ring-brand-500/50 focus:border-brand-500/50 outline-none transition-all text-center"
                          value={config.endTimeFilter}
                          onChange={(e) => setConfig({ ...config, endTimeFilter: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Column: Settings */}
                <div className="space-y-6">
                  <label className="flex items-center gap-2 text-sm font-semibold text-gray-300 uppercase tracking-wider">
                    <span className="w-1.5 h-1.5 rounded-full bg-brand-500"></span>
                    Step 3: 生成設定
                  </label>

                  <div className="space-y-6">
                    {/* Count & Duration */}
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <label className="text-xs text-gray-400">クリップ数</label>
                        <select
                          value={config.clipCount}
                          onChange={(e) => setConfig({ ...config, clipCount: Number(e.target.value) })}
                          className="w-full bg-dark-surface/50 border border-gray-700 rounded-xl px-4 py-3 text-white outline-none focus:border-brand-500"
                        >
                          {CLIP_COUNTS.map(c => <option key={c} value={c}>{c}件</option>)}
                        </select>
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs text-gray-400">長さ目安</label>
                        <select
                          value={config.clipDuration}
                          onChange={(e) => setConfig({ ...config, clipDuration: Number(e.target.value) })}
                          className="w-full bg-dark-surface/50 border border-gray-700 rounded-xl px-4 py-3 text-white outline-none focus:border-brand-500"
                        >
                          {CLIP_DURATIONS.map(d => <option key={d} value={d}>{d}秒</option>)}
                        </select>
                      </div>
                    </div>

                    {/* Aspect Ratio */}
                    <div className="space-y-2">
                      <label className="text-xs text-gray-400">画面比率</label>
                      <div className="grid grid-cols-3 gap-2">
                        {ASPECT_RATIOS.map((ratio) => (
                          <button
                            key={ratio.value}
                            onClick={() => setConfig({ ...config, aspectRatio: ratio.value })}
                            className={`py-2 px-1 rounded-xl text-xs font-medium flex flex-col items-center justify-center gap-1 transition-all border ${config.aspectRatio === ratio.value
                              ? 'bg-brand-600 text-white border-brand-500 shadow-lg shadow-brand-900/50'
                              : 'bg-dark-surface/50 text-gray-400 border-transparent hover:bg-gray-700 hover:text-white'
                              }`}
                          >
                            <span className="font-bold">{ratio.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Context Area (Full Width) */}
              <div className="space-y-3 relative z-10">
                <label className="flex justify-between items-center text-sm font-semibold text-gray-300 uppercase tracking-wider">
                  <span className="flex items-center gap-2"><span className="w-1.5 h-1.5 rounded-full bg-brand-500"></span>Step 4: AIへの指示 (重要)</span>
                </label>
                <textarea
                  rows={4}
                  placeholder="例: &#10;・笑い声や歓声のあがるハイライトシーンを中心に抽出して&#10;・冒頭の挨拶と最後のまとめは必ず含めて&#10;・特に3分過ぎの盛り上がっている場面を重視して"
                  className="w-full bg-dark-surface/50 border border-gray-700 rounded-xl px-5 py-4 text-white placeholder-gray-600 focus:ring-2 focus:ring-brand-500/50 focus:border-brand-500/50 outline-none resize-none transition-all leading-relaxed"
                  value={config.context}
                  onChange={(e) => setConfig({ ...config, context: e.target.value })}
                />
              </div>

              {/* Action Button */}
              <div className="pt-4 relative z-10">
                <button
                  onClick={handleAnalysis}
                  disabled={appState === AppState.ANALYZING || !config.videoFile || (!instructionClips && !config.context.trim())}
                  className="btn-generate"
                >
                  {appState === AppState.ANALYZING ? (
                    <>
                      <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
                      <span className="animate-pulse text-gray-400">
                        {instructionClips ? '指示書から生成中...' : 'AIが動画を分析中...'}
                      </span>
                    </>
                  ) : (
                    <>
                      <SparklesIcon className="w-6 h-6" />
                      {instructionClips ? '指示書から切り抜きを生成する' : '切り抜きを生成する'}
                    </>
                  )}
                </button>
              </div>

              {error && (
                <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-red-200 text-sm text-center animate-pulse">
                  {error}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-8 animate-fade-in-up">
            {/* Results Header with Stats */}
            <div className="glass-panel rounded-2xl p-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-6 shadow-xl">
              <div>
                <h2 className="text-2xl font-bold text-white flex items-center gap-3 mb-3">
                  <span className="bg-brand-500 text-white p-2 rounded-lg shadow-lg shadow-brand-500/30">
                    <ScissorsIcon className="w-5 h-5" />
                  </span>
                  生成完了
                </h2>
                <div className="flex flex-wrap gap-3 text-sm">
                  <span className="px-3 py-1 rounded-full bg-white/5 border border-white/10 text-gray-300 flex items-center gap-2">
                    File: <span className="text-white font-medium">{config.videoFile?.name}</span>
                  </span>
                  <span className="px-3 py-1 rounded-full bg-white/5 border border-white/10 text-gray-300">
                    <span className="text-brand-400 font-bold">{config.clipCount}</span> Clips
                  </span>
                  <span className="px-3 py-1 rounded-full bg-white/5 border border-white/10 text-gray-300">
                    <span className="text-yellow-400 font-bold">{config.clipDuration}s</span> Target
                  </span>
                  <span className="px-3 py-1 rounded-full bg-white/5 border border-white/10 text-gray-300">
                    Ratio: <span className="text-purple-400 font-bold">{config.aspectRatio}</span>
                  </span>
                </div>
              </div>
              <button
                onClick={reset}
                className="px-5 py-2.5 bg-dark-surface hover:bg-gray-700 text-gray-300 hover:text-white border border-gray-700 rounded-xl flex items-center gap-2 transition-all shadow-sm text-sm font-medium"
              >
                <RefreshIcon className="w-4 h-4" />
                条件を変更して再生成
              </button>
            </div>

            {/* Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 pb-20">
              {clips.map((clip) => (
                <ClipCard
                  key={clip.id}
                  clip={clip}
                  onPlay={() => handlePlayClip(clip.id)}
                  onDownload={(c, overlay) => handleDownloadClip(c, overlay)}
                  isProcessing={processingClipId === clip.id}
                  aspectRatio={clip.aspectRatio || config.aspectRatio}
                  progress={processingClipId === clip.id ? processingProgress : 0}
                  videoSrc={config.videoObjectUrl || undefined}
                />
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Video Modal */}
      {activeClip && (
        <VideoModal
          key={activeClip.id}
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false);
            setActiveClip(null);
          }}
          videoSrc={config.videoObjectUrl}
          startTime={activeClip.startTime}
          endTime={activeClip.endTime}
          aspectRatio={activeClip.aspectRatio || config.aspectRatio}
          onDownload={(c, overlay) => handleDownloadClip(c as ClipSuggestion, overlay)}
          isProcessing={processingClipId === activeClip.id}
          progress={processingClipId === activeClip.id ? processingProgress : 0}
        />
      )}
    </div>
  );
};

export default App;