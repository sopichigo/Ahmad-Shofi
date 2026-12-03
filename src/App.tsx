import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Navbar } from './components/Navbar';
import { VideoCanvas } from './components/Editor/VideoCanvas';
import { Timeline } from './components/Editor/Timeline';
import { InspectorPanel } from './components/Editor/InspectorPanel';
import { LeftAssetPanel, LeftRailTab } from './components/Editor/LeftAssetPanel';
import { AIHighlightFinder } from './components/AIHighlightFinder';
import { ExportModal } from './components/ExportModal';
import { DesktopInstallModal } from './components/DesktopInstallModal';
import { audioEngine } from './utils/audioEngine';
import { detectAvailableSystemFonts, importLocalFontFiles } from './utils/localFonts';
import { extractMediaForAI, extractMediaForAutoCaption, getVideoDuration } from './utils/videoAnalyzer';
import { 
  AspectRatio, 
  CaptionSegment, 
  CaptionStyle, 
  FilterPreset, 
  HighlightClip, 
  ProjectSnapshot, 
  ReframeMode, 
  SampleVideoOption, 
  SubtitleWord,
  TransitionType, 
  VideoClip,
  VideoOverlayClip,
  AudioTrack
} from './types/editor';

function buildWordLevelCaptions(
  rawCaptions: Array<{ start: number; end: number; text: string }>,
  style: CaptionStyle = 'hormozi-yellow',
  highlightColor: string = '#FFDE00',
  fontSize: number = 18,
  positionY: number = 75,
  fontFamily: string = ''
): CaptionSegment[] {
  return rawCaptions.map((cap, idx) => {
    const cleanText = String(cap.text || '').trim();
    const rawWords = cleanText.split(/\s+/).filter(Boolean);
    const totalDur = Math.max(0.4, cap.end - cap.start);
    const wordDur = totalDur / Math.max(1, rawWords.length);

    const words: SubtitleWord[] = rawWords.map((w, wIdx) => ({
      word: w,
      start: Number((cap.start + wIdx * wordDur).toFixed(2)),
      end: Number((cap.start + (wIdx + 1) * wordDur).toFixed(2)),
    }));

    return {
      id: `cap-ai-${Date.now()}-${idx}`,
      start: Number(cap.start.toFixed(2)),
      end: Number(cap.end.toFixed(2)),
      text: cleanText,
      words,
      style,
      fontFamily,
      positionY,
      fontSize,
      isUppercase: style === 'hormozi-yellow' || style === 'neon-cyber',
      highlightColor,
    };
  });
}

