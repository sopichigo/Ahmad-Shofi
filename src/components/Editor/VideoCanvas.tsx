import React, { useRef, useEffect, useState } from 'react';
import { Play, Pause, Maximize, ChevronDown, Eye, EyeOff } from 'lucide-react';
import {
  AspectRatio,
  CaptionSegment,
  CaptionStyle,
  FilterPreset,
  ReframeMode,
  VideoClip,
  VideoOverlayClip,
} from '../../types/editor';
import { formatCanvasFont } from '../../utils/localFonts';

interface VideoCanvasProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  videoSrc: string;
  activeClip: VideoClip | null;
  captions: CaptionSegment[];
  overlays?: VideoOverlayClip[];
  activeOverlayId?: string | null;
  currentTime: number;
  totalDuration?: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  aspectRatio: AspectRatio;
  onChangeAspectRatio?: (ratio: AspectRatio) => void;
  reframeMode: ReframeMode;
  activeFilter: FilterPreset;
  activeCaptionStyle: CaptionStyle;
  captionFontFamily?: string;
  captionColor: string;
  onUpdateCaptionPosition?: (captionId: string, yPercent: number) => void;
  onSelectOverlay?: (overlayId: string) => void;
  onUpdateOverlay?: (overlayId: string, patch: Partial<VideoOverlayClip>) => void;
}

function formatPlayerTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const f = Math.floor((safe % 1) * 30);
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s
    .toString()
    .padStart(2, '0')}:${f.toString().padStart(2, '0')}`;
}

const CanvasOverlayItem: React.FC<{
  overlay: VideoOverlayClip;
  currentTime: number;
  isPlaying: boolean;
  isSelected: boolean;
  onSelect: () => void;
  onStartDrag: (e: React.MouseEvent) => void;
  onStartResize: (e: React.MouseEvent) => void;
}> = ({
  overlay,
  currentTime,
  isPlaying,
  isSelected,
  onSelect,
  onStartDrag,
  onStartResize,
}) => {
  const ovVideoRef = useRef<HTMLVideoElement | null>(null);
  const targetTime = Math.max(0, (overlay.sourceStart || 0) + (currentTime - overlay.startTime));

  useEffect(() => {
    const vid = ovVideoRef.current;
    if (!vid || overlay.mediaType !== 'video') return;
    vid.muted = Boolean(overlay.isMuted);
    vid.volume = Math.max(0, Math.min(1, (overlay.volume ?? 100) / 100));
    if (Math.abs(vid.currentTime - targetTime) > 0.28) {
      try {
        vid.currentTime = targetTime;
      } catch {
        // ignore seek before metadata
      }
    }
    if (isPlaying && vid.paused && !vid.ended) {
      vid.play().catch(() => {});
    } else if (!isPlaying && !vid.paused) {
      vid.pause();
    }
  }, [overlay.mediaType, overlay.isMuted, overlay.volume, targetTime, isPlaying]);

  return (
    <div
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      onMouseDown={(e) => {
        e.stopPropagation();
        onSelect();
        onStartDrag(e);
      }}
      style={{
        left: `${overlay.x}%`,
        top: `${overlay.y}%`,
        width: `${overlay.scale}%`,
        opacity: Math.max(0, Math.min(1, (overlay.opacity ?? 100) / 100)),
        transform: 'translate(-50%, -50%)',
      }}
      className={`absolute z-15 cursor-move select-none group ${
        isSelected ? 'ring-2 ring-[#19b5fe] shadow-lg' : 'hover:ring-1 hover:ring-[#19b5fe]/70'
      }`}
    >
      <div
        style={{ borderRadius: `${overlay.borderRadius || 0}px` }}
        className="w-full overflow-hidden bg-black/20"
      >
        {overlay.mediaType === 'video' ? (
          <video
            ref={ovVideoRef}
            src={overlay.src}
            playsInline
            muted={Boolean(overlay.isMuted)}
            className="w-full h-auto block pointer-events-none"
          />
        ) : (
          <img
            src={overlay.src}
            alt={overlay.name}
            draggable={false}
            className="w-full h-auto block pointer-events-none"
          />
        )}
      </div>

      {isSelected && (
        <>
          <div className="absolute -top-5 left-0 px-1.5 py-0.5 rounded bg-[#19b5fe] text-[#08121a] text-[9px] font-semibold truncate max-w-[140px] pointer-events-none">
            {overlay.name}
          </div>
          <div
            onMouseDown={(e) => {
              e.stopPropagation();
              onStartResize(e);
            }}
            className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-sm bg-[#19b5fe] border border-white cursor-nwse-resize shadow"
            title="Seret untuk ubah ukuran overlay"
          />
        </>
      )}
    </div>
  );
};

export const VideoCanvas: React.FC<VideoCanvasProps> = ({
  videoRef,
  videoSrc,
  activeClip,
  captions,
  overlays = [],
  activeOverlayId = null,
  currentTime,
  totalDuration = 0,
  isPlaying,
  onTogglePlay,
  aspectRatio,
  onChangeAspectRatio,
  reframeMode,
  activeFilter,
  activeCaptionStyle,
  captionFontFamily = '',
  captionColor,
  onUpdateCaptionPosition,
  onSelectOverlay,
  onUpdateOverlay,
}) => {
  const [showSafeZones, setShowSafeZones] = useState(false);
  const [isDraggingCaption, setIsDraggingCaption] = useState(false);
  const [overlayDragState, setOverlayDragState] = useState<{
    id: string;
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    initX: number;
    initY: number;
    initScale: number;
  } | null>(null);
  const [flashActive, setFlashActive] = useState(false);
  const [ratioMenuOpen, setRatioMenuOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activeClip?.transitionIn === 'flash' && Math.abs(currentTime - activeClip.startTime) < 0.25) {
      setFlashActive(true);
      const timer = setTimeout(() => setFlashActive(false), 250);
      return () => clearTimeout(timer);
    }
  }, [currentTime, activeClip]);

  const currentCaption = captions.find(
    (cap) => currentTime >= cap.start && currentTime <= cap.end
  );

  const getFilterStyle = (preset: FilterPreset): string => {
    switch (preset) {
      case 'cinematic':
        return 'contrast(1.1) brightness(0.95) saturate(1.15)';
      case 'teal-orange':
        return 'contrast(1.2) saturate(1.3) hue-rotate(-8deg)';
      case 'vibrant':
        return 'saturate(1.45) contrast(1.1)';
      case 'noir':
        return 'grayscale(100%) contrast(1.3) brightness(0.9)';
      case 'warm-sunset':
        return 'sepia(0.25) saturate(1.25) contrast(1.05)';
      default:
        return 'none';
    }
  };

  const getCanvasDimensions = () => {
    switch (aspectRatio) {
      case '9:16':
        return 'h-full max-h-[340px] aspect-[9/16]';
      case '1:1':
        return 'h-full max-h-[320px] aspect-square';
      case '4:5':
        return 'h-full max-h-[330px] aspect-[4/5]';
      case '16:9':
      default:
        return 'w-full max-w-[540px] aspect-video';
    }
  };

  const activeOverlays = overlays.filter(
    (ov) => !ov.isHidden && currentTime >= ov.startTime && currentTime <= ov.endTime
  );

  const handleCaptionMouseDown = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsDraggingCaption(true);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (overlayDragState && containerRef.current && onUpdateOverlay) {
      const rect = containerRef.current.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      if (overlayDragState.mode === 'move') {
        const dxPct = ((e.clientX - overlayDragState.startX) / rect.width) * 100;
        const dyPct = ((e.clientY - overlayDragState.startY) / rect.height) * 100;
        const nextX = Math.max(5, Math.min(95, Math.round(overlayDragState.initX + dxPct)));
        const nextY = Math.max(5, Math.min(95, Math.round(overlayDragState.initY + dyPct)));
        onUpdateOverlay(overlayDragState.id, { x: nextX, y: nextY });
      } else {
        const dxPct = ((e.clientX - overlayDragState.startX) / rect.width) * 100 * 2;
        const nextScale = Math.max(15, Math.min(100, Math.round(overlayDragState.initScale + dxPct)));
        onUpdateOverlay(overlayDragState.id, { scale: nextScale });
      }
      return;
    }

    if (!isDraggingCaption || !containerRef.current || !currentCaption) return;
    const rect = containerRef.current.getBoundingClientRect();
    const offsetY = e.clientY - rect.top;
    const percentY = Math.max(15, Math.min(88, Math.round((offsetY / rect.height) * 100)));
    if (onUpdateCaptionPosition) {
      onUpdateCaptionPosition(currentCaption.id, percentY);
    }
  };

  const handleMouseUp = () => {
    setIsDraggingCaption(false);
    setOverlayDragState(null);
  };

  const handleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      el.requestFullscreen?.().catch(() => {});
    }
  };

  return (
    <div
      ref={panelRef}
      className="flex-1 min-w-0 bg-[#161618] border border-[#26262a] rounded-lg flex flex-col overflow-hidden"
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
    >
      {/* Center Video Preview Stage */}
      <div className="flex-1 min-h-0 flex items-center justify-center p-3">
        <div
          ref={containerRef}
          onClick={activeClip ? onTogglePlay : undefined}
          className={`relative bg-black flex items-center justify-center overflow-hidden ${
            activeClip ? 'cursor-pointer' : ''
          } ${getCanvasDimensions()}`}
        >
          {/* Background Blur for 'fit-blur' Reframe Mode */}
          {activeClip && reframeMode === 'fit-blur' && aspectRatio === '9:16' && (
            <div className="absolute inset-0 overflow-hidden pointer-events-none opacity-50 scale-125 blur-xl">
              <video src={videoSrc} className="w-full h-full object-cover" muted />
            </div>
          )}

          {/* Main Video Element */}
          {activeClip && (
            <video
              ref={videoRef}
              src={videoSrc}
              playsInline
              style={{
                filter: getFilterStyle(
                  activeClip?.filter && activeClip.filter !== 'none' ? activeClip.filter : activeFilter
                ),
                transform: `scale(${activeClip?.zoomPunch ? 1.08 : 1.0})`,
                transition: 'transform 0.2s ease-out',
              }}
              className={`w-full h-full ${
                aspectRatio === '9:16'
                  ? reframeMode === 'fit-blur'
                    ? 'object-contain relative z-10'
                    : 'object-cover'
                  : 'object-contain'
              }`}
            />
          )}

          {/* White Flash Transition Overlay */}
          {flashActive && (
            <div className="absolute inset-0 bg-white z-20 pointer-events-none animate-out fade-out duration-300" />
          )}

          {/* Glitch Overlay */}
          {activeClip?.transitionIn === 'glitch' && (
            <div className="absolute inset-0 pointer-events-none mix-blend-screen opacity-20 bg-gradient-to-r from-red-500 via-green-500 to-blue-500 animate-pulse" />
          )}

          {/* Picture-in-Picture Video & Photo Overlays */}
          {activeOverlays.map((ov) => (
            <CanvasOverlayItem
              key={ov.id}
              overlay={ov}
              currentTime={currentTime}
              isPlaying={isPlaying}
              isSelected={activeOverlayId === ov.id}
              onSelect={() => onSelectOverlay?.(ov.id)}
              onStartDrag={(e) =>
                setOverlayDragState({
                  id: ov.id,
                  mode: 'move',
                  startX: e.clientX,
                  startY: e.clientY,
                  initX: ov.x,
                  initY: ov.y,
                  initScale: ov.scale,
                })
              }
              onStartResize={(e) =>
                setOverlayDragState({
                  id: ov.id,
                  mode: 'resize',
                  startX: e.clientX,
                  startY: e.clientY,
                  initX: ov.x,
                  initY: ov.y,
                  initScale: ov.scale,
                })
              }
            />
          ))}

          {/* Styled Subtitles / Captions */}
          {currentCaption && (() => {
            const capSize = currentCaption.fontSize || 18;
            const isSmall = capSize <= 16;
            const gapCls = isSmall ? 'gap-x-1 gap-y-0.5' : 'gap-x-1.5 gap-y-1';
            const padCls = isSmall ? 'px-1 py-0' : 'px-1.5 py-0.5';
            const resolvedFontFamily =
              currentCaption.fontFamily || captionFontFamily
                ? formatCanvasFont(currentCaption.fontFamily || captionFontFamily)
                : undefined;

            return (
              <div
                onMouseDown={handleCaptionMouseDown}
                style={{
                  top: `${currentCaption.positionY || 75}%`,
                  fontFamily: resolvedFontFamily,
                }}
                className="absolute left-3 right-3 z-25 text-center transform -translate-y-1/2 cursor-grab active:cursor-grabbing hover:ring-1 hover:ring-[#1e96ea]/60 rounded p-1"
              >
                {activeCaptionStyle === 'hormozi-yellow' && (
                  <div className={`flex flex-wrap items-center justify-center ${gapCls} font-black uppercase tracking-tight leading-snug text-white`}>
                    {currentCaption.words.map((w, idx) => {
                      const isActive = currentTime >= w.start && currentTime <= w.end;
                      return (
                        <span
                          key={idx}
                          className={`inline-block ${padCls} rounded transition-transform duration-100 ${
                            isActive ? 'scale-110 text-black font-extrabold' : 'text-white'
                          }`}
                          style={{
                            backgroundColor: isActive ? captionColor || '#FFDE00' : 'transparent',
                            fontSize: `${capSize}px`,
                            textShadow: isActive
                              ? 'none'
                              : '1px 1px 0px #000, -1px -1px 0px #000, 1px -1px 0px #000, -1px 1px 0px #000, 0px 2px 4px rgba(0,0,0,0.85)',
                          }}
                        >
                          {w.word}
                        </span>
                      );
                    })}
                  </div>
                )}

                {activeCaptionStyle === 'karaoke-pop' && (
                  <div className={`flex flex-wrap items-center justify-center ${gapCls} font-extrabold tracking-wide leading-snug text-white`}>
                    {currentCaption.words.map((w, idx) => {
                      const isActive = currentTime >= w.start && currentTime <= w.end;
                      const isPast = currentTime > w.end;
                      return (
                        <span
                          key={idx}
                          className={`inline-block transition-all duration-150 ${
                            isActive ? 'scale-110 text-yellow-300' : isPast ? 'text-white' : 'text-white/60'
                          }`}
                          style={{
                            fontSize: `${capSize}px`,
                            textShadow: '0 2px 4px rgba(0,0,0,0.9)',
                          }}
                        >
                          {w.word}
                        </span>
                      );
                    })}
                  </div>
                )}

                {activeCaptionStyle === 'neon-cyber' && (
                  <div className={`flex flex-wrap items-center justify-center ${gapCls} font-black uppercase tracking-wider leading-snug text-cyan-300`}>
                    {currentCaption.words.map((w, idx) => {
                      const isActive = currentTime >= w.start && currentTime <= w.end;
                      return (
                        <span
                          key={idx}
                          className={`inline-block ${isSmall ? 'px-0.5' : 'px-1'} rounded transition-all duration-100 ${
                            isActive ? 'scale-110 text-pink-400 bg-black/60 border border-pink-500/50' : 'text-cyan-300'
                          }`}
                          style={{ fontSize: `${capSize}px` }}
                        >
                          {w.word}
                        </span>
                      );
                    })}
                  </div>
                )}

                {activeCaptionStyle === 'cinematic-minimal' && (
                  <div className={`inline-block bg-black/70 backdrop-blur-md ${isSmall ? 'px-2.5 py-1' : 'px-4 py-1.5'} rounded-full border border-white/10 text-white font-medium leading-snug`}>
                    <span style={{ fontSize: `${capSize}px` }}>{currentCaption.text}</span>
                  </div>
                )}

                {activeCaptionStyle === 'red-marker' && (
                  <div className={`flex flex-wrap items-center justify-center ${gapCls} font-black leading-snug text-white`}>
                    {currentCaption.words.map((w, idx) => {
                      const isActive = currentTime >= w.start && currentTime <= w.end;
                      return (
                        <span
                          key={idx}
                          className={`inline-block ${padCls} rounded transition-all ${
                            isActive ? 'bg-red-600 text-white' : 'text-white'
                          }`}
                          style={{
                            fontSize: `${capSize}px`,
                            textShadow: '2px 2px 2px rgba(0,0,0,0.9)',
                          }}
                        >
                          {w.word}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* TikTok / Shorts Safe Zones Guide */}
          {showSafeZones && aspectRatio === '9:16' && (
            <div className="absolute inset-0 pointer-events-none z-20 border border-dashed border-red-500/50">
              <div className="absolute top-0 left-0 right-0 h-14 bg-red-500/10 border-b border-red-500/30" />
              <div className="absolute right-0 top-16 bottom-20 w-14 bg-red-500/10 border-l border-red-500/30" />
              <div className="absolute bottom-0 left-0 right-14 h-20 bg-red-500/10 border-t border-red-500/30" />
            </div>
          )}
        </div>
      </div>

      {/* Bottom CapCut Player Transport Bar */}
      <div className="h-10 px-4 flex items-center justify-between shrink-0 relative">
        {/* Left: Cyan Tabular Timecode */}
        <div className="font-mono tabular-nums text-[11px] flex items-center gap-1.5">
          <span className="text-[#19b5fe]">{formatPlayerTimecode(currentTime)}</span>
          <span className="text-zinc-600">/</span>
          <span className="text-zinc-400">{formatPlayerTimecode(totalDuration)}</span>
        </div>

        {/* Center: Clean Play / Pause Control */}
        <button
          type="button"
          onClick={onTogglePlay}
          disabled={!activeClip}
          className="p-1.5 text-zinc-200 hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
          title="Play / Pause (Spasi)"
        >
          {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4" />}
        </button>

        {/* Right: Fit / Ratio Selector + Safe Zone + Fullscreen */}
        <div className="flex items-center gap-2 relative">
          {aspectRatio === '9:16' && activeClip && (
            <button
              type="button"
              onClick={() => setShowSafeZones(!showSafeZones)}
              className={`p-1.5 rounded text-xs transition-colors cursor-pointer ${
                showSafeZones ? 'text-[#19b5fe] bg-[#1a2c38]' : 'text-zinc-400 hover:text-zinc-200'
              }`}
              title="Safe Zones 9:16"
            >
              {showSafeZones ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            </button>
          )}

          <div className="relative">
            <button
              type="button"
              onClick={() => setRatioMenuOpen(!ratioMenuOpen)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#232327] hover:bg-[#2c2c31] border border-[#323238] text-[11px] font-medium text-zinc-200 transition-colors cursor-pointer"
            >
              <span>{aspectRatio === '16:9' ? 'Fit' : aspectRatio}</span>
              <ChevronDown className="w-3 h-3 text-zinc-400" />
            </button>

            {ratioMenuOpen && (
              <div className="absolute right-0 bottom-8 w-28 bg-[#1e1e22] border border-[#323238] rounded-lg shadow-xl py-1 z-40">
                {(['16:9', '9:16', '1:1', '4:5'] as AspectRatio[]).map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => {
                      onChangeAspectRatio?.(ratio);
                      setRatioMenuOpen(false);
                    }}
                    className={`w-full px-3 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                      aspectRatio === ratio
                        ? 'text-[#19b5fe] bg-[#1a2c38]/60 font-semibold'
                        : 'text-zinc-300 hover:bg-[#2a2a30]'
                    }`}
                  >
                    {ratio === '16:9' ? 'Fit (16:9)' : ratio}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="h-3.5 w-px bg-[#2b2b30]" />

          <button
            type="button"
            onClick={handleFullscreen}
            className="p-1 text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer"
            title="Layar Penuh"
          >
            <Maximize className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
