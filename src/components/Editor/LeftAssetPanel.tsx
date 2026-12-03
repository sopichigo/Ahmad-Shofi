import React, { useRef, useState } from 'react';
import {
  Folder,
  Type,
  Music,
  Wand2,
  ChevronsRight,
  Captions,
  SlidersHorizontal,
  Bot,
  List,
  ArrowUpDown,
  Upload,
  Loader2,
  Sparkles,
  Send,
  Film,
  Plus,
  Trash2,
  Play,
  Pause,
  Layers,
  Image as ImageIcon,
  Search,
} from 'lucide-react';
import {
  AspectRatio,
  AudioTrack,
  CaptionSegment,
  CaptionStyle,
  FilterPreset,
  ReframeMode,
  TransitionType,
  VideoClip,
} from '../../types/editor';
import { audioEngine } from '../../utils/audioEngine';
import { extractFilesFromDataTransfer } from '../../utils/localFonts';

export type LeftRailTab =
  | 'assets'
  | 'text'
  | 'audio'
  | 'effects'
  | 'transitions'
  | 'format'
  | 'copilot';

interface LeftAssetPanelProps {
  activeRail: LeftRailTab;
  setActiveRail: (tab: LeftRailTab) => void;
  activeClip: VideoClip | null;
  currentTime: number;
  importedVideos: Array<{ name: string; duration: number; src: string }>;
  importedImages?: Array<{ id: string; name: string; src: string }>;
  importedAudios: Array<{ id: string; name: string; duration: number; src: string }>;
  audioTracks: AudioTrack[];
  onUploadFile: (file: File) => void;
  onUploadFiles?: (files: FileList | File[]) => void;
  onUploadAudioFile: (file: File) => void;
  onUploadOverlayFile?: (file: File) => void;
  onAddOverlayFromAsset?: (asset: { name: string; src: string; mediaType: 'video' | 'image'; duration: number }) => void;
  onSelectImportedVideo: (src: string, name: string, duration: number) => void;
  onSelectImportedAudio: (audio: { id: string; name: string; duration: number; src: string }) => void;
  onSelectBgmPreset?: (genre: any) => void;
  captions: CaptionSegment[];
  activeCaptionId: string | null;
  onAddManualCaption: (text: string, startSec?: number, durationSec?: number) => void;
  onSelectCaption: (captionId: string) => void;
  onUpdateCaptionText: (captionId: string, newText: string) => void;
  onDeleteCaption: (captionId: string) => void;
  activeCaptionStyle: CaptionStyle;
  setActiveCaptionStyle: (style: CaptionStyle) => void;
  captionFontFamily: string;
  onChangeCaptionFontFamily: (font: string) => void;
  localFonts: string[];
  onImportFontFile: (file: File) => void;
  onImportFontFiles?: (files: FileList | File[]) => void;
  captionColor: string;
  setCaptionColor: (color: string) => void;
  captionFontSize: number;
  onUpdateCaptionFontSize: (size: number) => void;
  captionPositionY: number;
  onUpdateCaptionPosition: (yPercent: number) => void;
  activeFilter: FilterPreset;
  setActiveFilter: (filter: FilterPreset) => void;
  activeTransition: TransitionType;
  setActiveTransition: (transition: TransitionType) => void;
  aspectRatio: AspectRatio;
  setAspectRatio: (ratio: AspectRatio) => void;
  reframeMode: ReframeMode;
  setReframeMode: (mode: ReframeMode) => void;
  audioDuckingEnabled: boolean;
  setAudioDuckingEnabled: (enabled: boolean) => void;
  activeBgmGenre: string;
  setActiveBgmGenre: (genre: any) => void;
  onGenerateAutoCaptions: (language: 'auto' | 'id' | 'en') => Promise<{ ok: boolean; message: string }>;
  isAutoCaptioning: boolean;
  onApplyAiRevision: (prompt: string) => Promise<string | void>;
  onAutoEditCurrentVideo: () => Promise<void>;
  isAiAnalyzingUpload: boolean;
}

