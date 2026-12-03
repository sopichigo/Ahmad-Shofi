import React, { useRef, useState } from 'react';
import {
  SlidersHorizontal,
  Trash2,
  Type,
  Film,
  Gauge,
  Wand2,
  Crop,
  Volume2,
  VolumeX,
  ZoomIn,
  Layers,
  Upload,
} from 'lucide-react';
import {
  AspectRatio,
  CaptionSegment,
  CaptionStyle,
  FilterPreset,
  ReframeMode,
  TransitionType,
  VideoClip,
  VideoOverlayClip,
} from '../../types/editor';

type ClipInspectorTab = 'video' | 'speed' | 'fx' | 'format';

interface InspectorPanelProps {
  activeClip: VideoClip | null;
  activeCaptionId: string | null;
  activeOverlayId?: string | null;
  captions: CaptionSegment[];
  overlays?: VideoOverlayClip[];
  activeCaptionStyle: CaptionStyle;
  setActiveCaptionStyle: (style: CaptionStyle) => void;
  captionFontFamily?: string;
  onChangeCaptionFontFamily?: (font: string) => void;
  localFonts?: string[];
  onImportFontFile?: (file: File) => void;
  captionColor: string;
  setCaptionColor: (color: string) => void;
  captionFontSize: number;
  captionPositionY: number;
  activeFilter: FilterPreset;
  setActiveFilter: (filter: FilterPreset) => void;
  activeTransition: TransitionType;
  setActiveTransition: (transition: TransitionType) => void;
  aspectRatio: AspectRatio;
  setAspectRatio: (ratio: AspectRatio) => void;
  reframeMode: ReframeMode;
  setReframeMode: (mode: ReframeMode) => void;
  onUpdateClip?: (clipId: string, patch: Partial<VideoClip>) => void;
  onChangeSpeed?: (clipId: string, speed: number) => void;
  onDeleteClip?: (clipId: string) => void;
  onDeleteCaption?: (captionId: string) => void;
  onUpdateOverlay?: (overlayId: string, patch: Partial<VideoOverlayClip>) => void;
  onDeleteOverlay?: (overlayId: string) => void;
  onUpdateCaptionText: (captionId: string, newText: string) => void;
  onUpdateCaptionFontSize: (size: number) => void;
  onUpdateCaptionPosition: (yPercent: number) => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  activeClip,
  activeCaptionId,
  activeOverlayId = null,
  captions,
  overlays = [],
  activeCaptionStyle,
  setActiveCaptionStyle,
  captionFontFamily = '',
  onChangeCaptionFontFamily,
  localFonts = [],
  onImportFontFile,
  captionColor,
  setCaptionColor,
  captionFontSize,
  captionPositionY,
  activeFilter,
  setActiveFilter,
  activeTransition,
  setActiveTransition,
  aspectRatio,
  setAspectRatio,
  reframeMode,
  setReframeMode,
  onUpdateClip,
  onChangeSpeed,
  onDeleteClip,
  onDeleteCaption,
  onUpdateOverlay,
  onDeleteOverlay,
  onUpdateCaptionText,
  onUpdateCaptionFontSize,
  onUpdateCaptionPosition,
}) => {
  const [clipTab, setClipTab] = useState<ClipInspectorTab>('video');
  const fontInputRef = useRef<HTMLInputElement | null>(null);

  const activeCaption = activeCaptionId
    ? captions.find((c) => c.id === activeCaptionId) || null
    : null;

  const activeOverlay = activeOverlayId
    ? overlays.find((o) => o.id === activeOverlayId) || null
    : null;

  // Empty State matching screenshot when no timeline element is selected
  if (!activeClip && !activeCaption && !activeOverlay) {
    return (
      <aside className="w-[300px] lg:w-[320px] shrink-0 bg-[#161618] border border-[#26262a] rounded-lg flex flex-col overflow-hidden select-none">
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#222226] border border-[#2d2d33] flex items-center justify-center text-zinc-400">
            <SlidersHorizontal className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h3 className="text-[15px] font-medium text-zinc-200">
              It&apos;s empty here
            </h3>
            <p className="text-xs text-zinc-500 max-w-[220px] leading-relaxed">
              Click an element on the timeline to edit its properties
            </p>
          </div>
        </div>
      </aside>
    );
  }

  // Overlay Properties View when an overlay clip is selected
  if (activeOverlay) {
    const ovDur = Math.max(0.2, activeOverlay.endTime - activeOverlay.startTime);
    return (
      <aside className="w-[300px] lg:w-[320px] shrink-0 bg-[#161618] border border-[#26262a] rounded-lg flex flex-col overflow-hidden select-none">
        <div className="h-10 px-3.5 border-b border-[#232327] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 text-xs font-medium text-zinc-100">
            <Layers className="w-3.5 h-3.5 text-[#19b5fe]" />
            <span>Overlay Properties</span>
          </div>
          <span className="font-mono tabular-nums text-[10px] text-zinc-400">
            {activeOverlay.startTime.toFixed(1)}s – {activeOverlay.endTime.toFixed(1)}s ({ovDur.toFixed(1)}s)
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
          <div className="p-2.5 rounded-lg bg-[#1d1d20] border border-[#2a2a30]">
            <div className="text-[10px] text-zinc-400 mb-0.5">
              {activeOverlay.mediaType === 'video' ? 'Video Overlay' : 'Foto Overlay'}
            </div>
            <div className="text-xs font-medium text-zinc-100 truncate" title={activeOverlay.name}>
              {activeOverlay.name}
            </div>
          </div>

          {/* Scale */}
          <div className="p-3 rounded-lg bg-[#1d1d20] border border-[#2a2a30] space-y-2">
            <div className="flex items-center justify-between text-xs text-zinc-200">
              <span>Ukuran Overlay</span>
              <span className="font-mono tabular-nums text-[#19b5fe]">{activeOverlay.scale}%</span>
            </div>
            <input
              type="range"
              min={15}
              max={100}
              value={activeOverlay.scale}
              onChange={(e) =>
                onUpdateOverlay?.(activeOverlay.id, { scale: parseInt(e.target.value, 10) })
              }
              className="w-full h-1 accent-[#1e96ea] cursor-pointer"
            />
            <div className="grid grid-cols-4 gap-1">
              {[25, 45, 70, 100].map((sc) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => onUpdateOverlay?.(activeOverlay.id, { scale: sc })}
                  className={`py-1 rounded text-[10px] font-medium border cursor-pointer ${
                    activeOverlay.scale === sc
                      ? 'bg-[#1a2c38] border-[#1e96ea] text-white'
                      : 'bg-[#232327] border-[#2e2e34] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {sc}%
                </button>
              ))}
            </div>
          </div>

          {/* Position Presets & Sliders */}
          <div className="p-3 rounded-lg bg-[#1d1d20] border border-[#2a2a30] space-y-2.5">
            <span className="text-[11px] font-medium text-zinc-300 block">Posisi di Layar</span>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { label: 'Kiri Atas', x: 24, y: 24 },
                { label: 'Tengah', x: 50, y: 50 },
                { label: 'Kanan Atas', x: 76, y: 24 },
                { label: 'Kiri Bawah', x: 24, y: 76 },
                { label: 'Atas Penuh', x: 50, y: 28 },
                { label: 'Kanan Bawah', x: 76, y: 76 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() =>
                    onUpdateOverlay?.(activeOverlay.id, {
                      x: preset.x,
                      y: preset.y,
                      ...(preset.label === 'Atas Penuh' ? { scale: 94 } : {}),
                    })
                  }
                  className="py-1.5 px-1 rounded bg-[#232328] hover:bg-[#2c2c33] border border-[#303038] text-[10px] text-zinc-200 cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="space-y-1 pt-1">
              <div className="flex items-center justify-between text-[11px] text-zinc-300">
                <span>Posisi X</span>
                <span className="font-mono tabular-nums text-[#19b5fe]">{activeOverlay.x}%</span>
              </div>
              <input
                type="range"
                min={5}
                max={95}
                value={activeOverlay.x}
                onChange={(e) =>
                  onUpdateOverlay?.(activeOverlay.id, { x: parseInt(e.target.value, 10) })
                }
                className="w-full h-1 accent-[#1e96ea] cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-zinc-300">
                <span>Posisi Y</span>
                <span className="font-mono tabular-nums text-[#19b5fe]">{activeOverlay.y}%</span>
              </div>
              <input
                type="range"
                min={5}
                max={95}
                value={activeOverlay.y}
                onChange={(e) =>
                  onUpdateOverlay?.(activeOverlay.id, { y: parseInt(e.target.value, 10) })
                }
                className="w-full h-1 accent-[#1e96ea] cursor-pointer"
              />
            </div>
          </div>

          {/* Opacity & Border Radius */}
          <div className="p-3 rounded-lg bg-[#1d1d20] border border-[#2a2a30] space-y-2.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-zinc-200">
                <span>Opasitas</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={activeOverlay.opacity}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === '') {
                        onUpdateOverlay?.(activeOverlay.id, { opacity: 0 });
                        return;
                      }
                      const parsed = parseInt(raw, 10);
                      if (!Number.isNaN(parsed)) {
                        const clamped = Math.max(0, Math.min(100, parsed));
                        onUpdateOverlay?.(activeOverlay.id, { opacity: clamped });
                      }
                    }}
                    className="w-12 bg-[#141417] border border-[#2f2f36] focus:border-[#1e96ea] rounded px-1.5 py-0.5 text-right font-mono tabular-nums text-[11px] text-[#19b5fe] outline-none"
                    aria-label="Nilai opasitas overlay"
                  />
                  <span className="font-mono text-[11px] text-[#19b5fe]">%</span>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={activeOverlay.opacity}
                onChange={(e) =>
                  onUpdateOverlay?.(activeOverlay.id, { opacity: parseInt(e.target.value, 10) })
                }
                className="w-full h-1 accent-[#1e96ea] cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-zinc-200">
                <span>Sudut Bulat</span>
                <span className="font-mono tabular-nums text-[#19b5fe]">{activeOverlay.borderRadius}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={32}
                value={activeOverlay.borderRadius}
                onChange={(e) =>
                  onUpdateOverlay?.(activeOverlay.id, { borderRadius: parseInt(e.target.value, 10) })
                }
                className="w-full h-1 accent-[#1e96ea] cursor-pointer"
              />
            </div>
          </div>

          {/* Video Overlay Volume */}
          {activeOverlay.mediaType === 'video' && (
            <div className="p-3 rounded-lg bg-[#1d1d20] border border-[#2a2a30] space-y-2">
              <div className="flex items-center justify-between text-xs text-zinc-200">
                <span className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateOverlay?.(activeOverlay.id, { isMuted: !activeOverlay.isMuted })
                    }
                    className="text-zinc-300 hover:text-white cursor-pointer"
                    title={activeOverlay.isMuted ? 'Unmute Overlay' : 'Mute Overlay'}
                  >
                    {activeOverlay.isMuted ? (
                      <VolumeX className="w-3.5 h-3.5 text-red-400" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-[#19b5fe]" />
                    )}
                  </button>
                  <span>Volume Overlay</span>
                </span>
                <span className="font-mono tabular-nums text-[#19b5fe]">
                  {activeOverlay.isMuted ? 'Mute' : `${activeOverlay.volume}%`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                disabled={activeOverlay.isMuted}
                value={activeOverlay.volume}
                onChange={(e) =>
                  onUpdateOverlay?.(activeOverlay.id, { volume: parseInt(e.target.value, 10) })
                }
                className="w-full h-1 accent-[#1e96ea] disabled:opacity-40 cursor-pointer"
              />
            </div>
          )}

          {onDeleteOverlay && (
            <button
              type="button"
              onClick={() => onDeleteOverlay(activeOverlay.id)}
              className="w-full py-2 px-3 rounded-lg bg-[#23191b] hover:bg-[#2e1e21] border border-red-500/30 text-red-300 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Hapus Overlay dari Timeline</span>
            </button>
          )}
        </div>
      </aside>
    );
  }

  // Caption Properties View when a subtitle segment is selected on the timeline
  if (activeCaption) {
    return (
      <aside className="w-[300px] lg:w-[320px] shrink-0 bg-[#161618] border border-[#26262a] rounded-lg flex flex-col overflow-hidden select-none">
        <div className="h-10 px-3.5 border-b border-[#232327] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 text-xs font-medium text-zinc-100">
            <Type className="w-3.5 h-3.5 text-[#19b5fe]" />
            <span>Subtitle Properties</span>
          </div>
          <span className="font-mono tabular-nums text-[10px] text-zinc-400">
            {activeCaption.start.toFixed(1)}s – {activeCaption.end.toFixed(1)}s
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
          {/* Edit Caption Text */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-zinc-400 block">
              Teks Subtitle
            </label>
            <textarea
              value={activeCaption.text}
              onChange={(e) => onUpdateCaptionText(activeCaption.id, e.target.value)}
              className="w-full bg-[#202024] border border-[#2f2f36] focus:border-[#1e96ea] rounded-lg p-2.5 text-xs text-zinc-100 outline-none resize-none h-20"
            />
          </div>

          {/* Caption Style */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-zinc-400 block">
              Gaya Teks
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                { id: 'hormozi-yellow', name: 'Hormozi Bold' },
                { id: 'karaoke-pop', name: 'Karaoke Pop' },
                { id: 'neon-cyber', name: 'Cyber Contrast' },
                { id: 'cinematic-minimal', name: 'Minimal Pill' },
                { id: 'red-marker', name: 'Red Marker' },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setActiveCaptionStyle(s.id as CaptionStyle)}
                  className={`px-2.5 py-2 rounded-lg border text-left text-xs font-medium transition-colors cursor-pointer ${
                    activeCaptionStyle === s.id
                      ? 'bg-[#1a2c38] border-[#1e96ea] text-white'
                      : 'bg-[#202024] border-[#2c2c32] text-zinc-300 hover:bg-[#27272c]'
                  }`}
                >
                  {s.name}
                </button>
              ))}
            </div>
          </div>

          {/* Local PC Font Family + Import Font */}
          {onChangeCaptionFontFamily && (
            <div className="space-y-1.5 bg-[#1c1c1f] p-3 rounded-lg border border-[#2a2a30]">
              <input
                ref={fontInputRef}
                type="file"
                accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onImportFontFile?.(f);
                  e.target.value = '';
                }}
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-zinc-300">
                  Font (PC Lokal)
                </span>
                {onImportFontFile && (
                  <button
                    type="button"
                    onClick={() => fontInputRef.current?.click()}
                    className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#1a2c38] hover:bg-[#223949] border border-[#1e96ea]/50 text-[10px] text-[#7dd3fc] cursor-pointer"
                  >
                    <Upload className="w-2.5 h-2.5" />
                    <span>Import Font</span>
                  </button>
                )}
              </div>
              <select
                value={activeCaption.fontFamily ?? captionFontFamily}
                onChange={(e) => onChangeCaptionFontFamily(e.target.value)}
                style={{
                  fontFamily:
                    activeCaption.fontFamily || captionFontFamily
                      ? `"${activeCaption.fontFamily || captionFontFamily}", sans-serif`
                      : undefined,
                }}
                className="w-full bg-[#141417] border border-[#2f2f36] focus:border-[#1e96ea] rounded-md px-2.5 py-1.5 text-xs text-zinc-100 outline-none cursor-pointer"
              >
                <option value="">Default Sistem</option>
                {(activeCaption.fontFamily || captionFontFamily) &&
                  !localFonts.includes(activeCaption.fontFamily || captionFontFamily) && (
                    <option value={activeCaption.fontFamily || captionFontFamily}>
                      {activeCaption.fontFamily || captionFontFamily}
                    </option>
                  )}
                {localFonts.map((fontName) => (
                  <option
                    key={fontName}
                    value={fontName}
                    style={{ fontFamily: `"${fontName}", sans-serif` }}
                  >
                    {fontName}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Highlight Color */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-zinc-400 block">
              Warna Highlight
            </span>
            <div className="flex items-center gap-2">
              {['#FFDE00', '#38EF7D', '#00F0FF', '#FF0055', '#FFFFFF'].map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setCaptionColor(color)}
                  style={{ backgroundColor: color }}
                  className={`w-6 h-6 rounded-full border-2 transition-transform cursor-pointer ${
                    captionColor === color ? 'border-white scale-110' : 'border-transparent'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Font Size & Vertical Position */}
          <div className="space-y-3 bg-[#1c1c1f] p-3 rounded-lg border border-[#2a2a30]">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-zinc-300">
                <span>Ukuran Font</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onUpdateCaptionFontSize(Math.max(8, captionFontSize - 2))}
                    className="w-5 h-5 rounded bg-[#242429] hover:bg-[#2f2f36] text-zinc-200 text-xs flex items-center justify-center border border-[#34343c] cursor-pointer"
                  >
                    -
                  </button>
                  <span className="font-mono tabular-nums text-[#29b6f6] min-w-[34px] text-center">
                    {captionFontSize}px
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpdateCaptionFontSize(Math.min(42, captionFontSize + 2))}
                    className="w-5 h-5 rounded bg-[#242429] hover:bg-[#2f2f36] text-zinc-200 text-xs flex items-center justify-center border border-[#34343c] cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>
              <input
                type="range"
                min={8}
                max={42}
                value={captionFontSize}
                onChange={(e) => onUpdateCaptionFontSize(parseInt(e.target.value, 10))}
                className="w-full h-1 accent-[#1e96ea] cursor-pointer"
              />
              <div className="grid grid-cols-4 gap-1">
                {[10, 14, 18, 26].map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => onUpdateCaptionFontSize(sz)}
                    className={`py-1 rounded text-[10px] font-medium border cursor-pointer ${
                      captionFontSize === sz
                        ? 'bg-[#1a2c38] border-[#1e96ea] text-white'
                        : 'bg-[#232327] border-[#2e2e34] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {sz}px
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-zinc-300">
                <span>Posisi Vertikal</span>
                <span className="font-mono tabular-nums text-[#29b6f6]">{captionPositionY}%</span>
              </div>
              <input
                type="range"
                min={15}
                max={88}
                value={captionPositionY}
                onChange={(e) => onUpdateCaptionPosition(parseInt(e.target.value, 10))}
                className="w-full h-1 accent-[#1e96ea] cursor-pointer"
              />
            </div>
          </div>

          {onDeleteCaption && (
            <button
              type="button"
              onClick={() => onDeleteCaption(activeCaption.id)}
              className="w-full py-2 px-3 rounded-lg bg-[#23191b] hover:bg-[#2e1e21] border border-red-500/30 text-red-300 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Hapus Segmen Subtitle</span>
            </button>
          )}
        </div>
      </aside>
    );
  }

  // Video Clip Properties View
  const clip = activeClip!;
  const clipDuration = Math.max(0, clip.endTime - clip.startTime);

  return (
    <aside className="w-[300px] lg:w-[320px] shrink-0 bg-[#161618] border border-[#26262a] rounded-lg flex flex-col overflow-hidden select-none">
      {/* Compact CapCut Property Tabs */}
      <div className="h-10 px-2 border-b border-[#232327] flex items-center gap-1 shrink-0">
        {[
          { id: 'video', label: 'Video', icon: <Film className="w-3.5 h-3.5" /> },
          { id: 'speed', label: 'Speed', icon: <Gauge className="w-3.5 h-3.5" /> },
          { id: 'fx', label: 'Color/FX', icon: <Wand2 className="w-3.5 h-3.5" /> },
          { id: 'format', label: 'Format', icon: <Crop className="w-3.5 h-3.5" /> },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setClipTab(tab.id as ClipInspectorTab)}
            className={`flex-1 flex items-center justify-center gap-1 py-1.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
              clipTab === tab.id
                ? 'bg-[#25252a] text-[#19b5fe]'
                : 'text-zinc-400 hover:text-zinc-200 hover:bg-[#1e1e22]'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {/* VIDEO TAB */}
        {clipTab === 'video' && (
          <div className="space-y-4">
            <div className="p-3 rounded-lg bg-[#1d1d20] border border-[#2a2a30] space-y-2">
              <div className="text-[11px] text-zinc-400">Selected Clip</div>
              <div className="text-xs font-medium text-zinc-100 truncate" title={clip.name}>
                {clip.name}
              </div>
              <div className="grid grid-cols-3 gap-1.5 pt-1 text-[10px] font-mono tabular-nums text-zinc-400">
                <div className="bg-[#151517] px-2 py-1 rounded border border-[#26262a]">
                  In: {clip.startTime.toFixed(1)}s
                </div>
                <div className="bg-[#151517] px-2 py-1 rounded border border-[#26262a]">
                  Out: {clip.endTime.toFixed(1)}s
                </div>
                <div className="bg-[#151517] px-2 py-1 rounded border border-[#26262a] text-[#19b5fe]">
                  {clipDuration.toFixed(1)}s
                </div>
              </div>
            </div>

            {/* Volume */}
            <div className="p-3 rounded-lg bg-[#1d1d20] border border-[#2a2a30] space-y-2">
              <div className="flex items-center justify-between text-xs text-zinc-200">
                <span className="flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-zinc-400" />
                  <span>Clip Volume</span>
                </span>
                <span className="font-mono tabular-nums text-[#19b5fe]">{clip.volume}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={clip.volume}
                onChange={(e) =>
                  onUpdateClip?.(clip.id, { volume: parseInt(e.target.value, 10) })
                }
                className="w-full h-1 accent-[#1e96ea] cursor-pointer"
              />
            </div>

            {/* Zoom Punch Toggle */}
            <div className="p-3 rounded-lg bg-[#1d1d20] border border-[#2a2a30] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ZoomIn className="w-3.5 h-3.5 text-zinc-400" />
                <div>
                  <div className="text-xs font-medium text-zinc-100">Zoom Punch</div>
                  <div className="text-[10px] text-zinc-400">Scale 1.08x pada klip aktif</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onUpdateClip?.(clip.id, { zoomPunch: !clip.zoomPunch })}
                className={`w-10 h-5 rounded-full transition-colors relative cursor-pointer ${
                  clip.zoomPunch ? 'bg-[#1e96ea]' : 'bg-zinc-700'
                }`}
              >
                <div
                  className={`w-4 h-4 rounded-full bg-white transition-transform ${
                    clip.zoomPunch ? 'translate-x-5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            {onDeleteClip && (
              <button
                type="button"
                onClick={() => onDeleteClip(clip.id)}
                className="w-full py-2 px-3 rounded-lg bg-[#23191b] hover:bg-[#2e1e21] border border-red-500/30 text-red-300 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus Klip dari Timeline</span>
              </button>
            )}
          </div>
        )}

        {/* SPEED TAB */}
        {clipTab === 'speed' && (
          <div className="space-y-4">
            <div className="p-3 rounded-lg bg-[#1d1d20] border border-[#2a2a30] space-y-2.5">
              <div className="flex items-center justify-between text-xs text-zinc-200">
                <span>Playback Speed</span>
                <span className="font-mono tabular-nums text-[#19b5fe]">
                  {(clip.speed || 1.0).toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.0}
                step={0.05}
                value={clip.speed || 1.0}
                onChange={(e) => onChangeSpeed?.(clip.id, parseFloat(e.target.value))}
                className="w-full h-1 accent-[#1e96ea] cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {[0.5, 0.75, 1.0, 1.25, 1.5, 2.0].map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => onChangeSpeed?.(clip.id, spd)}
                  className={`py-2 rounded-lg border font-mono tabular-nums text-xs transition-colors cursor-pointer ${
                    Math.abs((clip.speed || 1.0) - spd) < 0.02
                      ? 'bg-[#1a2c38] border-[#1e96ea] text-white'
                      : 'bg-[#202024] border-[#2c2c32] text-zinc-300 hover:bg-[#27272c]'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>
          </div>
        )}

        {/* COLOR / FX TAB */}
        {clipTab === 'fx' && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-zinc-400 block">
                Transition In
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { id: 'none', name: 'Cut (None)' },
                  { id: 'flash', name: 'White Flash' },
                  { id: 'zoom', name: 'Zoom Punch' },
                  { id: 'dissolve', name: 'Dissolve' },
                  { id: 'glitch', name: 'Glitch' },
                ].map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => setActiveTransition(tr.id as TransitionType)}
                    className={`px-2.5 py-2 rounded-lg border text-left text-xs font-medium transition-colors cursor-pointer ${
                      (clip.transitionIn || activeTransition) === tr.id
                        ? 'bg-[#1a2c38] border-[#1e96ea] text-white'
                        : 'bg-[#202024] border-[#2c2c32] text-zinc-300 hover:bg-[#27272c]'
                    }`}
                  >
                    {tr.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-zinc-400 block">
                Color Filter
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { id: 'none', name: 'Original' },
                  { id: 'cinematic', name: 'Cinematic' },
                  { id: 'teal-orange', name: 'Teal & Orange' },
                  { id: 'vibrant', name: 'Vibrant Pop' },
                  { id: 'noir', name: 'Noir B&W' },
                  { id: 'warm-sunset', name: 'Warm Sunset' },
                ].map((f) => {
                  const selectedFilter =
                    clip.filter && clip.filter !== 'none' ? clip.filter : activeFilter;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setActiveFilter(f.id as FilterPreset);
                        onUpdateClip?.(clip.id, { filter: f.id as FilterPreset });
                      }}
                      className={`px-2.5 py-2 rounded-lg border text-left text-xs font-medium transition-colors cursor-pointer ${
                        selectedFilter === f.id
                          ? 'bg-[#1a2c38] border-[#1e96ea] text-white'
                          : 'bg-[#202024] border-[#2c2c32] text-zinc-300 hover:bg-[#27272c]'
                      }`}
                    >
                      {f.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* FORMAT TAB */}
        {clipTab === 'format' && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-zinc-400 block">
                Aspect Ratio
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(['9:16', '16:9', '1:1', '4:5'] as AspectRatio[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setAspectRatio(r)}
                    className={`py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      aspectRatio === r
                        ? 'bg-[#1a2c38] border-[#1e96ea] text-white'
                        : 'bg-[#202024] border-[#2c2c32] text-zinc-300 hover:bg-[#27272c]'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-zinc-400 block">
                Reframe Mode
              </span>
              {[
                { id: 'center-speaker', name: 'Center Crop' },
                { id: 'fit-blur', name: 'Fit + Blur Background' },
                { id: 'fill-crop', name: 'Fill Frame' },
                { id: 'split-podcast', name: 'Split View' },
              ].map((rf) => (
                <button
                  key={rf.id}
                  type="button"
                  onClick={() => setReframeMode(rf.id as ReframeMode)}
                  className={`w-full px-3 py-2 rounded-lg border text-left text-xs font-medium transition-colors cursor-pointer ${
                    reframeMode === rf.id
                      ? 'bg-[#1a2c38] border-[#1e96ea] text-white'
                      : 'bg-[#202024] border-[#2c2c32] text-zinc-300 hover:bg-[#27272c]'
                  }`}
                >
                  {rf.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
