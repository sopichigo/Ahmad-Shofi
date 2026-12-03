import React, { useRef, useState, useEffect } from 'react';
import {
  Scissors,
  Trash2,
  Copy,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Volume2,
  VolumeX,
  RotateCcw,
  RotateCw,
  Magnet,
  Eye,
  EyeOff,
  Video,
  Gauge,
  X,
  Layers,
  Plus,
} from 'lucide-react';
import {
  CaptionSegment,
  VideoClip,
  AudioTrack,
  TransitionType,
  VideoOverlayClip,
} from '../../types/editor';

const filmstripCache = new Map<string, string[]>();
const filmstripPending = new Map<string, Promise<string[]>>();

function extractFilmstripFrames(src: string, mediaType: 'video' | 'image'): Promise<string[]> {
  if (!src) return Promise.resolve([]);
  if (mediaType === 'image') {
    const arr = [src];
    filmstripCache.set(src, arr);
    return Promise.resolve(arr);
  }
  const cached = filmstripCache.get(src);
  if (cached) return Promise.resolve(cached);
  const existing = filmstripPending.get(src);
  if (existing) return existing;

  const promise = new Promise<string[]>((resolve) => {
    const vid = document.createElement('video');
    vid.crossOrigin = 'anonymous';
    vid.muted = true;
    vid.playsInline = true;
    vid.preload = 'auto';

    let settled = false;
    const finish = (frames: string[]) => {
      if (settled) return;
      settled = true;
      vid.removeAttribute('src');
      vid.load();
      if (frames.length > 0) filmstripCache.set(src, frames);
      filmstripPending.delete(src);
      resolve(frames);
    };

    const timeout = window.setTimeout(() => finish([]), 6000);

    vid.onerror = () => {
      window.clearTimeout(timeout);
      finish([]);
    };

    vid.onloadedmetadata = async () => {
      try {
        const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 4;
        const count = 6;
        const canvas = document.createElement('canvas');
        canvas.width = 72;
        canvas.height = 42;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          window.clearTimeout(timeout);
          finish([]);
          return;
        }

        const frames: string[] = [];
        for (let i = 0; i < count; i++) {
          const targetT = Math.min(dur - 0.05, Math.max(0.05, (dur * (i + 0.5)) / count));
          await new Promise<void>((resSeek) => {
            const st = window.setTimeout(() => resSeek(), 650);
            vid.onseeked = () => {
              window.clearTimeout(st);
              resSeek();
            };
            try {
              vid.currentTime = targetT;
            } catch {
              window.clearTimeout(st);
              resSeek();
            }
          });
          try {
            ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
            frames.push(canvas.toDataURL('image/jpeg', 0.55));
          } catch {
            // CORS tainted video — abort cleanly
            window.clearTimeout(timeout);
            finish([]);
            return;
          }
        }
        window.clearTimeout(timeout);
        finish(frames);
      } catch {
        window.clearTimeout(timeout);
        finish([]);
      }
    };

    vid.src = src;
  });

  filmstripPending.set(src, promise);
  return promise;
}

function useFilmstrip(src: string, mediaType: 'video' | 'image'): string[] {
  const [frames, setFrames] = useState<string[]>(() => filmstripCache.get(src) || []);

  useEffect(() => {
    let active = true;
    const cached = filmstripCache.get(src);
    if (cached) {
      setFrames(cached);
      return;
    }
    extractFilmstripFrames(src, mediaType).then((res) => {
      if (active && res.length > 0) setFrames(res);
    });
    return () => {
      active = false;
    };
  }, [src, mediaType]);

  return frames;
}

const ClipFilmstripBackground: React.FC<{
  src: string;
  mediaType: 'video' | 'image';
  widthPx: number;
}> = ({ src, mediaType, widthPx }) => {
  const frames = useFilmstrip(src, mediaType);
  if (frames.length === 0) return null;
  const tileCount = Math.max(2, Math.ceil(widthPx / 52));

  return (
    <div className="absolute inset-0 flex overflow-hidden pointer-events-none opacity-85">
      {Array.from({ length: tileCount }).map((_, idx) => {
        const frameUrl = frames[idx % frames.length];
        return (
          <img
            key={idx}
            src={frameUrl}
            alt=""
            draggable={false}
            className="h-full w-[52px] shrink-0 object-cover border-r border-black/25"
          />
        );
      })}
      <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/35" />
    </div>
  );
};