export default function App() {
  // Core Project State (Starts clean/empty matching CapCut Desktop workspace)
  const [projectTitle, setProjectTitle] = useState('New project');
  const [videoSrc, setVideoSrc] = useState('');
  const [sourceDuration, setSourceDuration] = useState(0);
  const [activeRatio, setActiveRatio] = useState<AspectRatio>('16:9');
  const [reframeMode, setReframeMode] = useState<ReframeMode>('center-speaker');

  // Imported Media Bin
  const [importedVideos, setImportedVideos] = useState<
    Array<{ name: string; duration: number; src: string }>
  >([]);
  const [importedImages, setImportedImages] = useState<
    Array<{ id: string; name: string; src: string }>
  >([]);
  const [importedAudios, setImportedAudios] = useState<
    Array<{ id: string; name: string; duration: number; src: string }>
  >([]);

  // Video Clips Track & Overlay (PiP) Track
  const [clips, setClips] = useState<VideoClip[]>([]);
  const [overlays, setOverlays] = useState<VideoOverlayClip[]>([]);

  // Captions Track
  const [captions, setCaptions] = useState<CaptionSegment[]>([]);
  const [activeCaptionStyle, setActiveCaptionStyle] = useState<CaptionStyle>('hormozi-yellow');
  const [captionFontFamily, setCaptionFontFamily] = useState('');
  const [localFonts, setLocalFonts] = useState<string[]>(() => detectAvailableSystemFonts());
  const [captionColor, setCaptionColor] = useState('#FFDE00');
  const [captionFontSize, setCaptionFontSize] = useState(18);
  const [captionPositionY, setCaptionPositionY] = useState(75);

  // Audio / BGM Track & Audio Ducking
  const [audioTracks, setAudioTracks] = useState<AudioTrack[]>([]);
  const [audioDuckingEnabled, setAudioDuckingEnabled] = useState(true);
  const [activeBgmGenre, setActiveBgmGenre] = useState<any>('none');

  // Visual FX & Transitions
  const [activeFilter, setActiveFilter] = useState<FilterPreset>('none');
  const [activeTransition, setActiveTransition] = useState<TransitionType>('none');

  // Playhead & Selection
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeClipId, setActiveClipId] = useState<string | null>(null);
  const [activeOverlayId, setActiveOverlayId] = useState<string | null>(null);
  const [activeCaptionId, setActiveCaptionId] = useState<string | null>(null);

  // Panels & Modals
  const [leftRailTab, setLeftRailTab] = useState<LeftRailTab>('assets');
  const [inspectorTab, setInspectorTab] = useState('copilot');
  const [isHighlightFinderOpen, setIsHighlightFinderOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isDesktopModalOpen, setIsDesktopModalOpen] = useState(false);

  // Undo / Redo History Stack (past & future)
  const [past, setPast] = useState<ProjectSnapshot[]>([]);
  const [future, setFuture] = useState<ProjectSnapshot[]>([]);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [isAiAnalyzingUpload, setIsAiAnalyzingUpload] = useState(false);
  const [isAutoCaptioning, setIsAutoCaptioning] = useState(false);
  const toastTimerRef = useRef<number | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const uploadedFileRef = useRef<File | null>(null);

  const showToast = useCallback((message: string) => {
    setActionToast(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setActionToast(null);
    }, 2400);
  }, []);

  const createSnapshot = useCallback((description: string): ProjectSnapshot => ({
    timestamp: Date.now(),
    clips: JSON.parse(JSON.stringify(clips)),
    captions: JSON.parse(JSON.stringify(captions)),
    audioTracks: JSON.parse(JSON.stringify(audioTracks)),
    overlays: JSON.parse(JSON.stringify(overlays)),
    activeClipId,
    activeCaptionId,
    activeOverlayId,
    activeCaptionStyle,
    captionFontFamily,
    captionColor,
    activeFilter,
    activeRatio,
    reframeMode,
    audioDuckingEnabled,
    activeBgmGenre,
    description,
  }), [
    clips,
    captions,
    audioTracks,
    overlays,
    activeClipId,
    activeCaptionId,
    activeOverlayId,
    activeCaptionStyle,
    captionFontFamily,
    captionColor,
    activeFilter,
    activeRatio,
    reframeMode,
    audioDuckingEnabled,
    activeBgmGenre,
  ]);

  const restoreSnapshot = useCallback((snap: ProjectSnapshot) => {
    setClips(JSON.parse(JSON.stringify(snap.clips)));
    setCaptions(JSON.parse(JSON.stringify(snap.captions)));
    setAudioTracks(JSON.parse(JSON.stringify(snap.audioTracks)));
    setOverlays(JSON.parse(JSON.stringify(snap.overlays || [])));
    setActiveClipId(snap.activeClipId ?? snap.clips[0]?.id ?? null);
    setActiveCaptionId(snap.activeCaptionId ?? null);
    setActiveOverlayId(snap.activeOverlayId ?? null);
    if (snap.activeCaptionStyle) setActiveCaptionStyle(snap.activeCaptionStyle);
    if (snap.captionFontFamily !== undefined) setCaptionFontFamily(snap.captionFontFamily);
    if (snap.captionColor) setCaptionColor(snap.captionColor);
    if (snap.activeFilter) setActiveFilter(snap.activeFilter);
    if (snap.activeRatio) setActiveRatio(snap.activeRatio);
    if (snap.reframeMode) setReframeMode(snap.reframeMode);
    if (snap.audioDuckingEnabled !== undefined) setAudioDuckingEnabled(snap.audioDuckingEnabled);
    if (snap.activeBgmGenre) setActiveBgmGenre(snap.activeBgmGenre);
  }, []);

  // Push snapshot to history before making a change
  const pushHistory = useCallback((description: string) => {
    const snapshot = createSnapshot(description);
    setPast(prev => [...prev.slice(-49), snapshot]);
    setFuture([]);
  }, [createSnapshot]);

  const handleUndo = useCallback(() => {
    if (past.length === 0) return;
    const prevSnapshot = past[past.length - 1];
    const currentSnapshot = createSnapshot(prevSnapshot.description);
    setPast(prev => prev.slice(0, -1));
    setFuture(prev => [currentSnapshot, ...prev]);
    restoreSnapshot(prevSnapshot);
    audioEngine.playSFX('pop');
    showToast(`↩️ Undo: ${prevSnapshot.description}`);
  }, [past, createSnapshot, restoreSnapshot, showToast]);

  const handleRedo = useCallback(() => {
    if (future.length === 0) return;
    const nextSnapshot = future[0];
    const currentSnapshot = createSnapshot(nextSnapshot.description);
    setFuture(prev => prev.slice(1));
    setPast(prev => [...prev, currentSnapshot]);
    restoreSnapshot(nextSnapshot);
    audioEngine.playSFX('pop');
    showToast(`↪️ Redo: ${nextSnapshot.description}`);
  }, [future, createSnapshot, restoreSnapshot, showToast]);

  const activeClip = clips.find(c => c.id === activeClipId) || clips[0] || null;
  const inspectorSelectedClip = activeClipId ? clips.find(c => c.id === activeClipId) || null : null;

  // Total clip duration on timeline
  const totalClipDuration = clips.reduce((acc, c) => acc + (c.endTime - c.startTime), 0);

  // Keep video playbackRate synced with active clip speed
  useEffect(() => {
    if (videoRef.current && activeClip) {
      videoRef.current.playbackRate = activeClip.speed || 1.0;
    }
  }, [activeClip]);

  // Audio Ducking Loop & Multi-Clip Playback Sync
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleTimeUpdate = () => {
      const t = video.currentTime;
      setCurrentTime(t);

      // Advance to next clip or loop back to first clip
      if (activeClip && t >= activeClip.endTime) {
        const currentIndex = clips.findIndex(c => c.id === activeClip.id);
        const nextClip = currentIndex >= 0 && currentIndex < clips.length - 1
          ? clips[currentIndex + 1]
          : clips[0];

        if (nextClip) {
          if (nextClip.id !== activeClip.id) {
            setActiveClipId(nextClip.id);
          }
          video.currentTime = nextClip.startTime;
          video.playbackRate = nextClip.speed || 1.0;
          setCurrentTime(nextClip.startTime);
        }
      }

      // Check if current playhead overlaps with speaking subtitles
      if (audioDuckingEnabled) {
        const isSpeaking = captions.some(cap => t >= cap.start && t <= cap.end);
        const activeTrack = audioTracks[0];
        const normalVol = (activeTrack?.volume || 40) / 100;
        audioEngine.applyAudioDucking(isSpeaking, activeTrack?.duckingLevel || 0.2, normalVol);
      }
    };

    video.addEventListener('timeupdate', handleTimeUpdate);
    return () => {
      video.removeEventListener('timeupdate', handleTimeUpdate);
    };
  }, [activeClip, clips, audioDuckingEnabled, captions, audioTracks]);

  // Handle Play/Pause
  const handleTogglePlay = () => {
    const video = videoRef.current;
    if (!video) return;

    if (isPlaying) {
      video.pause();
      setIsPlaying(false);
      audioEngine.stopBgm();
    } else {
      audioEngine.init();
      video.play().catch(console.error);
      setIsPlaying(true);

      const customTrack = audioTracks.find((t) => t.genre === 'custom' && t.src);
      if (customTrack?.src) {
        if (!customTrack.isMuted) {
          audioEngine.playCustomTrack(customTrack.src, video.currentTime, customTrack.volume, true);
        }
      } else if (activeBgmGenre !== 'none' && activeBgmGenre !== 'custom') {
        audioEngine.playBgm(activeBgmGenre);
      }
    }
  };

  // Seek playhead
  const handleSeek = (time: number) => {
    setCurrentTime(time);
    if (videoRef.current) {
      videoRef.current.currentTime = time;
    }
    audioEngine.seekCustomTrack(time);
  };

  // CapCut Split Tool (Scissors ✂️)
  const handleSplitClip = () => {
    if (!activeClip) return;
    if (currentTime <= activeClip.startTime + 0.5 || currentTime >= activeClip.endTime - 0.5) {
      showToast('⚠️ Geser garis merah ke tengah klip untuk memotong (Cut)');
      return; // Too close to edge to split
    }

    pushHistory('Bagi klip video');
    audioEngine.playSFX('whoosh');

    const clip1: VideoClip = {
      ...activeClip,
      endTime: currentTime,
    };

    const clip2: VideoClip = {
      ...activeClip,
      id: `clip-${Date.now()}`,
      name: `${activeClip.name} (Bagian 2)`,
      startTime: currentTime,
      transitionIn: 'flash',
    };

    const clipIndex = clips.findIndex(c => c.id === activeClip.id);
    const updated = [...clips];
    updated.splice(clipIndex, 1, clip1, clip2);
    setClips(updated);
    setActiveClipId(clip2.id);
    setActiveCaptionId(null);
    showToast('✂️ Klip berhasil dipotong (Ctrl+Z untuk Undo)');
  };

  // Delete Clip (including the last remaining clip)
  const handleDeleteClip = (clipId: string) => {
    const target = clips.find(c => c.id === clipId);
    if (!target) return;
    pushHistory(`Hapus klip "${target.name}"`);
    audioEngine.playSFX('pop');
    const updated = clips.filter(c => c.id !== clipId);
    setClips(updated);
    setActiveClipId(updated[0]?.id || null);
    if (updated.length === 0 && isPlaying) {
      videoRef.current?.pause();
      setIsPlaying(false);
      audioEngine.stopBgm();
    }
    showToast('🗑️ Klip dihapus (Tekan Ctrl+Z untuk Undo)');
  };

  // Delete Selected Caption Segment
  const handleDeleteCaption = (captionId: string) => {
    const target = captions.find(c => c.id === captionId);
    if (!target) return;
    pushHistory('Hapus segmen subtitle');
    audioEngine.playSFX('pop');
    setCaptions(captions.filter(c => c.id !== captionId));
    setActiveCaptionId(null);
    showToast('🗑️ Subtitle dihapus (Tekan Ctrl+Z untuk Undo)');
  };

  // Delete Audio Track from Timeline
  const handleDeleteAudioTrack = (trackId: string) => {
    const target = audioTracks.find(t => t.id === trackId);
    if (!target) return;
    pushHistory(`Hapus audio "${target.name}"`);
    audioEngine.playSFX('pop');
    audioEngine.stopBgm();
    setAudioTracks(audioTracks.filter(t => t.id !== trackId));
    setActiveBgmGenre('none');
    showToast('🗑️ Track audio dihapus (Tekan Ctrl+Z untuk Undo)');
  };

  // Delete Selected Overlay Clip
  const handleDeleteOverlay = (overlayId: string) => {
    const target = overlays.find(o => o.id === overlayId);
    if (!target) return;
    pushHistory(`Hapus overlay "${target.name}"`);
    audioEngine.playSFX('pop');
    setOverlays(prev => prev.filter(o => o.id !== overlayId));
    setActiveOverlayId(null);
    showToast('🗑️ Overlay dihapus (Tekan Ctrl+Z untuk Undo)');
  };

  const handleUpdateOverlay = (overlayId: string, patch: Partial<VideoOverlayClip>) => {
    setOverlays(prev => prev.map(o => (o.id === overlayId ? { ...o, ...patch } : o)));
  };

  const handleToggleOverlayTrackMute = () => {
    if (overlays.length === 0) return;
    const allMuted = overlays.every(o => o.isMuted);
    setOverlays(prev => prev.map(o => ({ ...o, isMuted: !allMuted })));
  };

  const handleToggleOverlayTrackHidden = () => {
    if (overlays.length === 0) return;
    const allHidden = overlays.every(o => o.isHidden);
    setOverlays(prev => prev.map(o => ({ ...o, isHidden: !allHidden })));
  };

  // Delete / Clear Entire Timeline (all clips, overlays, captions, and audio tracks)
  const handleClearTimeline = () => {
    if (clips.length === 0 && overlays.length === 0 && captions.length === 0 && audioTracks.length === 0) return;
    pushHistory('Hapus seluruh timeline');
    audioEngine.playSFX('whoosh');
    if (videoRef.current && isPlaying) {
      videoRef.current.pause();
    }
    setIsPlaying(false);
    audioEngine.stopBgm();
    setClips([]);
    setOverlays([]);
    setCaptions([]);
    setAudioTracks([]);
    setActiveClipId(null);
    setActiveOverlayId(null);
    setActiveCaptionId(null);
    setCurrentTime(0);
    showToast('🗑️ Seluruh timeline dihapus (Tekan Ctrl+Z untuk Undo)');
  };

  // Always keep latest shortcut handlers in a ref to prevent stale closures
  const shortcutHandlersRef = useRef({
    handleTogglePlay,
    handleUndo,
    handleRedo,
    handleSplitClip,
    handleDeleteClip,
    handleDeleteOverlay,
    handleDeleteCaption,
    activeClipId,
    activeOverlayId,
    activeCaptionId,
  });

  shortcutHandlersRef.current = {
    handleTogglePlay,
    handleUndo,
    handleRedo,
    handleSplitClip,
    handleDeleteClip,
    handleDeleteOverlay,
    handleDeleteCaption,
    activeClipId,
    activeOverlayId,
    activeCaptionId,
  };

  // Keyboard Shortcuts (Space, Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z, C/B/S, Delete/Backspace)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }

      const h = shortcutHandlersRef.current;

      if (e.code === 'Space') {
        e.preventDefault();
        h.handleTogglePlay();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          h.handleRedo();
        } else {
          h.handleUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        h.handleRedo();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (h.activeOverlayId) {
          e.preventDefault();
          h.handleDeleteOverlay(h.activeOverlayId);
        } else if (h.activeCaptionId) {
          e.preventDefault();
          h.handleDeleteCaption(h.activeCaptionId);
        } else if (h.activeClipId) {
          e.preventDefault();
          h.handleDeleteClip(h.activeClipId);
        }
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key.toLowerCase() === 'b' || e.key.toLowerCase() === 's' || e.key.toLowerCase() === 'c')) {
        e.preventDefault();
        h.handleSplitClip();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Duplicate Clip
  const handleDuplicateClip = (clipId: string) => {
    const target = clips.find(c => c.id === clipId);
    if (!target) return;
    pushHistory('Duplikat klip');
    audioEngine.playSFX('pop');
    const newClip: VideoClip = {
      ...target,
      id: `clip-${Date.now()}`,
      name: `${target.name} (Copy)`,
    };
    setClips([...clips, newClip]);
  };

  // Speed Adjustment
  const handleChangeSpeed = (clipId: string, speed: number) => {
    pushHistory(`Ubah kecepatan ${speed}x`);
    setClips(clips.map(c => c.id === clipId ? { ...c, speed } : c));
    if (videoRef.current) {
      videoRef.current.playbackRate = speed;
    }
  };

  // Trim Clip Boundaries
  const handleTrimClip = (clipId: string, newStart: number, newEnd: number) => {
    setClips(clips.map(c => c.id === clipId ? { ...c, startTime: newStart, endTime: newEnd } : c));
  };

  // Update Clip Properties
  const handleUpdateClip = (clipId: string, patch: Partial<VideoClip>) => {
    setClips((prev) => prev.map((c) => (c.id === clipId ? { ...c, ...patch } : c)));
  };

  // Change Transition
  const handleChangeTransition = (clipId: string, transition: TransitionType) => {
    pushHistory(`Ganti transisi ke ${transition}`);
    audioEngine.playSFX('ding');
    setClips(clips.map(c => c.id === clipId ? { ...c, transitionIn: transition } : c));
    setActiveTransition(transition);
  };

  // Add Manual Text / Subtitle Segment at Playhead (or custom time)
  const handleAddManualCaption = (
    text: string,
    startSec?: number,
    durationSec: number = 2.5
  ) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    pushHistory('Tambah teks / subtitle manual');

    const safeDur = Math.max(0.5, Math.min(30, durationSec || 2.5));
    const start = Number(Math.max(0, startSec ?? currentTime).toFixed(2));
    const end = Number((start + safeDur).toFixed(2));

    const wordsList = trimmed.split(/\s+/).filter(Boolean);
    const wordDur = safeDur / Math.max(1, wordsList.length);

    const newCap: CaptionSegment = {
      id: `cap-manual-${Date.now()}`,
      start,
      end,
      text: trimmed,
      words: wordsList.map((w, idx) => ({
        word: w,
        start: Number((start + idx * wordDur).toFixed(2)),
        end: Number((start + (idx + 1) * wordDur).toFixed(2)),
      })),
      style: activeCaptionStyle,
      fontFamily: captionFontFamily,
      positionY: captionPositionY,
      fontSize: captionFontSize,
      isUppercase: activeCaptionStyle === 'hormozi-yellow' || activeCaptionStyle === 'neon-cyber',
      highlightColor: captionColor,
    };

    setCaptions((prev) => [...prev, newCap].sort((a, b) => a.start - b.start));
    setActiveCaptionId(newCap.id);
    handleSeek(start);
    audioEngine.playSFX('pop');
    showToast(`Teks "${trimmed.slice(0, 28)}" ditambahkan di ${start.toFixed(1)}s`);
  };

  // Update Caption Text (and keep animated word timings synchronized)
  const handleUpdateCaptionText = (captionId: string, newText: string) => {
    setCaptions(
      captions.map(c => {
        if (c.id !== captionId) return c;
        const rawWords = newText.trim().split(/\s+/).filter(Boolean);
        const totalDur = Math.max(0.4, c.end - c.start);
        const wordDur = totalDur / Math.max(1, rawWords.length);
        const updatedWords: SubtitleWord[] = rawWords.map((w, idx) => ({
          word: w,
          start: Number((c.start + idx * wordDur).toFixed(2)),
          end: Number((c.start + (idx + 1) * wordDur).toFixed(2)),
        }));
        return { ...c, text: newText, words: updatedWords };
      })
    );
  };

  // Update Caption Font Size
  const handleUpdateCaptionFontSize = (size: number) => {
    const clamped = Math.max(8, Math.min(48, Math.round(size)));
    setCaptionFontSize(clamped);
    setCaptions(prev => prev.map(c => ({ ...c, fontSize: clamped })));
  };

  // Update Caption Font Family (from local PC fonts)
  const handleChangeCaptionFontFamily = (font: string) => {
    setCaptionFontFamily(font);
    setCaptions(prev => prev.map(c => ({ ...c, fontFamily: font })));
    if (font) {
      showToast(`Font teks diubah ke "${font}"`);
    } else {
      showToast('Font teks dikembalikan ke Default Sistem');
    }
  };

  const handleImportFontFiles = async (files: FileList | File[]) => {
    try {
      const result = await importLocalFontFiles(files);
      if (result.totalFontFiles === 0) {
        showToast('Tidak ditemukan file font (.ttf, .otf, .woff, .woff2) untuk diimpor.');
        return;
      }

      if (result.imported.length === 0) {
        showToast('Gagal mengimpor file font. Pastikan format .ttf, .otf, .woff, atau .woff2 valid.');
        return;
      }

      setLocalFonts((prev) => {
        const merged = [...result.imported, ...prev.filter((f) => !result.imported.includes(f))];
        return merged;
      });

      const primaryFont = result.imported[0];
      setCaptionFontFamily(primaryFont);
      setCaptions((prev) => prev.map((c) => ({ ...c, fontFamily: primaryFont })));
      audioEngine.playSFX('pop');

      if (result.imported.length === 1) {
        showToast(`Font "${primaryFont}" berhasil diimpor dan diterapkan.`);
      } else {
        showToast(
          `${result.imported.length} font berhasil diimpor ("${primaryFont}" diterapkan).`
        );
      }
    } catch {
      showToast('Gagal mengimpor font. Pastikan format .ttf, .otf, .woff, atau .woff2 valid.');
    }
  };

  const handleImportFontFile = async (file: File) => {
    await handleImportFontFiles([file]);
  };

  // Update Caption Position
  const handleUpdateCaptionPosition = (captionIdOrY: string | number, maybeY?: number) => {
    if (typeof captionIdOrY === 'number') {
      const y = captionIdOrY;
      setCaptionPositionY(y);
      setCaptions(prev => prev.map(c => ({ ...c, positionY: y })));
    } else if (maybeY !== undefined) {
      setCaptions(prev => prev.map(c => c.id === captionIdOrY ? { ...c, positionY: maybeY } : c));
    }
  };

  // Track Audio Volume & Mute
  const handleToggleTrackMute = (trackId: string) => {
    setAudioTracks(audioTracks.map(t => {
      if (t.id === trackId) {
        const nextMuted = !t.isMuted;
        if (nextMuted) {
          audioEngine.setBgmVolume(0);
        } else {
          audioEngine.setBgmVolume(t.volume);
        }
        return { ...t, isMuted: nextMuted };
      }
      return t;
    }));
  };

  const handleChangeTrackVolume = (trackId: string, volume: number) => {
    setAudioTracks(audioTracks.map(t => t.id === trackId ? { ...t, volume } : t));
    audioEngine.setBgmVolume(volume);
  };

  // AI Revision Handler (CapCut AI Copilot)
  const handleApplyAiRevision = async (prompt: string): Promise<string> => {
    try {
      pushHistory(`Revisi AI: ${prompt}`);
      const res = await fetch('/api/ai/revise-clip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          currentClip: activeClip,
          clipsSummary: clips.map(c => ({
            id: c.id,
            name: c.name,
            startTime: c.startTime,
            endTime: c.endTime,
            speed: c.speed,
            filter: c.filter,
            transitionIn: c.transitionIn,
          })),
          captionsCount: captions.length,
          settings: {
            captionStyle: activeCaptionStyle,
            reframeMode,
            filter: activeFilter,
            aspectRatio: activeRatio,
            audioDuckingEnabled,
            activeBgmGenre,
          },
        }),
      });

      const data = await res.json();
      const rev = data.revision;

      if (rev) {
        audioEngine.playSFX('ding');
        let nextClips = [...clips];
        let nextActiveClipId = activeClip?.id || clips[0]?.id || null;

        if (activeClip) {
          const targetIdx = nextClips.findIndex(c => c.id === activeClip.id);
          if (targetIdx !== -1) {
            let updatedClip: VideoClip = { ...nextClips[targetIdx] };

            // 1. Speed
            if (typeof rev.speedMultiplier === 'number' && rev.speedMultiplier > 0) {
              const clampedSpeed = Math.max(0.5, Math.min(2.0, Number(rev.speedMultiplier)));
              updatedClip.speed = clampedSpeed;
              if (videoRef.current) {
                videoRef.current.playbackRate = clampedSpeed;
              }
            }

            // 2. Trim Intro & Outro
            if (typeof rev.trimIntro === 'number' && rev.trimIntro > 0) {
              const newStart = Math.min(updatedClip.endTime - 1.5, updatedClip.startTime + rev.trimIntro);
              updatedClip.startTime = Number(Math.max(0, newStart).toFixed(2));
              handleSeek(updatedClip.startTime);
            }
            if (typeof rev.trimOutro === 'number' && rev.trimOutro > 0) {
              const newEnd = Math.max(updatedClip.startTime + 1.5, updatedClip.endTime - rev.trimOutro);
              updatedClip.endTime = Number(newEnd.toFixed(2));
            }

            // 3. Per-clip Filter & Transition & Zoom Punch
            if (rev.filter && ['none', 'cinematic', 'teal-orange', 'vibrant', 'noir', 'warm-sunset'].includes(rev.filter)) {
              updatedClip.filter = rev.filter as FilterPreset;
              setActiveFilter(rev.filter as FilterPreset);
            }
            if (rev.transitionIn && ['none', 'dissolve', 'flash', 'zoom', 'glitch'].includes(rev.transitionIn)) {
              updatedClip.transitionIn = rev.transitionIn as TransitionType;
              setActiveTransition(rev.transitionIn as TransitionType);
            } else if (rev.addWhiteFlashTransition) {
              updatedClip.transitionIn = 'flash';
              setActiveTransition('flash');
            }
            if (typeof rev.addZoomPunches === 'boolean') {
              updatedClip.zoomPunch = rev.addZoomPunches;
            }

            // 4. Split active clip into multiple dynamic parts if requested
            const splitCount = Number(rev.splitIntoClips || 0);
            if (splitCount >= 2 && (updatedClip.endTime - updatedClip.startTime) >= 3.0) {
              const parts = Math.min(5, splitCount);
              const totalSegDur = updatedClip.endTime - updatedClip.startTime;
              const partDur = totalSegDur / parts;
              const transitions: TransitionType[] = ['flash', 'zoom', 'dissolve', 'glitch'];
              const splitClips: VideoClip[] = Array.from({ length: parts }, (_, idx) => ({
                ...updatedClip,
                id: idx === 0 ? updatedClip.id : `clip-ai-${Date.now()}-${idx}`,
                name: `${updatedClip.name} (${idx + 1})`,
                startTime: Number((updatedClip.startTime + idx * partDur).toFixed(2)),
                endTime: Number((updatedClip.startTime + (idx + 1) * partDur).toFixed(2)),
                transitionIn: idx === 0 ? updatedClip.transitionIn : transitions[idx % transitions.length],
                zoomPunch: idx % 2 === 0 ? true : updatedClip.zoomPunch,
              }));
              nextClips.splice(targetIdx, 1, ...splitClips);
              nextActiveClipId = splitClips[0].id;
            } else {
              nextClips[targetIdx] = updatedClip;
            }
          }
        } else if (rev.filter) {
          setActiveFilter(rev.filter as FilterPreset);
        }

        setClips(nextClips);
        setActiveClipId(nextActiveClipId);

        // Apply Caption Style & Color
        if (rev.captionStyle && ['hormozi-yellow', 'karaoke-pop', 'neon-cyber', 'cinematic-minimal', 'red-marker'].includes(rev.captionStyle)) {
          setActiveCaptionStyle(rev.captionStyle as CaptionStyle);
        }
        if (rev.captionColor) {
          setCaptionColor(rev.captionColor);
        }

        // Apply Audio Ducking, BGM Volume & Genre
        if (rev.audioDucking !== undefined) {
          setAudioDuckingEnabled(Boolean(rev.audioDucking));
        }
        if (typeof rev.bgmVolume === 'number') {
          const volPercent = Math.max(0, Math.min(100, Math.round(rev.bgmVolume <= 1 ? rev.bgmVolume * 100 : rev.bgmVolume)));
          setAudioTracks(prev => prev.map(t => ({ ...t, volume: volPercent })));
          audioEngine.setBgmVolume(volPercent);
        }
        if (rev.bgmGenre) {
          setActiveBgmGenre(rev.bgmGenre);
          if (rev.bgmGenre === 'none') {
            audioEngine.stopBgm();
          } else {
            setAudioTracks(prev =>
              prev.length > 0
                ? prev.map(t => ({ ...t, genre: rev.bgmGenre }))
                : [{
                    id: `track-bgm-${Date.now()}`,
                    name: `AI BGM (${rev.bgmGenre})`,
                    genre: rev.bgmGenre,
                    volume: 35,
                    isMuted: false,
                    duckingEnabled: true,
                    duckingLevel: 0.18,
                  }]
            );
          }
        }

        // Apply Aspect Ratio / Reframe Mode
        if (rev.reframeMode) {
          if (['9:16', '16:9', '1:1', '4:5'].includes(rev.reframeMode)) {
            setActiveRatio(rev.reframeMode as AspectRatio);
          } else if (['center-speaker', 'fit-blur', 'fill-crop', 'split-podcast'].includes(rev.reframeMode)) {
            setReframeMode(rev.reframeMode as ReframeMode);
          }
        }
      }

      const explanation = data.explanation || rev?.aiNotes || 'Revisi berhasil diterapkan ke timeline.';
      showToast(`🤖 ${explanation}`);
      return explanation;
    } catch (err) {
      console.error('Failed to apply AI revision:', err);
      return 'Gagal memproses revisi AI. Silakan coba instruksi lain.';
    }
  };

  // Run Multimodal AI Auto-Edit & Auto-Subtitle for Uploaded Video
  const runAiAutoEditForUploadedFile = async (file: File, objectUrl: string) => {
    setIsAiAnalyzingUpload(true);
    showToast('🤖 AI sedang menganalisis audio & visual video Anda...');
    try {
      const media = await extractMediaForAI(file);
      const realDuration = Math.max(2, media.duration || 30);
      setSourceDuration(realDuration);

      const res = await fetch('/api/ai/process-uploaded-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          duration: realDuration,
          audioBase64: media.audioBase64,
          audioMimeType: media.audioMimeType,
          framesBase64: media.framesBase64,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        showToast(`⚠️ ${data?.error || 'Gagal menjalankan Auto-Edit AI.'}`);
        return;
      }

      const plan = data.plan;

      if (plan) {
        const aiClips: VideoClip[] = (plan.clips || []).map((c: any, idx: number) => ({
          id: `clip-ai-${Date.now()}-${idx}`,
          name: c.name || `${file.name} (${idx + 1})`,
          src: objectUrl,
          startTime: c.startTime,
          endTime: c.endTime,
          volume: 100,
          speed: c.speed || 1.0,
          filter: (c.filter || plan.recommendedFilter || 'none') as FilterPreset,
          transitionIn: (c.transitionIn || (idx === 0 ? 'flash' : 'zoom')) as TransitionType,
          transitionDuration: 0.3,
          zoomPunch: Boolean(c.zoomPunch),
          reframeMode,
          faceTrackOffset: 0,
        }));

        const nextStyle = (plan.recommendedCaptionStyle || activeCaptionStyle) as CaptionStyle;
        const aiCaptions = buildWordLevelCaptions(plan.captions || [], nextStyle, captionColor, captionFontSize, captionPositionY, captionFontFamily);

        if (plan.suggestedTitle) setProjectTitle(plan.suggestedTitle);
        if (aiClips.length > 0) {
          setClips(aiClips);
          setActiveClipId(aiClips[0].id);
          handleSeek(aiClips[0].startTime);
        }
        setCaptions(aiCaptions);
        setActiveCaptionId(null);

        if (plan.recommendedCaptionStyle) {
          setActiveCaptionStyle(plan.recommendedCaptionStyle as CaptionStyle);
        }
        if (plan.recommendedFilter) {
          setActiveFilter(plan.recommendedFilter as FilterPreset);
        }
        if (plan.recommendedBgm && plan.recommendedBgm !== 'none') {
          setActiveBgmGenre(plan.recommendedBgm);
          setAudioTracks([
            {
              id: `track-bgm-${Date.now()}`,
              name: `AI BGM (${plan.recommendedBgm})`,
              genre: plan.recommendedBgm,
              volume: 35,
              isMuted: false,
              duckingEnabled: audioDuckingEnabled,
              duckingLevel: 0.18,
            },
          ]);
        }

        audioEngine.playSFX('ding');
        showToast(`✨ ${plan.aiSummary || 'Video selesai diedit otomatis oleh AI!'}`);
      }
    } catch (err) {
      console.error('AI auto-edit failed:', err);
      showToast('⚠️ Gagal menghubungi AI. Anda tetap dapat mengedit manual di timeline.');
    } finally {
      setIsAiAnalyzingUpload(false);
    }
  };

  // Re-trigger AI Auto-Edit from InspectorPanel
  const handleAutoEditCurrentVideo = async () => {
    if (uploadedFileRef.current) {
      pushHistory('Auto-Edit & Subtitle AI ulang');
      await runAiAutoEditForUploadedFile(uploadedFileRef.current, videoSrc);
    } else {
      await handleApplyAiRevision('Bagi video jadi 3 bagian dinamis dengan filter cinematic, transisi flash, dan audio ducking');
    }
  };

  // Dedicated Auto Caption: Read current video audio & visual frames into subtitles
  const handleGenerateAutoCaptions = async (
    language: 'auto' | 'id' | 'en' = 'auto'
  ): Promise<{ ok: boolean; message: string }> => {
    if (clips.length === 0) {
      return { ok: false, message: 'Tambahkan klip video ke timeline terlebih dahulu.' };
    }

    const startTime = Math.min(...clips.map(c => c.startTime));
    const endTime = Math.max(...clips.map(c => c.endTime));
    const targetSrc = activeClip?.src || videoSrc;

    setIsAutoCaptioning(true);
    showToast('🎙️ AI sedang membaca audio & adegan video untuk Auto Caption...');

    try {
      const media = await extractMediaForAutoCaption(
        uploadedFileRef.current,
        targetSrc,
        startTime,
        endTime
      );

      if (!media.audioBase64 || !media.audioMimeType) {
        const msg =
          media.extractionError ||
          'Track audio tidak ditemukan pada video ini. Pastikan video memiliki suara ucapan yang jelas.';
        showToast(`⚠️ ${msg}`);
        return { ok: false, message: msg };
      }

      const res = await fetch('/api/ai/auto-caption', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: projectTitle,
          startTime,
          endTime,
          language,
          audioBase64: media.audioBase64,
          audioMimeType: media.audioMimeType,
          framesBase64: media.framesBase64,
        }),
      });

      const rawText = await res.text();
      let data: any = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        // Non-JSON HTML/proxy error
      }

      if (!res.ok) {
        const msg =
          res.status === 413
            ? 'Ukuran audio/video melebihi batas unggahan server. Coba potong klip lebih pendek.'
            : data?.error || `Gagal membuat Auto Caption (HTTP ${res.status}). Silakan coba lagi.`;
        showToast(`⚠️ ${msg}`);
        return { ok: false, message: msg };
      }

      const generated = buildWordLevelCaptions(
        data.captions || [],
        activeCaptionStyle,
        captionColor,
        captionFontSize,
        captionPositionY,
        captionFontFamily
      );

      if (generated.length === 0) {
        const msg = 'AI tidak menemukan segmen subtitle pada klip ini.';
        showToast(`⚠️ ${msg}`);
        return { ok: false, message: msg };
      }

      pushHistory('Auto Caption AI dari video');
      setCaptions(generated);
      setActiveCaptionId(generated[0].id);
      audioEngine.playSFX('ding');

      const summaryMsg = `${data.transcriptSummary || `Berhasil membuat ${generated.length} baris subtitle otomatis.`}`;
      showToast(`🎙️ ${summaryMsg}`);
      return { ok: true, message: summaryMsg };
    } catch (err: any) {
      const msg = err?.message || 'Terjadi kesalahan saat membaca video untuk Auto Caption.';
      showToast(`⚠️ ${msg}`);
      return { ok: false, message: msg };
    } finally {
      setIsAutoCaptioning(false);
    }
  };

  // Select Highlight from AI Finder
  const handleSelectHighlight = (sample: SampleVideoOption, highlight: HighlightClip) => {
    pushHistory('Ganti klip highlight');
    uploadedFileRef.current = null;
    setVideoSrc(sample.videoUrl);
    setSourceDuration(sample.duration);
    setProjectTitle(highlight.title);
    setCaptions(sample.captions);

    const newClip: VideoClip = {
      id: `clip-${Date.now()}`,
      name: highlight.title,
      src: sample.videoUrl,
      startTime: highlight.startTime,
      endTime: highlight.endTime,
      volume: 100,
      speed: 1.0,
      filter: 'none',
      transitionIn: 'flash',
      transitionDuration: 0.3,
      zoomPunch: false,
      reframeMode: highlight.autoCropReframe || 'center-speaker',
      faceTrackOffset: 0,
    };

    setClips([newClip]);
    setActiveClipId(newClip.id);
    setActiveCaptionId(null);
    if (audioTracks.length === 0) {
      setAudioTracks([
        {
          id: `track-bgm-${Date.now()}`,
          name: 'Highlight BGM Loop',
          genre: highlight.recommendedBgm || 'energetic-phonk',
          volume: 40,
          isMuted: false,
          duckingEnabled: true,
          duckingLevel: 0.18,
        },
      ]);
    }
    setActiveCaptionStyle(highlight.captionStyle || 'hormozi-yellow');
    setActiveBgmGenre(highlight.recommendedBgm || 'energetic-phonk');
    setReframeMode(highlight.autoCropReframe || 'center-speaker');
    handleSeek(highlight.startTime);
    audioEngine.playSFX('ding');
  };

  const getAudioDuration = (file: File): Promise<number> =>
    new Promise((resolve) => {
      const audio = document.createElement('audio');
      audio.preload = 'metadata';
      const url = URL.createObjectURL(file);
      const timer = window.setTimeout(() => {
        URL.revokeObjectURL(url);
        resolve(30);
      }, 2500);
      audio.onloadedmetadata = () => {
        window.clearTimeout(timer);
        const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 30;
        URL.revokeObjectURL(url);
        resolve(dur);
      };
      audio.onerror = () => {
        window.clearTimeout(timer);
        URL.revokeObjectURL(url);
        resolve(30);
      };
      audio.src = url;
    });

  // Upload Custom Audio / Music from Device -> Load onto Timeline & Audio Library
  const handleUploadCustomAudio = async (file: File) => {
    pushHistory(`Import musik "${file.name}"`);
    const objectUrl = URL.createObjectURL(file);
    const realDuration = Math.max(1, Number((await getAudioDuration(file)).toFixed(2)));
    const newItem = {
      id: `aud-${Date.now()}`,
      name: file.name,
      duration: realDuration,
      src: objectUrl,
    };

    setImportedAudios((prev) => {
      const exists = prev.some((a) => a.name === file.name && Math.abs(a.duration - realDuration) < 0.2);
      if (exists) return prev;
      return [newItem, ...prev];
    });

    const newTrack: AudioTrack = {
      id: `track-audio-${Date.now()}`,
      name: file.name,
      genre: 'custom',
      src: objectUrl,
      duration: realDuration,
      volume: 65,
      isMuted: false,
      duckingEnabled: audioDuckingEnabled,
      duckingLevel: 0.22,
    };

    setAudioTracks([newTrack]);
    setActiveBgmGenre('custom');
    if (isPlaying) {
      audioEngine.playCustomTrack(objectUrl, currentTime, 65, true);
    } else {
      audioEngine.playCustomTrack(objectUrl, 0, 65, false);
    }
    audioEngine.playSFX('pop');
    showToast(`Musik "${file.name}" (${realDuration.toFixed(1)}d) ditambahkan ke timeline.`);
  };

  // Apply previously imported device music to Timeline
  const handleSelectImportedAudio = (aud: { id: string; name: string; duration: number; src: string }) => {
    pushHistory(`Gunakan musik "${aud.name}"`);
    const newTrack: AudioTrack = {
      id: `track-audio-${Date.now()}`,
      name: aud.name,
      genre: 'custom',
      src: aud.src,
      duration: aud.duration,
      volume: 65,
      isMuted: false,
      duckingEnabled: audioDuckingEnabled,
      duckingLevel: 0.22,
    };
    setAudioTracks([newTrack]);
    setActiveBgmGenre('custom');
    if (isPlaying) {
      audioEngine.playCustomTrack(aud.src, currentTime, 65, true);
    }
    audioEngine.playSFX('pop');
    showToast(`Musik "${aud.name}" diterapkan ke timeline.`);
  };

  const handleSelectBgmPreset = (genre: any) => {
    if (genre === 'none') {
      setAudioTracks((prev) => prev.filter((t) => t.genre !== 'custom'));
      return;
    }
    setAudioTracks([
      {
        id: `track-bgm-${Date.now()}`,
        name: `BGM (${genre})`,
        genre,
        volume: 40,
        isMuted: false,
        duckingEnabled: audioDuckingEnabled,
        duckingLevel: 0.18,
      },
    ]);
  };

  // Upload Custom Video -> Load cleanly with real duration & zero forced subtitles
  const handleUploadCustomVideo = async (file: File) => {
    if (
      file.type.startsWith('audio/') ||
      /\.(mp3|wav|m4a|aac|ogg|flac|opus)$/i.test(file.name)
    ) {
      await handleUploadCustomAudio(file);
      return;
    }

    pushHistory('Unggah video kustom');
    uploadedFileRef.current = file;
    const objectUrl = URL.createObjectURL(file);
    const realDuration = Math.max(1, Number((await getVideoDuration(file)).toFixed(2)));

    setImportedVideos((prev) => {
      const exists = prev.some((v) => v.name === file.name && Math.abs(v.duration - realDuration) < 0.2);
      if (exists) return prev;
      return [{ name: file.name, duration: realDuration, src: objectUrl }, ...prev];
    });

    setVideoSrc(objectUrl);
    setSourceDuration(realDuration);
    setProjectTitle(file.name.replace(/\.[^/.]+$/, ''));
    setCaptions([]); // Keep subtitle track clean unless user runs Auto Caption

    const initialClip: VideoClip = {
      id: `clip-custom-${Date.now()}`,
      name: file.name,
      src: objectUrl,
      startTime: 0,
      endTime: realDuration,
      volume: 100,
      speed: 1.0,
      filter: 'none',
      transitionIn: 'none',
      transitionDuration: 0.3,
      zoomPunch: false,
      reframeMode,
      faceTrackOffset: 0,
    };

    setClips([initialClip]);
    setActiveClipId(initialClip.id);
    setActiveCaptionId(null);
    handleSeek(0);
    audioEngine.playSFX('pop');
    showToast(`Footage "${file.name}" (${realDuration.toFixed(1)}d) dimuat ke timeline.`);
  };

  // Add Video or Photo as an Overlay Clip stacked above Main Video
  const handleAddOverlayFromAsset = useCallback((asset: {
    name: string;
    src: string;
    mediaType: 'video' | 'image';
    duration: number;
  }) => {
    pushHistory(`Tambah overlay "${asset.name}"`);
    const start = Number(Math.max(0, currentTime).toFixed(2));
    const desiredDur = asset.mediaType === 'image' ? 5 : Math.max(1, asset.duration || 5);
    const maxMainDur = totalClipDuration > 0 ? Math.max(totalClipDuration, start + desiredDur) : start + desiredDur;
    const end = Number(Math.min(maxMainDur, start + desiredDur).toFixed(2));

    const newOverlay: VideoOverlayClip = {
      id: `overlay-${Date.now()}`,
      name: asset.name,
      mediaType: asset.mediaType,
      src: asset.src,
      duration: desiredDur,
      startTime: start,
      endTime: Math.max(start + 0.5, end),
      sourceStart: 0,
      x: 50,
      y: 42,
      scale: 46,
      opacity: 100,
      borderRadius: 8,
      volume: 100,
      isMuted: false,
      isHidden: false,
    };

    setOverlays((prev) => [...prev, newOverlay]);
    setActiveOverlayId(newOverlay.id);
    setActiveClipId(null);
    setActiveCaptionId(null);
    audioEngine.playSFX('pop');
    showToast(`Overlay "${asset.name}" ditambahkan di track atas (${start.toFixed(1)}s).`);
  }, [currentTime, totalClipDuration, pushHistory, showToast]);

  const handleUploadOverlayFile = async (file: File) => {
    if (
      file.type.startsWith('audio/') ||
      /\.(mp3|wav|m4a|aac|ogg|flac|opus)$/i.test(file.name)
    ) {
      await handleUploadCustomAudio(file);
      return;
    }

    const isImg =
      file.type.startsWith('image/') ||
      /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name);
    const objectUrl = URL.createObjectURL(file);

    if (isImg) {
      setImportedImages((prev) => [
        { id: `img-${Date.now()}`, name: file.name, src: objectUrl },
        ...prev,
      ]);
      handleAddOverlayFromAsset({
        name: file.name,
        src: objectUrl,
        mediaType: 'image',
        duration: 5,
      });
    } else {
      const realDuration = Math.max(1, Number((await getVideoDuration(file)).toFixed(2)));
      setImportedVideos((prev) => {
        const exists = prev.some((v) => v.name === file.name && Math.abs(v.duration - realDuration) < 0.2);
        if (exists) return prev;
        return [{ name: file.name, duration: realDuration, src: objectUrl }, ...prev];
      });
      handleAddOverlayFromAsset({
        name: file.name,
        src: objectUrl,
        mediaType: 'video',
        duration: realDuration,
      });
    }
  };

  // Batch / Folder Import for Media Bin (Videos, Photos, Audio)
  const handleImportMediaFiles = async (files: FileList | File[]) => {
    const allFiles = Array.from(files);
    if (allFiles.length === 0) return;

    const isAudio = (f: File) =>
      f.type.startsWith('audio/') ||
      /\.(mp3|wav|m4a|aac|ogg|flac|opus)$/i.test(f.name);
    const isImage = (f: File) =>
      f.type.startsWith('image/') ||
      /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name);
    const isVideo = (f: File) =>
      f.type.startsWith('video/') ||
      /\.(mp4|mov|webm|mkv|avi|m4v|3gp|mpeg|mpg)$/i.test(f.name);

    const mediaFiles = allFiles.filter((f) => isVideo(f) || isImage(f) || isAudio(f));
    if (mediaFiles.length === 0) {
      showToast('Tidak ditemukan file video, foto, atau audio di folder tersebut.');
      return;
    }

    // Preserve single-file direct behavior when importing a single file
    const firstRelativePath = (mediaFiles[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '';
    const fromFolder = firstRelativePath.includes('/');
    if (mediaFiles.length === 1 && !fromFolder) {
      const single = mediaFiles[0];
      if (isAudio(single)) {
        await handleUploadCustomAudio(single);
      } else if (isImage(single)) {
        await handleUploadOverlayFile(single);
      } else {
        await handleUploadCustomVideo(single);
      }
      return;
    }

    const folderName = fromFolder ? firstRelativePath.split('/')[0] : '';
    const videoFiles = mediaFiles.filter(isVideo);
    const imageFiles = mediaFiles.filter(isImage);
    const audioFiles = mediaFiles.filter(isAudio);

    const [loadedVideos, loadedAudios] = await Promise.all([
      Promise.all(
        videoFiles.map(async (file) => {
          const src = URL.createObjectURL(file);
          const duration = Math.max(1, Number((await getVideoDuration(file)).toFixed(2)));
          return { file, name: file.name, duration, src };
        })
      ),
      Promise.all(
        audioFiles.map(async (file, idx) => {
          const src = URL.createObjectURL(file);
          const duration = Math.max(1, Number((await getAudioDuration(file)).toFixed(2)));
          return { id: `aud-${Date.now()}-${idx}`, name: file.name, duration, src };
        })
      ),
    ]);

    const loadedImages = imageFiles.map((file, idx) => ({
      id: `img-${Date.now()}-${idx}`,
      name: file.name,
      src: URL.createObjectURL(file),
    }));

    if (loadedVideos.length > 0) {
      setImportedVideos((prev) => {
        const next = [...prev];
        for (const v of loadedVideos) {
          const exists = next.some(
            (existing) => existing.name === v.name && Math.abs(existing.duration - v.duration) < 0.2
          );
          if (!exists) {
            next.unshift({ name: v.name, duration: v.duration, src: v.src });
          }
        }
        return next;
      });

      // Auto-load the first video onto timeline only if timeline is empty
      if (clips.length === 0) {
        const first = loadedVideos[0];
        pushHistory(`Import folder "${folderName || first.name}"`);
        uploadedFileRef.current = first.file;
        setVideoSrc(first.src);
        setSourceDuration(first.duration);
        setProjectTitle(folderName || first.name.replace(/\.[^/.]+$/, ''));
        setCaptions([]);

        const initialClip: VideoClip = {
          id: `clip-custom-${Date.now()}`,
          name: first.name,
          src: first.src,
          startTime: 0,
          endTime: first.duration,
          volume: 100,
          speed: 1.0,
          filter: 'none',
          transitionIn: 'none',
          transitionDuration: 0.3,
          zoomPunch: false,
          reframeMode,
          faceTrackOffset: 0,
        };
        setClips([initialClip]);
        setActiveClipId(initialClip.id);
        setActiveCaptionId(null);
        handleSeek(0);
      }
    }

    if (loadedImages.length > 0) {
      setImportedImages((prev) => {
        const next = [...prev];
        for (const img of loadedImages) {
          if (!next.some((existing) => existing.name === img.name)) {
            next.unshift(img);
          }
        }
        return next;
      });
    }

    if (loadedAudios.length > 0) {
      setImportedAudios((prev) => {
        const next = [...prev];
        for (const aud of loadedAudios) {
          const exists = next.some(
            (existing) => existing.name === aud.name && Math.abs(existing.duration - aud.duration) < 0.2
          );
          if (!exists) {
            next.unshift(aud);
          }
        }
        return next;
      });
    }

    audioEngine.playSFX('pop');
    const summaryParts: string[] = [];
    if (loadedVideos.length > 0) summaryParts.push(`${loadedVideos.length} video`);
    if (loadedImages.length > 0) summaryParts.push(`${loadedImages.length} foto`);
    if (loadedAudios.length > 0) summaryParts.push(`${loadedAudios.length} audio`);
    const prefix = folderName ? `Folder "${folderName}"` : `${mediaFiles.length} file`;
    showToast(`${prefix} diimpor: ${summaryParts.join(', ')}.`);
  };

  // Load previously imported video from Left Assets Bin onto Timeline
  const handleSelectImportedVideo = (src: string, name: string, duration: number) => {
    pushHistory(`Muat aset "${name}"`);
    setVideoSrc(src);
    setSourceDuration(duration);
    setProjectTitle(name.replace(/\.[^/.]+$/, ''));

    const clip: VideoClip = {
      id: `clip-asset-${Date.now()}`,
      name,
      src,
      startTime: 0,
      endTime: duration,
      volume: 100,
      speed: 1.0,
      filter: 'none',
      transitionIn: 'none',
      transitionDuration: 0.3,
      zoomPunch: false,
      reframeMode,
      faceTrackOffset: 0,
    };

    setClips([clip]);
    setActiveClipId(clip.id);
    setActiveOverlayId(null);
    setActiveCaptionId(null);
    handleSeek(0);
    audioEngine.playSFX('pop');
  };

  return (
    <div className="h-screen w-screen bg-[#0b0b0c] text-zinc-100 flex flex-col overflow-hidden p-1.5 gap-1.5 font-sans select-none">
      {/* Top Minimal CapCut Header */}
      <Navbar
        title={projectTitle}
        setTitle={setProjectTitle}
        activeRatio={activeRatio}
        setActiveRatio={setActiveRatio}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenHighlightFinder={() => setIsHighlightFinderOpen(true)}
        onOpenUpload={() => setIsHighlightFinderOpen(true)}
        onOpenExport={() => setIsExportModalOpen(true)}
        onOpenDesktopInstall={() => setIsDesktopModalOpen(true)}
        audioDuckingEnabled={audioDuckingEnabled}
        onToggleAudioDucking={() => setAudioDuckingEnabled(!audioDuckingEnabled)}
        activeTab={inspectorTab}
        setActiveTab={setInspectorTab}
      />

      {/* Upper 3-Pane Studio Workspace: Left Assets/Rail + Center Player + Right Properties */}
      <div className="flex-1 min-h-0 flex gap-1.5 overflow-hidden">
        <LeftAssetPanel
          activeRail={leftRailTab}
          setActiveRail={setLeftRailTab}
          activeClip={activeClip}
          currentTime={currentTime}
          importedVideos={importedVideos}
          importedImages={importedImages}
          importedAudios={importedAudios}
          audioTracks={audioTracks}
          onUploadFile={handleUploadCustomVideo}
          onUploadFiles={handleImportMediaFiles}
          onUploadAudioFile={handleUploadCustomAudio}
          onUploadOverlayFile={handleUploadOverlayFile}
          onAddOverlayFromAsset={handleAddOverlayFromAsset}
          onSelectImportedVideo={handleSelectImportedVideo}
          onSelectImportedAudio={handleSelectImportedAudio}
          onSelectBgmPreset={handleSelectBgmPreset}
          captions={captions}
          activeCaptionId={activeCaptionId}
          onAddManualCaption={handleAddManualCaption}
          onSelectCaption={(id) => {
            setActiveCaptionId(id);
            setActiveClipId(null);
            setActiveOverlayId(null);
            const target = captions.find((c) => c.id === id);
            if (target) handleSeek(target.start);
          }}
          onUpdateCaptionText={handleUpdateCaptionText}
          onDeleteCaption={handleDeleteCaption}
          activeCaptionStyle={activeCaptionStyle}
          setActiveCaptionStyle={setActiveCaptionStyle}
          captionFontFamily={captionFontFamily}
          onChangeCaptionFontFamily={handleChangeCaptionFontFamily}
          localFonts={localFonts}
          onImportFontFile={handleImportFontFile}
          onImportFontFiles={handleImportFontFiles}
          captionColor={captionColor}
          setCaptionColor={setCaptionColor}
          captionFontSize={captionFontSize}
          onUpdateCaptionFontSize={handleUpdateCaptionFontSize}
          captionPositionY={captionPositionY}
          onUpdateCaptionPosition={(y) => handleUpdateCaptionPosition(y)}
          activeFilter={activeFilter}
          setActiveFilter={(f) => {
            setActiveFilter(f);
            if (activeClip) handleUpdateClip(activeClip.id, { filter: f });
          }}
          activeTransition={activeTransition}
          setActiveTransition={(tr) => {
            if (activeClip) handleChangeTransition(activeClip.id, tr);
            else setActiveTransition(tr);
          }}
          aspectRatio={activeRatio}
          setAspectRatio={setActiveRatio}
          reframeMode={reframeMode}
          setReframeMode={setReframeMode}
          audioDuckingEnabled={audioDuckingEnabled}
          setAudioDuckingEnabled={setAudioDuckingEnabled}
          activeBgmGenre={activeBgmGenre}
          setActiveBgmGenre={setActiveBgmGenre}
          onGenerateAutoCaptions={handleGenerateAutoCaptions}
          isAutoCaptioning={isAutoCaptioning}
          onApplyAiRevision={handleApplyAiRevision}
          onAutoEditCurrentVideo={handleAutoEditCurrentVideo}
          isAiAnalyzingUpload={isAiAnalyzingUpload}
        />

        <VideoCanvas
          videoRef={videoRef}
          videoSrc={videoSrc}
          activeClip={activeClip}
          captions={captions}
          overlays={overlays}
          activeOverlayId={activeOverlayId}
          currentTime={currentTime}
          totalDuration={totalClipDuration}
          isPlaying={isPlaying}
          onTogglePlay={handleTogglePlay}
          aspectRatio={activeRatio}
          onChangeAspectRatio={setActiveRatio}
          reframeMode={reframeMode}
          activeFilter={activeFilter}
          activeCaptionStyle={activeCaptionStyle}
          captionFontFamily={captionFontFamily}
          captionColor={captionColor}
          onUpdateCaptionPosition={(capId, y) => handleUpdateCaptionPosition(capId, y)}
          onSelectOverlay={(id) => {
            setActiveOverlayId(id);
            setActiveClipId(null);
            setActiveCaptionId(null);
          }}
          onUpdateOverlay={handleUpdateOverlay}
        />

        <InspectorPanel
          activeClip={inspectorSelectedClip}
          activeCaptionId={activeCaptionId}
          activeOverlayId={activeOverlayId}
          captions={captions}
          overlays={overlays}
          activeCaptionStyle={activeCaptionStyle}
          setActiveCaptionStyle={setActiveCaptionStyle}
          captionFontFamily={captionFontFamily}
          onChangeCaptionFontFamily={handleChangeCaptionFontFamily}
          localFonts={localFonts}
          onImportFontFile={handleImportFontFile}
          captionColor={captionColor}
          setCaptionColor={setCaptionColor}
          captionFontSize={captionFontSize}
          captionPositionY={captionPositionY}
          activeFilter={activeFilter}
          setActiveFilter={setActiveFilter}
          activeTransition={activeTransition}
          setActiveTransition={(tr) => {
            if (activeClip) handleChangeTransition(activeClip.id, tr);
            else setActiveTransition(tr);
          }}
          aspectRatio={activeRatio}
          setAspectRatio={setActiveRatio}
          reframeMode={reframeMode}
          setReframeMode={setReframeMode}
          onUpdateClip={handleUpdateClip}
          onChangeSpeed={handleChangeSpeed}
          onDeleteClip={handleDeleteClip}
          onDeleteCaption={handleDeleteCaption}
          onUpdateOverlay={handleUpdateOverlay}
          onDeleteOverlay={handleDeleteOverlay}
          onUpdateCaptionText={handleUpdateCaptionText}
          onUpdateCaptionFontSize={handleUpdateCaptionFontSize}
          onUpdateCaptionPosition={(y) => handleUpdateCaptionPosition(y)}
        />
      </div>

      {/* Bottom Full-Width CapCut Timeline */}
      <Timeline
        clips={clips}
        overlays={overlays}
        captions={captions}
        audioTracks={audioTracks}
        currentTime={currentTime}
        totalDuration={totalClipDuration}
        isPlaying={isPlaying}
        activeClipId={activeClipId}
        activeOverlayId={activeOverlayId}
        activeCaptionId={activeCaptionId}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onSeek={handleSeek}
        onTogglePlay={handleTogglePlay}
        onSelectClip={(id) => {
          setActiveClipId(id);
          setActiveOverlayId(null);
          setActiveCaptionId(null);
        }}
        onSelectOverlay={(id) => {
          setActiveOverlayId(id);
          setActiveClipId(null);
          setActiveCaptionId(null);
        }}
        onSelectCaption={(id) => {
          setActiveCaptionId(id);
          setActiveClipId(null);
          setActiveOverlayId(null);
        }}
        onSplitClip={handleSplitClip}
        onDeleteClip={handleDeleteClip}
        onDeleteOverlay={handleDeleteOverlay}
        onDeleteCaption={handleDeleteCaption}
        onDeleteAudioTrack={handleDeleteAudioTrack}
        onClearTimeline={handleClearTimeline}
        onDuplicateClip={handleDuplicateClip}
        onChangeSpeed={handleChangeSpeed}
        onTrimStart={() => pushHistory('Trim atau geser klip')}
        onTrimClip={handleTrimClip}
        onUpdateOverlay={handleUpdateOverlay}
        onToggleOverlayTrackMute={handleToggleOverlayTrackMute}
        onToggleOverlayTrackHidden={handleToggleOverlayTrackHidden}
        onDropOverlayFile={handleUploadOverlayFile}
        onChangeTransition={handleChangeTransition}
        onToggleTrackMute={handleToggleTrackMute}
        onChangeTrackVolume={handleChangeTrackVolume}
        onDropFile={handleUploadCustomVideo}
      />

      {/* Action Feedback Toast */}
      {actionToast && (
        <div className="fixed bottom-64 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-lg bg-[#1e1e22]/95 border border-[#34343c] text-xs font-medium text-zinc-100 shadow-xl backdrop-blur-md pointer-events-none">
          {actionToast}
        </div>
      )}

      {/* AI Highlight & Source Video Modal */}
      <AIHighlightFinder
        isOpen={isHighlightFinderOpen}
        onClose={() => setIsHighlightFinderOpen(false)}
        onSelectHighlight={handleSelectHighlight}
        onUploadCustomVideo={handleUploadCustomVideo}
        editedVideo={{
          projectTitle,
          clips,
          captions,
          totalDuration: totalClipDuration,
          aspectRatio: activeRatio,
          reframeMode,
          activeCaptionStyle,
          activeFilter,
          activeTransition,
          audioDuckingEnabled,
          activeBgmGenre,
        }}
      />

      {/* Video Export & Download Dialog */}
      <ExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        videoTitle={projectTitle}
        duration={totalClipDuration}
        aspectRatio={activeRatio}
        clips={clips}
        captions={captions}
        overlays={overlays}
        audioTracks={audioTracks}
        audioDuckingEnabled={audioDuckingEnabled}
        reframeMode={reframeMode}
        activeFilter={activeFilter}
        activeCaptionStyle={activeCaptionStyle}
        captionFontFamily={captionFontFamily}
        captionColor={captionColor}
      />

      {/* Windows Desktop Install Dialog */}
      <DesktopInstallModal
        isOpen={isDesktopModalOpen}
        onClose={() => setIsDesktopModalOpen(false)}
      />
    </div>
  );
}