export const LeftAssetPanel: React.FC<LeftAssetPanelProps> = ({
  activeRail,
  setActiveRail,
  activeClip,
  currentTime,
  importedVideos,
  importedImages = [],
  importedAudios,
  audioTracks,
  onUploadFile,
  onUploadFiles,
  onUploadAudioFile,
  onUploadOverlayFile,
  onAddOverlayFromAsset,
  onSelectImportedVideo,
  onSelectImportedAudio,
  onSelectBgmPreset,
  captions,
  activeCaptionId,
  onAddManualCaption,
  onSelectCaption,
  onUpdateCaptionText,
  onDeleteCaption,
  activeCaptionStyle,
  setActiveCaptionStyle,
  captionFontFamily,
  onChangeCaptionFontFamily,
  localFonts,
  onImportFontFile,
  onImportFontFiles,
  captionColor,
  setCaptionColor,
  captionFontSize,
  onUpdateCaptionFontSize,
  captionPositionY,
  onUpdateCaptionPosition,
  activeFilter,
  setActiveFilter,
  activeTransition,
  setActiveTransition,
  aspectRatio,
  setAspectRatio,
  reframeMode,
  setReframeMode,
  audioDuckingEnabled,
  setAudioDuckingEnabled,
  activeBgmGenre,
  setActiveBgmGenre,
  onGenerateAutoCaptions,
  isAutoCaptioning,
  onApplyAiRevision,
  onAutoEditCurrentVideo,
  isAiAnalyzingUpload,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const overlayInputRef = useRef<HTMLInputElement | null>(null);
  const fontInputRef = useRef<HTMLInputElement | null>(null);
  const fontFolderInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isAudioDragOver, setIsAudioDragOver] = useState(false);
  const [isFontDragOver, setIsFontDragOver] = useState(false);
  const [previewAudioSrc, setPreviewAudioSrc] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [sortAsc, setSortAsc] = useState(true);
  const [captionLanguage, setCaptionLanguage] = useState<'auto' | 'id' | 'en'>('auto');
  const [autoCaptionResult, setAutoCaptionResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [manualSubtitleText, setManualSubtitleText] = useState('');
  const [manualStartInput, setManualStartInput] = useState('');
  const [manualDurationSec, setManualDurationSec] = useState(2.5);
  const [aiPrompt, setAiPrompt] = useState('');
  const [isAiProcessing, setIsAiProcessing] = useState(false);
  const [aiNotes, setAiNotes] = useState<string | null>(null);
  const [fontSearch, setFontSearch] = useState('');

  const railItems: Array<{ id: LeftRailTab; label: string; icon: React.ReactNode }> = [
    { id: 'assets', label: 'Assets', icon: <Folder className="w-[17px] h-[17px]" /> },
    { id: 'text', label: 'Text', icon: <Type className="w-[17px] h-[17px]" /> },
    { id: 'audio', label: 'Audio', icon: <Music className="w-[17px] h-[17px]" /> },
    { id: 'effects', label: 'Effects', icon: <Wand2 className="w-[17px] h-[17px]" /> },
    { id: 'transitions', label: 'Transitions', icon: <ChevronsRight className="w-[17px] h-[17px]" /> },
    { id: 'format', label: 'Format', icon: <SlidersHorizontal className="w-[17px] h-[17px]" /> },
    { id: 'copilot', label: 'AI Copilot', icon: <Bot className="w-[17px] h-[17px]" /> },
  ];

  const isAudioFile = (file: File) =>
    file.type.startsWith('audio/') ||
    /\.(mp3|wav|m4a|aac|ogg|flac|opus)$/i.test(file.name);

  const isImageFile = (file: File) =>
    file.type.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name);

  const handleFilePick = (file?: File) => {
    if (!file) return;
    if (isAudioFile(file)) {
      onUploadAudioFile(file);
    } else if (isImageFile(file)) {
      onUploadOverlayFile?.(file);
    } else {
      onUploadFile(file);
    }
  };

  const handleFilesPick = (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;
    if (onUploadFiles) {
      onUploadFiles(list);
    } else {
      handleFilePick(list[0]);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const droppedFiles = await extractFilesFromDataTransfer(e.dataTransfer);
    if (droppedFiles.length > 0) {
      handleFilesPick(droppedFiles);
    }
  };

  const handleAudioDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsAudioDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onUploadAudioFile(file);
    }
  };

  const handleRunAutoCaption = async () => {
    if (isAutoCaptioning || !activeClip) return;
    setAutoCaptionResult(null);
    const res = await onGenerateAutoCaptions(captionLanguage);
    setAutoCaptionResult(res);
  };

  const handleSendAiPrompt = async (promptText: string) => {
    if (!promptText.trim() || isAiProcessing) return;
    setIsAiProcessing(true);
    try {
      const notes = await onApplyAiRevision(promptText);
      if (typeof notes === 'string') setAiNotes(notes);
    } finally {
      setIsAiProcessing(false);
    }
  };

  const handleSubmitManualSubtitle = (quickText?: string) => {
    const textToAdd = (quickText ?? manualSubtitleText).trim();
    if (!textToAdd) return;
    const parsedStart =
      manualStartInput.trim() !== '' && !Number.isNaN(Number(manualStartInput))
        ? Math.max(0, Number(manualStartInput))
        : currentTime;
    onAddManualCaption(textToAdd, parsedStart, manualDurationSec);
    if (!quickText) {
      setManualSubtitleText('');
      setManualStartInput('');
    }
  };

  const sortedVideos = [...importedVideos].sort((a, b) =>
    sortAsc ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name)
  );

  return (
    <aside className="w-[330px] lg:w-[360px] shrink-0 bg-[#161618] border border-[#26262a] rounded-lg flex overflow-hidden select-none">
      {/* Far-Left Vertical Icon Rail */}
      <nav className="w-12 shrink-0 border-r border-[#232327] py-2 flex flex-col items-center gap-1.5 bg-[#151517]">
        {railItems.map((item) => {
          const isActive = activeRail === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveRail(item.id)}
              title={item.label}
              className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#1a2c38] text-[#29b6f6]'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-[#222226]'
              }`}
            >
              {item.icon}
            </button>
          );
        })}
      </nav>

      {/* Inner Browser / Tool Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="video/*,image/*,audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac"
          className="hidden"
          onChange={(e) => {
            const files = e.target.files;
            if (files && files.length > 0) handleFilesPick(files);
            e.target.value = '';
          }}
        />
        <input
          ref={overlayInputRef}
          type="file"
          accept="video/*,image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onUploadOverlayFile?.(f);
            e.target.value = '';
          }}
        />
        <input
          ref={audioInputRef}
          type="file"
          accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onUploadAudioFile(f);
            e.target.value = '';
          }}
        />
        <input
          ref={fontInputRef}
          type="file"
          multiple
          accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
          className="hidden"
          onChange={(e) => {
            const files = e.target.files;
            if (files && files.length > 0) {
              if (onImportFontFiles) onImportFontFiles(files);
              else onImportFontFile(files[0]);
            }
            e.target.value = '';
          }}
        />
        <input
          ref={(el) => {
            fontFolderInputRef.current = el;
            if (el) {
              el.webkitdirectory = true;
              el.setAttribute('webkitdirectory', '');
              el.setAttribute('directory', '');
            }
          }}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = e.target.files;
            if (files && files.length > 0) {
              if (onImportFontFiles) onImportFontFiles(files);
              else onImportFontFile(files[0]);
            }
            e.target.value = '';
          }}
        />

        {/* ASSETS TAB (Default CapCut Media Bin + Dropzone) */}
        {activeRail === 'assets' && (
          <div className="flex-1 flex flex-col p-3 gap-3 overflow-y-auto">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-medium text-zinc-100">Assets</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setViewMode(viewMode === 'grid' ? 'list' : 'grid')}
                  className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-[#242428] transition-colors cursor-pointer"
                  title="Ubah Tampilan"
                >
                  <List className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSortAsc(!sortAsc)}
                  className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-[#242428] transition-colors cursor-pointer"
                  title="Urutkan"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => overlayInputRef.current?.click()}
                  className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#1a2c38] hover:bg-[#223949] border border-[#1e96ea]/50 text-[11px] font-medium text-[#7dd3fc] transition-colors cursor-pointer"
                  title="Import video atau foto langsung sebagai Overlay"
                >
                  <Layers className="w-3 h-3" />
                  <span>+ Overlay</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#222226] hover:bg-[#2b2b30] border border-[#34343a] text-xs font-medium text-zinc-100 transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import</span>
                </button>
              </div>
            </div>

            {(sortedVideos.length > 0 || importedImages.length > 0 || importedAudios.length > 0) && (
              <div className={viewMode === 'grid' ? 'grid grid-cols-2 gap-2' : 'space-y-1.5'}>
                {sortedVideos.map((vid, idx) => (
                  <div
                    key={`${vid.src}-${idx}`}
                    className={`group rounded-lg bg-[#202024] hover:bg-[#27272c] border border-[#2d2d33] p-2 transition-colors ${
                      viewMode === 'list' ? 'w-full flex items-center justify-between gap-2' : 'space-y-1.5'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectImportedVideo(vid.src, vid.name, vid.duration)}
                      className="w-full text-left flex items-center justify-between gap-1.5 cursor-pointer min-w-0"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-7 h-7 rounded bg-[#141416] flex items-center justify-center text-[#29b6f6] shrink-0">
                          <Film className="w-3.5 h-3.5" />
                        </div>
                        <span className="text-[11px] font-medium text-zinc-200 truncate">{vid.name}</span>
                      </div>
                      <span className="text-[10px] font-mono tabular-nums text-zinc-400 shrink-0">
                        {vid.duration.toFixed(1)}s
                      </span>
                    </button>

                    {onAddOverlayFromAsset && (
                      <button
                        type="button"
                        onClick={() =>
                          onAddOverlayFromAsset({
                            name: vid.name,
                            src: vid.src,
                            mediaType: 'video',
                            duration: vid.duration,
                          })
                        }
                        className="mt-1 w-full py-1 px-2 rounded bg-[#17232c] hover:bg-[#1e3140] border border-[#1e96ea]/35 text-[10px] font-medium text-[#7dd3fc] flex items-center justify-center gap-1 transition-colors cursor-pointer shrink-0"
                        title="Tambahkan video ini ke track Overlay"
                      >
                        <Layers className="w-3 h-3" />
                        <span>+ Overlay</span>
                      </button>
                    )}
                  </div>
                ))}

                {importedImages.map((img) => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() =>
                      onAddOverlayFromAsset?.({
                        name: img.name,
                        src: img.src,
                        mediaType: 'image',
                        duration: 5,
                      })
                    }
                    className={`group rounded-lg bg-[#202024] hover:bg-[#27272c] border border-[#2d2d33] p-2 text-left transition-colors cursor-pointer ${
                      viewMode === 'list' ? 'w-full flex items-center justify-between gap-2' : 'space-y-1.5'
                    }`}
                    title="Klik untuk jadikan Foto Overlay"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7 h-7 rounded bg-[#141416] flex items-center justify-center text-sky-400 shrink-0 overflow-hidden">
                        <ImageIcon className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-[11px] font-medium text-zinc-200 truncate">{img.name}</span>
                    </div>
                    <span className="text-[10px] text-[#7dd3fc] shrink-0">+ Overlay</span>
                  </button>
                ))}

                {importedAudios.map((aud) => (
                  <button
                    key={aud.id}
                    type="button"
                    onClick={() => onSelectImportedAudio(aud)}
                    className={`group rounded-lg bg-[#202024] hover:bg-[#27272c] border border-[#2d2d33] p-2 text-left transition-colors cursor-pointer ${
                      viewMode === 'list' ? 'w-full flex items-center justify-between gap-2' : 'space-y-1.5'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7 h-7 rounded bg-[#141416] flex items-center justify-center text-emerald-400 shrink-0">
                        <Music className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-[11px] font-medium text-zinc-200 truncate">{aud.name}</span>
                    </div>
                    <span className="text-[10px] font-mono tabular-nums text-zinc-400 shrink-0">
                      {aud.duration.toFixed(1)}s
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* Drag and Drop Box matching screenshot */}
            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={handleDrop}
              className={`rounded-xl bg-[#212124] hover:bg-[#26262a] border transition-colors px-4 py-10 flex flex-col items-center justify-center text-center gap-2.5 cursor-pointer ${
                isDragOver ? 'border-[#1e96ea] bg-[#1c2833]' : 'border-transparent'
              }`}
            >
              <Upload className="w-6 h-6 text-zinc-300 stroke-[1.75]" />
              <p className="text-xs text-zinc-400 leading-relaxed max-w-[200px]">
                Drag and drop videos, photos, and audio files here
              </p>
            </div>
          </div>
        )}

        {/* TEXT & SUBTITLE TAB (Manual Text + Auto Caption + Styling) */}
        {activeRail === 'text' && (
          <div className="flex-1 p-3.5 space-y-4 overflow-y-auto">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-medium text-zinc-100">Text & Subtitle</span>
              <button
                type="button"
                onClick={() => handleSubmitManualSubtitle('Teks baru')}
                className="flex items-center gap-1 px-2 py-1 rounded-md bg-[#232329] hover:bg-[#2d2d34] border border-[#34343c] text-[11px] font-medium text-zinc-100 transition-colors cursor-pointer"
              >
                <Plus className="w-3 h-3 text-[#19b5fe]" />
                <span>Default Text</span>
              </button>
            </div>

            {/* Manual Text / Subtitle Input */}
            <div className="p-3 rounded-lg bg-[#1d1d21] border border-[#2c2c32] space-y-2.5">
              <span className="text-[11px] font-medium text-zinc-300 block">
                Tambah Teks / Subtitle Manual
              </span>
              <textarea
                value={manualSubtitleText}
                onChange={(e) => setManualSubtitleText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmitManualSubtitle();
                  }
                }}
                placeholder="Ketik teks atau subtitle yang ingin ditambahkan..."
                className="w-full bg-[#151518] border border-[#2e2e36] focus:border-[#1e96ea] rounded-lg p-2 text-xs text-zinc-100 placeholder-zinc-500 outline-none resize-none h-16"
              />

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-zinc-400 block mb-1">
                    Mulai (detik)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={0.1}
                    value={manualStartInput}
                    onChange={(e) => setManualStartInput(e.target.value)}
                    placeholder={currentTime.toFixed(1)}
                    className="w-full bg-[#151518] border border-[#2e2e36] focus:border-[#1e96ea] rounded-md px-2 py-1 text-xs font-mono tabular-nums text-zinc-100 placeholder-zinc-500 outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-zinc-400 block mb-1">
                    Durasi (detik)
                  </label>
                  <input
                    type="number"
                    min={0.5}
                    max={30}
                    step={0.5}
                    value={manualDurationSec}
                    onChange={(e) => setManualDurationSec(Math.max(0.5, Number(e.target.value) || 2.5))}
                    className="w-full bg-[#151518] border border-[#2e2e36] focus:border-[#1e96ea] rounded-md px-2 py-1 text-xs font-mono tabular-nums text-zinc-100 outline-none"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleSubmitManualSubtitle()}
                disabled={!manualSubtitleText.trim()}
                className="w-full py-1.5 px-3 rounded-lg bg-[#1e96ea] hover:bg-[#1886d4] disabled:opacity-40 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Teks ke Timeline</span>
              </button>
            </div>

            {/* Auto Caption AI Section inside Text Tab */}
            <div className="p-3 rounded-lg bg-[#1d1d21] border border-[#2c2c32] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-100 flex items-center gap-1.5">
                  <Captions className="w-3.5 h-3.5 text-[#19b5fe]" />
                  <span>Auto Caption AI</span>
                </span>
                <select
                  value={captionLanguage}
                  onChange={(e) => setCaptionLanguage(e.target.value as 'auto' | 'id' | 'en')}
                  disabled={isAutoCaptioning}
                  className="bg-[#242429] border border-[#34343c] text-[10px] text-zinc-200 rounded-md px-1.5 py-0.5 outline-none cursor-pointer"
                >
                  <option value="auto">Otomatis</option>
                  <option value="id">Indonesia</option>
                  <option value="en">English</option>
                </select>
              </div>

              <button
                type="button"
                onClick={handleRunAutoCaption}
                disabled={isAutoCaptioning || !activeClip}
                className="w-full py-1.5 px-3 rounded-lg bg-[#25252b] hover:bg-[#2f2f37] disabled:opacity-40 border border-[#363640] text-zinc-100 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                {isAutoCaptioning ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#19b5fe]" />
                ) : (
                  <Captions className="w-3.5 h-3.5 text-[#19b5fe]" />
                )}
                <span>{isAutoCaptioning ? 'Membaca Audio...' : 'Generate Auto Caption dari Video'}</span>
              </button>

              {autoCaptionResult && (
                <p
                  className={`text-[11px] leading-relaxed break-words ${
                    autoCaptionResult.ok ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {autoCaptionResult.message}
                </p>
              )}
            </div>

            {/* Style Presets */}
            <div className="space-y-2">
              <span className="text-[11px] text-zinc-400 block">Gaya Teks Subtitle</span>
              <div className="grid grid-cols-2 gap-2">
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
                    className={`p-2 rounded-lg border text-left text-xs font-medium transition-colors cursor-pointer ${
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

            {/* Local PC Font Picker + Import Font / Folder */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsFontDragOver(true);
              }}
              onDragLeave={() => setIsFontDragOver(false)}
              onDrop={async (e) => {
                e.preventDefault();
                setIsFontDragOver(false);
                const droppedFiles = await extractFilesFromDataTransfer(e.dataTransfer);
                if (droppedFiles.length > 0) {
                  if (onImportFontFiles) onImportFontFiles(droppedFiles);
                  else onImportFontFile(droppedFiles[0]);
                }
              }}
              className={`p-3 rounded-lg bg-[#1c1c1f] border transition-colors space-y-2 ${
                isFontDragOver ? 'border-[#1e96ea] bg-[#1a2c38]/40' : 'border-[#2a2a30]'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5 flex-wrap">
                <span className="text-[11px] font-medium text-zinc-200">
                  Font Perangkat (PC Lokal)
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => fontInputRef.current?.click()}
                    className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#1a2c38] hover:bg-[#223949] border border-[#1e96ea]/50 text-[10px] font-medium text-[#7dd3fc] transition-colors cursor-pointer"
                    title="Impor file font (.ttf, .otf, .woff, .woff2)"
                  >
                    <Upload className="w-2.5 h-2.5" />
                    <span>Import Font</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fontFolderInputRef.current?.click()}
                    className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#1a2c38] hover:bg-[#223949] border border-[#1e96ea]/50 text-[10px] font-medium text-[#7dd3fc] transition-colors cursor-pointer"
                    title="Impor 1 folder berisi file font (.ttf, .otf, .woff, .woff2)"
                  >
                    <Folder className="w-2.5 h-2.5" />
                    <span>Import Folder</span>
                  </button>
                </div>
              </div>

              <select
                value={captionFontFamily}
                onChange={(e) => onChangeCaptionFontFamily(e.target.value)}
                style={{ fontFamily: captionFontFamily ? `"${captionFontFamily}", sans-serif` : undefined }}
                className="w-full bg-[#141417] border border-[#2f2f36] focus:border-[#1e96ea] rounded-md px-2.5 py-1.5 text-xs text-zinc-100 outline-none cursor-pointer"
              >
                <option value="">Default Sistem</option>
                {captionFontFamily && !localFonts.includes(captionFontFamily) && (
                  <option value={captionFontFamily}>{captionFontFamily} (Kustom)</option>
                )}
                {localFonts.map((fontName) => (
                  <option key={fontName} value={fontName} style={{ fontFamily: `"${fontName}", sans-serif` }}>
                    {fontName}
                  </option>
                ))}
              </select>

              <div className="relative">
                <Search className="w-3 h-3 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={fontSearch}
                  onChange={(e) => setFontSearch(e.target.value)}
                  placeholder="Cari atau ketik nama font di PC..."
                  className="w-full bg-[#141417] border border-[#2c2c34] focus:border-[#1e96ea] rounded-md pl-7 pr-2 py-1 text-[11px] text-zinc-100 placeholder-zinc-500 outline-none"
                />
              </div>

              {fontSearch.trim() &&
                !localFonts.some((f) => f.toLowerCase() === fontSearch.trim().toLowerCase()) && (
                  <button
                    type="button"
                    onClick={() => {
                      onChangeCaptionFontFamily(fontSearch.trim());
                      setFontSearch('');
                    }}
                    className="w-full py-1 px-2 rounded bg-[#1a2c38] hover:bg-[#223847] border border-[#1e96ea]/50 text-[11px] text-[#7dd3fc] text-left truncate cursor-pointer"
                  >
                    Pakai font lokal: &ldquo;{fontSearch.trim()}&rdquo;
                  </button>
                )}

              <div className="max-h-28 overflow-y-auto space-y-1 pr-0.5">
                {localFonts
                  .filter((f) => f.toLowerCase().includes(fontSearch.trim().toLowerCase()))
                  .map((fontName) => {
                    const isSelected = captionFontFamily === fontName;
                    return (
                      <button
                        key={fontName}
                        type="button"
                        onClick={() => onChangeCaptionFontFamily(fontName)}
                        style={{ fontFamily: `"${fontName}", sans-serif` }}
                        className={`w-full px-2.5 py-1 rounded text-left text-xs flex items-center justify-between transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#1a2c38] border border-[#1e96ea] text-white'
                            : 'bg-[#17171a] hover:bg-[#222227] border border-transparent text-zinc-300'
                        }`}
                      >
                        <span className="truncate">{fontName}</span>
                        <span className="text-[10px] text-zinc-500 shrink-0 ml-2">Aa</span>
                      </button>
                    );
                  })}
              </div>
            </div>

            {/* Highlight Color */}
            <div className="space-y-1.5">
              <span className="text-[11px] text-zinc-400 block">Warna Highlight</span>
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

            {/* Font Size & Position */}
            <div className="space-y-2 bg-[#1c1c1f] p-3 rounded-lg border border-[#2a2a30]">
              <div className="flex items-center justify-between text-xs text-zinc-300">
                <span>Ukuran Font</span>
                <span className="font-mono tabular-nums text-[#29b6f6]">{captionFontSize}px</span>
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
                        : 'bg-[#232327] border-[#2e2e34] text-zinc-400'
                    }`}
                  >
                    {sz}px
                  </button>
                ))}
              </div>

              <div className="pt-2">
                <div className="flex items-center justify-between text-xs text-zinc-300 mb-1">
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

            {/* Existing Captions Quick List */}
            {captions.length > 0 && (
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium text-zinc-400 block">
                  Daftar Teks / Subtitle ({captions.length})
                </span>
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                  {captions.map((cap) => (
                    <div
                      key={cap.id}
                      onClick={() => onSelectCaption(cap.id)}
                      className={`p-2 rounded-lg border transition-colors cursor-pointer space-y-1 ${
                        activeCaptionId === cap.id
                          ? 'bg-[#1a2c38]/60 border-[#1e96ea]'
                          : 'bg-[#1d1d21] border-[#2c2c32] hover:bg-[#232328]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-zinc-400">
                        <span>
                          {cap.start.toFixed(1)}s – {cap.end.toFixed(1)}s
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteCaption(cap.id);
                          }}
                          className="p-0.5 text-zinc-500 hover:text-red-400 cursor-pointer"
                          title="Hapus teks"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={cap.text}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => onUpdateCaptionText(cap.id, e.target.value)}
                        className="w-full bg-[#141417] border border-[#2c2c34] focus:border-[#1e96ea] rounded px-2 py-1 text-xs text-zinc-100 outline-none"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* AUDIO & DUCKING TAB */}
        {activeRail === 'audio' && (
          <div className="flex-1 p-3.5 space-y-3.5 overflow-y-auto">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-medium text-zinc-100">Audio & Musik</span>
              <button
                type="button"
                onClick={() => audioInputRef.current?.click()}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1e96ea] hover:bg-[#1886d4] text-white text-xs font-medium transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import</span>
              </button>
            </div>

            {/* Device Music Import Dropzone */}
            <div
              onClick={() => audioInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setIsAudioDragOver(true);
              }}
              onDragLeave={() => setIsAudioDragOver(false)}
              onDrop={handleAudioDrop}
              className={`rounded-xl bg-[#202024] hover:bg-[#26262a] border border-dashed transition-colors px-3 py-4 flex flex-col items-center justify-center text-center gap-1.5 cursor-pointer ${
                isAudioDragOver ? 'border-[#1e96ea] bg-[#1a2c38]/40' : 'border-[#32323a]'
              }`}
            >
              <Music className="w-5 h-5 text-[#29b6f6]" />
              <p className="text-[11px] text-zinc-300 font-medium">
                Import musik dari perangkat
              </p>
              <p className="text-[10px] text-zinc-500">
                Klik atau seret file MP3, WAV, M4A, OGG ke sini
              </p>
            </div>

            {/* Imported Device Music List */}
            {importedAudios.length > 0 && (
              <div className="space-y-1.5">
                <span className="text-[11px] text-zinc-400 block">
                  Musik dari Perangkat ({importedAudios.length})
                </span>
                <div className="space-y-1.5">
                  {importedAudios.map((aud) => {
                    const isApplied = audioTracks.some((t) => t.src === aud.src);
                    const isPreviewing = previewAudioSrc === aud.src && audioEngine.isCustomPlaying(aud.src);

                    return (
                      <div
                        key={aud.id}
                        className={`p-2 rounded-lg border flex items-center justify-between gap-2 transition-colors ${
                          isApplied
                            ? 'bg-[#1a2c38] border-[#1e96ea] text-white'
                            : 'bg-[#202024] border-[#2c2c32] text-zinc-200 hover:bg-[#27272c]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectImportedAudio(aud)}
                          className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                          title="Terapkan musik ini ke timeline"
                        >
                          <div className="w-7 h-7 rounded bg-[#141416] flex items-center justify-center text-emerald-400 shrink-0">
                            <Music className="w-3.5 h-3.5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-medium truncate">{aud.name}</div>
                            <div className="text-[10px] font-mono tabular-nums text-zinc-400">
                              {aud.duration.toFixed(1)}s{isApplied ? ' • Di Timeline' : ''}
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isPreviewing) {
                              audioEngine.stopBgm();
                              setPreviewAudioSrc(null);
                            } else {
                              setPreviewAudioSrc(aud.src);
                              audioEngine.playCustomTrack(aud.src, 0, 65, true);
                            }
                          }}
                          className="p-1.5 rounded-md bg-[#161618] hover:bg-[#2b2b32] text-zinc-200 border border-[#303038] cursor-pointer shrink-0"
                          title={isPreviewing ? 'Hentikan preview' : 'Putar preview musik'}
                        >
                          {isPreviewing ? (
                            <Pause className="w-3 h-3 fill-current text-[#29b6f6]" />
                          ) : (
                            <Play className="w-3 h-3 fill-current" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="p-3 rounded-lg bg-[#202024] border border-[#2c2c32] flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-zinc-100">Audio Ducking</div>
                <div className="text-[10px] text-zinc-400">Turunkan BGM saat ada suara ucapan</div>
              </div>
              <button
                type="button"
                onClick={() => setAudioDuckingEnabled(!audioDuckingEnabled)}
                className={`w-10 h-5 rounded-full transition-colors relative cursor-pointer ${
                  audioDuckingEnabled ? 'bg-[#1e96ea]' : 'bg-zinc-700'
                }`}
              >
                <div
                  className={`w-4 h-4 rounded-full bg-white transition-transform ${
                    audioDuckingEnabled ? 'translate-x-5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] text-zinc-400 block">Musik Latar Bawaan (BGM)</span>
              {[
                { id: 'energetic-phonk', name: 'Energetic Phonk (140 BPM)' },
                { id: 'upbeat-tech', name: 'Upbeat Tech Synth (124 BPM)' },
                { id: 'lofi-chill', name: 'Lo-Fi Chill Hip-Hop (82 BPM)' },
                { id: 'suspense-drone', name: 'Suspense Cinematic Drone' },
                { id: 'none', name: 'Tanpa Musik Latar' },
              ].map((bgm) => (
                <button
                  key={bgm.id}
                  type="button"
                  onClick={() => {
                    setPreviewAudioSrc(null);
                    setActiveBgmGenre(bgm.id);
                    onSelectBgmPreset?.(bgm.id);
                    if (bgm.id !== 'none') audioEngine.playBgm(bgm.id as any);
                    else audioEngine.stopBgm();
                  }}
                  className={`w-full px-3 py-2 rounded-lg border text-left text-xs font-medium transition-colors cursor-pointer ${
                    activeBgmGenre === bgm.id
                      ? 'bg-[#1a2c38] border-[#1e96ea] text-white'
                      : 'bg-[#202024] border-[#2c2c32] text-zinc-300 hover:bg-[#27272c]'
                  }`}
                >
                  {bgm.name}
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] text-zinc-400 block">Sound Effects (SFX)</span>
              <div className="grid grid-cols-3 gap-1.5">
                {['whoosh', 'pop', 'ding', 'boom', 'camera', 'glitch'].map((sfx) => (
                  <button
                    key={sfx}
                    type="button"
                    onClick={() => audioEngine.playSFX(sfx as any)}
                    className="py-1.5 px-2 rounded-md bg-[#202024] hover:bg-[#2a2a30] border border-[#2c2c32] text-[11px] text-zinc-200 capitalize cursor-pointer"
                  >
                    {sfx}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* EFFECTS / FILTERS TAB */}
        {activeRail === 'effects' && (
          <div className="flex-1 p-3.5 space-y-3 overflow-y-auto">
            <span className="text-[13px] font-medium text-zinc-100 block">Color Filters</span>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'none', name: 'Original' },
                { id: 'cinematic', name: 'Cinematic' },
                { id: 'teal-orange', name: 'Teal & Orange' },
                { id: 'vibrant', name: 'Vibrant Pop' },
                { id: 'noir', name: 'Noir B&W' },
                { id: 'warm-sunset', name: 'Warm Sunset' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setActiveFilter(f.id as FilterPreset)}
                  className={`p-2.5 rounded-lg border text-left text-xs font-medium transition-colors cursor-pointer ${
                    activeFilter === f.id
                      ? 'bg-[#1a2c38] border-[#1e96ea] text-white'
                      : 'bg-[#202024] border-[#2c2c32] text-zinc-300 hover:bg-[#27272c]'
                  }`}
                >
                  {f.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* TRANSITIONS TAB */}
        {activeRail === 'transitions' && (
          <div className="flex-1 p-3.5 space-y-3 overflow-y-auto">
            <span className="text-[13px] font-medium text-zinc-100 block">Transitions</span>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'none', name: 'None (Cut)' },
                { id: 'flash', name: 'White Flash' },
                { id: 'zoom', name: 'Zoom Punch' },
                { id: 'dissolve', name: 'Dissolve' },
                { id: 'glitch', name: 'Glitch' },
              ].map((tr) => (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() => setActiveTransition(tr.id as TransitionType)}
                  className={`p-2.5 rounded-lg border text-left text-xs font-medium transition-colors cursor-pointer ${
                    activeTransition === tr.id
                      ? 'bg-[#1a2c38] border-[#1e96ea] text-white'
                      : 'bg-[#202024] border-[#2c2c32] text-zinc-300 hover:bg-[#27272c]'
                  }`}
                >
                  {tr.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* FORMAT & REFRAME TAB */}
        {activeRail === 'format' && (
          <div className="flex-1 p-3.5 space-y-4 overflow-y-auto">
            <span className="text-[13px] font-medium text-zinc-100 block">Ratio & Reframe</span>
            <div className="grid grid-cols-2 gap-2">
              {(['9:16', '16:9', '1:1', '4:5'] as AspectRatio[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setAspectRatio(r)}
                  className={`p-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                    aspectRatio === r
                      ? 'bg-[#1a2c38] border-[#1e96ea] text-white'
                      : 'bg-[#202024] border-[#2c2c32] text-zinc-300 hover:bg-[#27272c]'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] text-zinc-400 block">Reframe Mode</span>
              {[
                { id: 'center-speaker', name: 'Center Crop' },
                { id: 'fit-blur', name: 'Fit + Blur Background' },
                { id: 'fill-crop', name: 'Fill Frame' },
                { id: 'split-podcast', name: 'Split View' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setReframeMode(m.id as ReframeMode)}
                  className={`w-full px-3 py-2 rounded-lg border text-left text-xs font-medium transition-colors cursor-pointer ${
                    reframeMode === m.id
                      ? 'bg-[#1a2c38] border-[#1e96ea] text-white'
                      : 'bg-[#202024] border-[#2c2c32] text-zinc-300 hover:bg-[#27272c]'
                  }`}
                >
                  {m.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* AI COPILOT TAB */}
        {activeRail === 'copilot' && (
          <div className="flex-1 p-3.5 space-y-3 overflow-y-auto">
            <span className="text-[13px] font-medium text-zinc-100 block">AI Copilot</span>
            <button
              type="button"
              onClick={() => onAutoEditCurrentVideo()}
              disabled={isAiAnalyzingUpload || !activeClip}
              className="w-full py-2 px-3 rounded-lg bg-[#1e96ea] hover:bg-[#1886d4] disabled:opacity-40 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isAiAnalyzingUpload ? 'Memproses...' : 'Auto-Edit Video Ini'}</span>
            </button>

            <div className="relative">
              <textarea
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendAiPrompt(aiPrompt);
                  }
                }}
                placeholder="Tulis perintah edit, misal: potong 2 detik awal dan ubah filter cinematic..."
                className="w-full bg-[#202024] border border-[#2f2f36] focus:border-[#1e96ea] rounded-lg p-2.5 text-xs text-zinc-200 placeholder-zinc-500 outline-none resize-none h-24"
              />
              <button
                type="button"
                onClick={() => handleSendAiPrompt(aiPrompt)}
                disabled={!aiPrompt.trim() || isAiProcessing}
                className="absolute bottom-2 right-2 p-1.5 rounded bg-[#1e96ea] hover:bg-[#1886d4] disabled:opacity-40 text-white cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>

            {aiNotes && (
              <p className="text-[11px] text-zinc-300 bg-[#202024] border border-[#2d2d34] rounded-lg p-2.5">
                {aiNotes}
              </p>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