interface TimelineProps {
  clips: VideoClip[];
  overlays?: VideoOverlayClip[];
  captions: CaptionSegment[];
  audioTracks: AudioTrack[];
  currentTime: number;
  totalDuration: number;
  isPlaying: boolean;
  activeClipId: string | null;
  activeOverlayId?: string | null;
  activeCaptionId: string | null;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSeek: (time: number) => void;
  onTogglePlay: () => void;
  onSelectClip: (clipId: string) => void;
  onSelectOverlay?: (overlayId: string) => void;
  onSelectCaption: (captionId: string) => void;
  onSplitClip: () => void;
  onDeleteClip: (clipId: string) => void;
  onDeleteOverlay?: (overlayId: string) => void;
  onDeleteCaption: (captionId: string) => void;
  onDeleteAudioTrack: (trackId: string) => void;
  onClearTimeline: () => void;
  onDuplicateClip: (clipId: string) => void;
  onChangeSpeed: (clipId: string, speed: number) => void;
  onTrimStart: () => void;
  onTrimClip: (clipId: string, newStart: number, newEnd: number) => void;
  onUpdateOverlay?: (overlayId: string, patch: Partial<VideoOverlayClip>) => void;
  onToggleOverlayTrackMute?: () => void;
  onToggleOverlayTrackHidden?: () => void;
  onDropOverlayFile?: (file: File) => void;
  onChangeTransition: (clipId: string, transition: TransitionType) => void;
  onToggleTrackMute: (trackId: string) => void;
  onChangeTrackVolume: (trackId: string, volume: number) => void;
  onDropFile?: (file: File) => void;
}

export const Timeline: React.FC<TimelineProps> = ({
  clips,
  overlays = [],
  captions,
  audioTracks,
  currentTime,
  totalDuration,
  activeClipId,
  activeOverlayId = null,
  activeCaptionId,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onSeek,
  onSelectClip,
  onSelectOverlay,
  onSelectCaption,
  onSplitClip,
  onDeleteClip,
  onDeleteOverlay,
  onDeleteCaption,
  onDeleteAudioTrack,
  onClearTimeline,
  onDuplicateClip,
  onChangeSpeed,
  onTrimStart,
  onTrimClip,
  onUpdateOverlay,
  onToggleOverlayTrackMute,
  onToggleOverlayTrackHidden,
  onDropOverlayFile,
  onChangeTransition,
  onToggleTrackMute,
  onChangeTrackVolume,
  onDropFile,
}) => {
  const [pixelsPerSecond, setPixelsPerSecond] = useState(40);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [captionsHidden, setCaptionsHidden] = useState(false);
  const [isDragOverEmpty, setIsDragOverEmpty] = useState(false);
  const [isDragOverOverlay, setIsDragOverOverlay] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [trimmingState, setTrimmingState] = useState<{
    clipId: string;
    edge: 'start' | 'end';
    startX: number;
    initialVal: number;
  } | null>(null);
  const [overlayInteraction, setOverlayInteraction] = useState<{
    overlayId: string;
    mode: 'move' | 'trim-start' | 'trim-end';
    startX: number;
    initStart: number;
    initEnd: number;
    initSourceStart: number;
  } | null>(null);

  const timelineScrollRef = useRef<HTMLDivElement>(null);
  const overlayFileInputRef = useRef<HTMLInputElement>(null);

  const isEmpty =
    clips.length === 0 &&
    overlays.length === 0 &&
    captions.length === 0 &&
    audioTracks.length === 0;

  const maxOverlayEnd = overlays.reduce((acc, o) => Math.max(acc, o.endTime), 0);
  const maxTime = Math.max(totalDuration + 4, maxOverlayEnd + 4, 24);
  const timelineWidth = Math.max(960, maxTime * pixelsPerSecond);

  const handleSeekFromEvent = (e: React.MouseEvent | MouseEvent) => {
    if (!timelineScrollRef.current) return;
    const rect = timelineScrollRef.current.getBoundingClientRect();
    const scrollLeft = timelineScrollRef.current.scrollLeft;
    const clickX = e.clientX - rect.left + scrollLeft;
    const rawTime = Math.max(0, Math.min(maxTime, clickX / pixelsPerSecond));
    const snappedTime = snapEnabled ? Math.round(rawTime * 10) / 10 : rawTime;
    onSeek(snappedTime);
  };

  const handleRulerMouseDown = (e: React.MouseEvent) => {
    setIsScrubbing(true);
    handleSeekFromEvent(e);
  };

  useEffect(() => {
    const handleGlobalMouseMove = (e: MouseEvent) => {
      if (isScrubbing) {
        handleSeekFromEvent(e);
      } else if (trimmingState) {
        const deltaX = e.clientX - trimmingState.startX;
        const deltaTime = deltaX / pixelsPerSecond;
        const targetClip = clips.find((c) => c.id === trimmingState.clipId);
        if (!targetClip) return;

        if (trimmingState.edge === 'start') {
          const newStart = Math.max(
            0,
            Math.min(targetClip.endTime - 1, trimmingState.initialVal + deltaTime)
          );
          onTrimClip(targetClip.id, newStart, targetClip.endTime);
        } else {
          const newEnd = Math.max(
            targetClip.startTime + 1,
            trimmingState.initialVal + deltaTime
          );
          onTrimClip(targetClip.id, targetClip.startTime, newEnd);
        }
      } else if (overlayInteraction && onUpdateOverlay) {
        const deltaTime = (e.clientX - overlayInteraction.startX) / pixelsPerSecond;
        const snapDelta = snapEnabled ? Math.round(deltaTime * 10) / 10 : deltaTime;
        const dur = Math.max(0.5, overlayInteraction.initEnd - overlayInteraction.initStart);

        if (overlayInteraction.mode === 'move') {
          const nextStart = Math.max(0, Number((overlayInteraction.initStart + snapDelta).toFixed(2)));
          onUpdateOverlay(overlayInteraction.overlayId, {
            startTime: nextStart,
            endTime: Number((nextStart + dur).toFixed(2)),
          });
        } else if (overlayInteraction.mode === 'trim-start') {
          const nextStart = Math.max(
            0,
            Math.min(overlayInteraction.initEnd - 0.5, Number((overlayInteraction.initStart + snapDelta).toFixed(2)))
          );
          const diff = nextStart - overlayInteraction.initStart;
          onUpdateOverlay(overlayInteraction.overlayId, {
            startTime: nextStart,
            sourceStart: Math.max(0, Number((overlayInteraction.initSourceStart + diff).toFixed(2))),
          });
        } else {
          const nextEnd = Math.max(
            overlayInteraction.initStart + 0.5,
            Number((overlayInteraction.initEnd + snapDelta).toFixed(2))
          );
          onUpdateOverlay(overlayInteraction.overlayId, { endTime: nextEnd });
        }
      }
    };

    const handleGlobalMouseUp = () => {
      setIsScrubbing(false);
      setTrimmingState(null);
      setOverlayInteraction(null);
    };

    if (isScrubbing || trimmingState || overlayInteraction) {
      window.addEventListener('mousemove', handleGlobalMouseMove);
      window.addEventListener('mouseup', handleGlobalMouseUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleGlobalMouseMove);
      window.removeEventListener('mouseup', handleGlobalMouseUp);
    };
  }, [isScrubbing, trimmingState, overlayInteraction, pixelsPerSecond, clips, snapEnabled]);

  const activeClip = clips.find((c) => c.id === activeClipId) || null;
  const allOverlaysMuted = overlays.length > 0 && overlays.every((o) => o.isMuted);
  const allOverlaysHidden = overlays.length > 0 && overlays.every((o) => o.isHidden);

  const handleCycleSpeed = () => {
    if (!activeClip) return;
    const steps = [0.75, 1.0, 1.25, 1.5, 2.0];
    const currentIdx = steps.findIndex((s) => Math.abs(s - (activeClip.speed || 1.0)) < 0.05);
    const nextSpeed = steps[(currentIdx + 1) % steps.length];
    onChangeSpeed(activeClip.id, nextSpeed);
  };

  const formatRulerMarker = (halfSecIdx: number): string => {
    if (halfSecIdx === 0) return '0:00';
    if (halfSecIdx % 2 === 1) return '15f';
    const sec = halfSecIdx / 2;
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const halfSecCount = Math.ceil(maxTime * 2);

  return (
    <div className="h-[268px] shrink-0 bg-[#161618] border border-[#26262a] rounded-lg flex flex-col select-none overflow-hidden">
      <input
        ref={overlayFileInputRef}
        type="file"
        accept="video/*,image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onDropOverlayFile?.(f);
          e.target.value = '';
        }}
      />

      {/* Top CapCut Timeline Toolbar */}
      <div className="h-10 px-3 border-b border-[#232327] flex items-center justify-between shrink-0">
        {/* Left: Compact Action Icons */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onSplitClip}
            disabled={!activeClip}
            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-[#242429] disabled:opacity-30 transition-colors cursor-pointer"
            title="Split Clip at Playhead (C)"
          >
            <Scissors className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-[#242429] disabled:opacity-30 transition-colors cursor-pointer"
            title="Undo (Ctrl+Z)"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-[#242429] disabled:opacity-30 transition-colors cursor-pointer"
            title="Redo (Ctrl+Y)"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => activeClipId && onDuplicateClip(activeClipId)}
            disabled={!activeClipId}
            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-[#242429] disabled:opacity-30 transition-colors cursor-pointer"
            title="Duplicate Clip"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleCycleSpeed}
            disabled={!activeClip}
            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-[#242429] disabled:opacity-30 transition-colors cursor-pointer flex items-center gap-1"
            title="Cycle Clip Speed"
          >
            <Gauge className="w-3.5 h-3.5" />
            {activeClip && activeClip.speed !== 1.0 && (
              <span className="font-mono tabular-nums text-[10px] text-[#19b5fe]">
                {activeClip.speed}x
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              if (activeOverlayId) onDeleteOverlay?.(activeOverlayId);
              else if (activeCaptionId) onDeleteCaption(activeCaptionId);
              else if (activeClipId) onDeleteClip(activeClipId);
            }}
            disabled={!activeClipId && !activeCaptionId && !activeOverlayId}
            className="p-1.5 rounded-md text-zinc-400 hover:text-red-400 hover:bg-[#2a1f21] disabled:opacity-30 transition-colors cursor-pointer"
            title="Delete Selected (Delete)"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onClearTimeline}
            disabled={isEmpty}
            className="p-1.5 rounded-md text-zinc-400 hover:text-red-400 hover:bg-[#2a1f21] disabled:opacity-30 transition-colors cursor-pointer"
            title="Clear Entire Timeline"
          >
            <X className="w-3.5 h-3.5" />
          </button>

          <div className="h-3.5 w-px bg-[#2b2b30] mx-1" />

          <button
            type="button"
            onClick={() => overlayFileInputRef.current?.click()}
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-[#1a2c38] hover:bg-[#223949] border border-[#1e96ea]/50 text-[11px] font-medium text-[#7dd3fc] transition-colors cursor-pointer"
            title="Tambah Video / Foto Overlay di Track Atas"
          >
            <Layers className="w-3 h-3" />
            <span>+ Overlay</span>
          </button>
        </div>

        {/* Right: Active Cyan Snap Magnet + Fit + Zoom Slider */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSnapEnabled(!snapEnabled)}
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              snapEnabled
                ? 'bg-[#1e96ea] text-white'
                : 'text-zinc-400 hover:text-zinc-100 hover:bg-[#242429]'
            }`}
            title="Main Track Magnet / Snap"
          >
            <Magnet className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setPixelsPerSecond(40)}
            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-[#242429] transition-colors cursor-pointer"
            title="Fit Timeline Zoom"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>

          <div className="h-3.5 w-px bg-[#2b2b30] mx-0.5" />

          <button
            type="button"
            onClick={() => setPixelsPerSecond((prev) => Math.max(12, prev - 6))}
            className="p-1 rounded text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer"
            title="Zoom Out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>

          <input
            type="range"
            min={12}
            max={60}
            value={pixelsPerSecond}
            onChange={(e) => setPixelsPerSecond(parseInt(e.target.value, 10))}
            className="w-20 h-1 accent-[#1e96ea] cursor-pointer"
            title="Timeline Zoom"
          />

          <button
            type="button"
            onClick={() => setPixelsPerSecond((prev) => Math.min(60, prev + 6))}
            className="p-1 rounded text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer"
            title="Zoom In"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Timeline Body: Left Narrow Track Controls + Scrollable Ruler/Tracks */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Narrow Track Controls Column */}
        <div className="w-20 shrink-0 border-r border-[#232327] bg-[#151517] flex flex-col">
          <div className="h-6 border-b border-[#232327] shrink-0" />

          {isEmpty ? (
            <div className="flex-1 flex items-center justify-center gap-1.5 px-1.5 text-zinc-500">
              <button
                type="button"
                className="p-1 hover:text-zinc-300 transition-colors cursor-pointer"
                title="Track Audio"
              >
                <Volume2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setCaptionsHidden(!captionsHidden)}
                className="p-1 hover:text-zinc-300 transition-colors cursor-pointer"
                title="Toggle Track Visibility"
              >
                {captionsHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                className="p-1 hover:text-zinc-300 transition-colors cursor-pointer"
                title="Main Video Track"
              >
                <Video className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex-1 flex flex-col">
              {/* Row 1: Overlay Track Controls (Volume, Eye, Add/Layers) */}
              <div className="h-12 border-b border-[#232327] flex items-center justify-center gap-1 px-1 text-zinc-400">
                <button
                  type="button"
                  onClick={onToggleOverlayTrackMute}
                  className={`p-1 rounded transition-colors cursor-pointer ${
                    allOverlaysMuted ? 'text-red-400' : 'hover:text-zinc-100'
                  }`}
                  title={allOverlaysMuted ? 'Unmute Track Overlay' : 'Mute Track Overlay'}
                >
                  {allOverlaysMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={onToggleOverlayTrackHidden}
                  className={`p-1 rounded transition-colors cursor-pointer ${
                    allOverlaysHidden ? 'text-amber-400' : 'hover:text-zinc-100'
                  }`}
                  title={allOverlaysHidden ? 'Tampilkan Overlay' : 'Sembunyikan Overlay'}
                >
                  {allOverlaysHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => overlayFileInputRef.current?.click()}
                  className="p-1 rounded text-[#29b6f6] hover:bg-[#1a2c38] transition-colors cursor-pointer"
                  title="Tambah Video / Foto Overlay"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Row 2: Main Video Track Controls (Volume, Eye, Video) */}
              <div className="h-12 border-b border-[#232327] flex items-center justify-center gap-1 px-1 text-zinc-400">
                <Volume2 className="w-3.5 h-3.5 text-zinc-500" />
                <Eye className="w-3.5 h-3.5 text-zinc-500" />
                <Video className="w-3.5 h-3.5 text-zinc-300" />
              </div>

              {/* Row 3: Captions */}
              <div className="h-9 border-b border-[#232327] flex items-center justify-center">
                <button
                  type="button"
                  onClick={() => setCaptionsHidden(!captionsHidden)}
                  className="p-1 text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer"
                  title="Tampilkan / Sembunyikan Track Subtitle"
                >
                  {captionsHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>

              {/* Row 4: Audio / BGM */}
              <div className="h-11 flex items-center justify-center">
                {audioTracks[0] ? (
                  <button
                    type="button"
                    onClick={() => onToggleTrackMute(audioTracks[0].id)}
                    className={`p-1 rounded transition-colors cursor-pointer ${
                      audioTracks[0].isMuted
                        ? 'text-red-400'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                    title="Mute / Unmute BGM"
                  >
                    {audioTracks[0].isMuted ? (
                      <VolumeX className="w-3.5 h-3.5" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-zinc-500" />
                )}
              </div>
            </div>
          )}
        </div>

        {/* Scrollable Ruler + Tracks Area */}
        <div
          ref={timelineScrollRef}
          className="flex-1 overflow-x-auto overflow-y-hidden relative bg-[#141416]"
        >
          <div className="relative h-full flex flex-col" style={{ width: `${timelineWidth}px` }}>
            {/* Crisp Ruler */}
            <div
              onMouseDown={handleRulerMouseDown}
              className="h-6 border-b border-[#232327] relative cursor-pointer bg-[#151518] shrink-0"
            >
              {Array.from({ length: halfSecCount }).map((_, idx) => {
                const leftPx = idx * 0.5 * pixelsPerSecond;
                const isMajor = idx % 2 === 0;
                return (
                  <div
                    key={idx}
                    style={{ left: `${leftPx}px` }}
                    className="absolute top-0 bottom-0 flex flex-col justify-between pointer-events-none"
                  >
                    <span
                      className={`font-mono tabular-nums text-[10px] pl-1 ${
                        isMajor ? 'text-zinc-400' : 'text-zinc-500'
                      }`}
                    >
                      {formatRulerMarker(idx)}
                    </span>
                    <div
                      className={`w-px ${
                        isMajor ? 'h-1.5 bg-zinc-600' : 'h-1 bg-zinc-700'
                      }`}
                    />
                  </div>
                );
              })}
            </div>

            {/* Cyan Playhead */}
            <div
              style={{ left: `${currentTime * pixelsPerSecond}px` }}
              className="absolute top-0 bottom-0 w-px bg-[#19b5fe] z-30 pointer-events-none"
            >
              <div className="w-2.5 h-2.5 -ml-[4.5px] bg-[#19b5fe] rounded-xs" />
            </div>

            {/* Empty Dropzone or Populated Tracks */}
            {isEmpty ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOverEmpty(true);
                }}
                onDragLeave={() => setIsDragOverEmpty(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragOverEmpty(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file && onDropFile) onDropFile(file);
                }}
                className={`m-3 flex-1 rounded-md border border-dashed transition-colors ${
                  isDragOverEmpty
                    ? 'border-[#19b5fe] bg-[#1a2c38]/25'
                    : 'border-[#27272c] bg-transparent'
                }`}
              />
            ) : (
              <div className="flex-1 flex flex-col">
                {/* Track 1 (TOP): Overlay / PiP Video & Photo Track */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragOverOverlay(true);
                  }}
                  onDragLeave={() => setIsDragOverOverlay(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragOverOverlay(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) onDropOverlayFile?.(file);
                  }}
                  className={`h-12 border-b border-[#202024] relative flex items-center py-1 transition-colors ${
                    isDragOverOverlay ? 'bg-[#1a2c38]/35' : ''
                  }`}
                >
                  {overlays.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => overlayFileInputRef.current?.click()}
                      className="ml-2 px-3 py-1.5 rounded border border-dashed border-[#2b2b33] hover:border-[#19b5fe]/60 bg-[#18181b]/70 text-[10px] text-zinc-400 hover:text-zinc-200 flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Layers className="w-3 h-3 text-[#19b5fe]" />
                      <span>Tambah / seret video atau foto Overlay ke sini</span>
                    </button>
                  ) : (
                    overlays.map((ov) => {
                      const ovDuration = Math.max(0.5, ov.endTime - ov.startTime);
                      const leftPx = ov.startTime * pixelsPerSecond;
                      const widthPx = Math.max(36, ovDuration * pixelsPerSecond);
                      const isSelected = activeOverlayId === ov.id;

                      return (
                        <div
                          key={ov.id}
                          onClick={() => onSelectOverlay?.(ov.id)}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            onSelectOverlay?.(ov.id);
                            onTrimStart();
                            setOverlayInteraction({
                              overlayId: ov.id,
                              mode: 'move',
                              startX: e.clientX,
                              initStart: ov.startTime,
                              initEnd: ov.endTime,
                              initSourceStart: ov.sourceStart || 0,
                            });
                          }}
                          style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                          className={`absolute h-10 rounded-md overflow-hidden cursor-grab active:cursor-grabbing transition-shadow ${
                            isSelected
                              ? 'border-2 border-[#19b5fe] shadow-[0_0_0_1px_rgba(25,181,254,0.3)] z-10'
                              : 'border border-[#384452] hover:border-[#19b5fe]/70'
                          } ${ov.isHidden ? 'opacity-40' : ''}`}
                        >
                          <ClipFilmstripBackground
                            src={ov.src}
                            mediaType={ov.mediaType}
                            widthPx={widthPx}
                          />

                          {/* Left Trim Handle */}
                          <div
                            onMouseDown={(e) => {
                              e.stopPropagation();
                              onSelectOverlay?.(ov.id);
                              onTrimStart();
                              setOverlayInteraction({
                                overlayId: ov.id,
                                mode: 'trim-start',
                                startX: e.clientX,
                                initStart: ov.startTime,
                                initEnd: ov.endTime,
                                initSourceStart: ov.sourceStart || 0,
                              });
                            }}
                            className="absolute top-0 bottom-0 left-0 w-1.5 hover:w-2.5 bg-[#19b5fe]/60 hover:bg-[#19b5fe] cursor-ew-resize transition-all z-20"
                            title="Trim awal overlay"
                          />

                          <div className="relative z-10 flex items-center justify-between px-2 pt-0.5 text-[10px] font-medium text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] pointer-events-none">
                            <span className="truncate">{ov.name}</span>
                            <span className="font-mono tabular-nums text-[9px] text-[#7dd3fc] ml-1 shrink-0">
                              {ovDuration.toFixed(1)}s
                            </span>
                          </div>

                          {/* Right Trim Handle */}
                          <div
                            onMouseDown={(e) => {
                              e.stopPropagation();
                              onSelectOverlay?.(ov.id);
                              onTrimStart();
                              setOverlayInteraction({
                                overlayId: ov.id,
                                mode: 'trim-end',
                                startX: e.clientX,
                                initStart: ov.startTime,
                                initEnd: ov.endTime,
                                initSourceStart: ov.sourceStart || 0,
                              });
                            }}
                            className="absolute top-0 bottom-0 right-0 w-1.5 hover:w-2.5 bg-[#19b5fe]/60 hover:bg-[#19b5fe] cursor-ew-resize transition-all z-20"
                            title="Trim akhir overlay"
                          />
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Track 2: Main Video Clips (with Filmstrip Thumbnails) */}
                <div className="h-12 border-b border-[#202024] relative flex items-center px-1 py-1">
                  {clips.map((clip, index) => {
                    const clipDuration = Math.max(0.5, clip.endTime - clip.startTime);
                    const clipWidth = Math.max(36, clipDuration * pixelsPerSecond);
                    const isSelected = activeClipId === clip.id;

                    return (
                      <React.Fragment key={clip.id}>
                        <div
                          onClick={() => onSelectClip(clip.id)}
                          style={{ width: `${clipWidth}px` }}
                          className={`h-full relative rounded-md flex flex-col justify-between px-2 py-0.5 cursor-pointer transition-colors overflow-hidden bg-[#1e242b] ${
                            isSelected
                              ? 'border-2 border-[#19b5fe]'
                              : 'border border-[#36404a] hover:border-[#19b5fe]/60'
                          }`}
                        >
                          <ClipFilmstripBackground
                            src={clip.src}
                            mediaType="video"
                            widthPx={clipWidth}
                          />

                          {/* Left Trim Handle */}
                          <div
                            onMouseDown={(e) => {
                              e.stopPropagation();
                              onTrimStart();
                              setTrimmingState({
                                clipId: clip.id,
                                edge: 'start',
                                startX: e.clientX,
                                initialVal: clip.startTime,
                              });
                            }}
                            className="absolute top-0 bottom-0 left-0 w-1.5 hover:w-2.5 bg-[#19b5fe]/50 hover:bg-[#19b5fe] cursor-ew-resize transition-all z-20"
                            title="Trim awal klip"
                          />

                          <div className="relative z-10 flex items-center justify-between text-[10px] font-medium text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] pl-1 pr-1 pointer-events-none">
                            <span className="truncate">{clip.name}</span>
                            <span className="font-mono tabular-nums text-[9px] text-[#7dd3fc] ml-1.5 shrink-0">
                              {clipDuration.toFixed(1)}s
                            </span>
                          </div>

                          <div className="relative z-10 flex items-center gap-2 text-[9px] text-zinc-200 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] pl-1 pointer-events-none">
                            {clip.speed !== 1.0 && (
                              <span className="font-mono tabular-nums text-[#19b5fe]">
                                {clip.speed}x
                              </span>
                            )}
                            {clip.filter !== 'none' && <span>{clip.filter}</span>}
                          </div>

                          {/* Right Trim Handle */}
                          <div
                            onMouseDown={(e) => {
                              e.stopPropagation();
                              onTrimStart();
                              setTrimmingState({
                                clipId: clip.id,
                                edge: 'end',
                                startX: e.clientX,
                                initialVal: clip.endTime,
                              });
                            }}
                            className="absolute top-0 bottom-0 right-0 w-1.5 hover:w-2.5 bg-[#19b5fe]/50 hover:bg-[#19b5fe] cursor-ew-resize transition-all z-20"
                            title="Trim akhir klip"
                          />
                        </div>

                        {index < clips.length - 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              const nextTrans: TransitionType =
                                clip.transitionIn === 'flash'
                                  ? 'dissolve'
                                  : clip.transitionIn === 'dissolve'
                                  ? 'zoom'
                                  : 'flash';
                              onChangeTransition(clip.id, nextTrans);
                            }}
                            className="mx-0.5 z-10 w-4 h-5 rounded bg-[#222228] hover:bg-[#1e96ea] border border-[#34343d] text-[9px] text-zinc-200 flex items-center justify-center transition-colors cursor-pointer"
                            title={`Transition: ${clip.transitionIn || 'none'}`}
                          >
                            +
                          </button>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>

                {/* Track 3: Subtitles */}
                <div className="h-9 border-b border-[#202024] relative flex items-center py-1">
                  {!captionsHidden &&
                    captions.map((cap) => {
                      const capDur = Math.max(0.3, cap.end - cap.start);
                      const leftPx = cap.start * pixelsPerSecond;
                      const widthPx = Math.max(32, capDur * pixelsPerSecond);
                      const isSelected = activeCaptionId === cap.id;

                      return (
                        <div
                          key={cap.id}
                          onClick={() => {
                            onSelectCaption(cap.id);
                            onSeek(cap.start);
                          }}
                          style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                          className={`absolute h-7 rounded border flex items-center px-2 cursor-pointer transition-colors overflow-hidden ${
                            isSelected
                              ? 'bg-[#332914] border-amber-400 text-amber-100'
                              : 'bg-[#252015] hover:bg-[#2d2618] border-amber-500/40 text-amber-200/90'
                          }`}
                          title={cap.text}
                        >
                          <span className="text-[10px] font-medium truncate">
                            {cap.text}
                          </span>
                        </div>
                      );
                    })}
                </div>

                {/* Track 4: BGM / Audio */}
                <div className="h-11 relative flex items-center px-1 py-1.5">
                  {audioTracks.map((track) => (
                    <div
                      key={track.id}
                      style={{ width: `${timelineWidth - 16}px` }}
                      className="h-full relative rounded-md border border-emerald-500/50 bg-[#153328] flex items-center justify-between px-3 overflow-hidden"
                    >
                      <div className="absolute inset-0 flex items-center justify-around opacity-25 pointer-events-none">
                        {Array.from({ length: 56 }).map((_, idx) => (
                          <div
                            key={idx}
                            style={{ height: `${22 + (idx % 6) * 9}%` }}
                            className="w-0.5 bg-emerald-400 rounded-full"
                          />
                        ))}
                      </div>

                      <span className="relative z-10 text-[11px] font-medium text-emerald-200 truncate">
                        {track.name}
                      </span>

                      <div className="relative z-10 flex items-center gap-2">
                        <span className="font-mono tabular-nums text-[10px] text-emerald-300">
                          {track.volume}%
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={track.volume}
                          onChange={(e) =>
                            onChangeTrackVolume(track.id, parseInt(e.target.value, 10))
                          }
                          className="w-16 h-1 accent-emerald-400 cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() => onDeleteAudioTrack(track.id)}
                          className="p-1 rounded text-emerald-200/70 hover:text-red-300 hover:bg-red-500/15 transition-colors cursor-pointer"
                          title="Hapus Track Audio"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
