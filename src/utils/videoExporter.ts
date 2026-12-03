import {
  AspectRatio,
  AudioTrack,
  CaptionSegment,
  CaptionStyle,
  FilterPreset,
  ReframeMode,
  VideoClip,
  VideoOverlayClip,
} from '../types/editor';
import { formatCanvasFont } from './localFonts';

export interface ExportVideoOptions {
  clips: VideoClip[];
  captions: CaptionSegment[];
  overlays?: VideoOverlayClip[];
  audioTracks?: AudioTrack[];
  audioDuckingEnabled?: boolean;
  aspectRatio: AspectRatio;
  reframeMode: ReframeMode;
  activeFilter: FilterPreset;
  activeCaptionStyle: CaptionStyle;
  captionFontFamily?: string;
  captionColor: string;
  resolution: '720p' | '1080p' | '4k';
  fps: 30 | 60;
  burnCaptions: boolean;
  onProgress: (percent: number, currentFrame: number) => void;
  signal?: AbortSignal;
}

export interface ExportVideoResult {
  blob: Blob;
  mimeType: string;
  extension: 'mp4' | 'webm';
}

function getTargetDimensions(aspectRatio: AspectRatio, resolution: '720p' | '1080p' | '4k'): { width: number; height: number } {
  const shortSide = resolution === '4k' ? 1440 : resolution === '1080p' ? 1080 : 720;
  switch (aspectRatio) {
    case '9:16':
      return { width: shortSide, height: Math.round((shortSide * 16) / 9) };
    case '1:1':
      return { width: shortSide, height: shortSide };
    case '4:5':
      return { width: shortSide, height: Math.round((shortSide * 5) / 4) };
    case '16:9':
    default:
      return { width: Math.round((shortSide * 16) / 9), height: shortSide };
  }
}

function getPreviewBaseWidth(aspectRatio: AspectRatio): number {
  switch (aspectRatio) {
    case '9:16':
      return 330;
    case '1:1':
      return 420;
    case '4:5':
      return 360;
    case '16:9':
    default:
      return 760;
  }
}

function getFilterCss(preset: FilterPreset): string {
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
}

function selectRecorderMimeType(): { mimeType: string; extension: 'mp4' | 'webm' } {
  const candidates: Array<{ mimeType: string; extension: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1,mp4a', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];

  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: '', extension: 'webm' };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawVideoFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  width: number,
  height: number,
  aspectRatio: AspectRatio,
  reframeMode: ReframeMode,
  filterCss: string,
  zoomPunch: boolean
) {
  const vw = video.videoWidth || width;
  const vh = video.videoHeight || height;
  if (!vw || !vh) return;

  ctx.save();
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);

  const scaleFactor = zoomPunch ? 1.06 : 1.0;

  if (aspectRatio === '9:16' && reframeMode === 'fit-blur') {
    // Draw blurred cover background
    ctx.save();
    ctx.filter = `blur(24px) brightness(0.55)${filterCss !== 'none' ? ` ${filterCss}` : ''}`;
    const bgScale = Math.max(width / vw, height / vh) * 1.15;
    const bw = vw * bgScale;
    const bh = vh * bgScale;
    ctx.drawImage(video, (width - bw) / 2, (height - bh) / 2, bw, bh);
    ctx.restore();

    // Draw sharp contained foreground
    ctx.filter = filterCss;
    const fgScale = Math.min(width / vw, height / vh) * scaleFactor;
    const fw = vw * fgScale;
    const fh = vh * fgScale;
    ctx.drawImage(video, (width - fw) / 2, (height - fh) / 2, fw, fh);
  } else if (aspectRatio === '9:16') {
    // Cover crop
    ctx.filter = filterCss;
    const scale = Math.max(width / vw, height / vh) * scaleFactor;
    const dw = vw * scale;
    const dh = vh * scale;
    ctx.drawImage(video, (width - dw) / 2, (height - dh) / 2, dw, dh);
  } else {
    // Contain fit
    ctx.filter = filterCss;
    const scale = Math.min(width / vw, height / vh) * scaleFactor;
    const dw = vw * scale;
    const dh = vh * scale;
    ctx.drawImage(video, (width - dw) / 2, (height - dh) / 2, dw, dh);
  }

  ctx.restore();
}

function drawCaptionOverlay(
  ctx: CanvasRenderingContext2D,
  caption: CaptionSegment,
  currentTime: number,
  width: number,
  height: number,
  aspectRatio: AspectRatio,
  style: CaptionStyle,
  captionColor: string,
  defaultFontFamily?: string
) {
  const scaleRatio = width / getPreviewBaseWidth(aspectRatio);
  const fontSize = Math.max(18, Math.round((caption.fontSize || 18) * scaleRatio));
  const yCenter = ((caption.positionY || 75) / 100) * height;
  const maxLineWidth = width * 0.86;
  const resolvedFont = formatCanvasFont(caption.fontFamily || defaultFontFamily);

  ctx.save();
  ctx.font = `${style === 'cinematic-minimal' ? '600' : '900'} ${fontSize}px ${resolvedFont}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  if (style === 'cinematic-minimal') {
    const text = caption.text;
    const metrics = ctx.measureText(text);
    const padX = fontSize * 0.8;
    const padY = fontSize * 0.45;
    const boxW = Math.min(maxLineWidth, metrics.width + padX * 2);
    const boxH = fontSize + padY * 2;
    const boxX = (width - boxW) / 2;
    const boxY = yCenter - boxH / 2;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, boxH / 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.fillText(text, width / 2, yCenter, maxLineWidth - padX);
    ctx.restore();
    return;
  }

  const isUpper = style === 'hormozi-yellow' || style === 'neon-cyber';
  const words = caption.words.map((w) => ({
    ...w,
    label: isUpper ? w.word.toUpperCase() : w.word,
  }));

  const spaceW = fontSize * 0.34;
  const padX = fontSize * 0.22;
  const padY = fontSize * 0.14;
  const lineH = fontSize * 1.38;

  // Wrap words into lines
  const lines: Array<Array<typeof words[number] & { w: number }>> = [];
  let currentLine: Array<typeof words[number] & { w: number }> = [];
  let currentW = 0;

  for (const w of words) {
    const measured = ctx.measureText(w.label).width + padX * 2;
    if (currentLine.length > 0 && currentW + spaceW + measured > maxLineWidth) {
      lines.push(currentLine);
      currentLine = [{ ...w, w: measured }];
      currentW = measured;
    } else {
      currentW += (currentLine.length > 0 ? spaceW : 0) + measured;
      currentLine.push({ ...w, w: measured });
    }
  }
  if (currentLine.length > 0) {
    lines.push(currentLine);
  }

  const totalH = lines.length * lineH;
  const startY = yCenter - totalH / 2 + lineH / 2;

  lines.forEach((line, lIdx) => {
    const lineTotalW = line.reduce((acc, item, idx) => acc + item.w + (idx > 0 ? spaceW : 0), 0);
    let cursorX = (width - lineTotalW) / 2;
    const lineY = startY + lIdx * lineH;

    line.forEach((item) => {
      const isActive = currentTime >= item.start && currentTime <= item.end;
      const isPast = currentTime > item.end;

      if (style === 'hormozi-yellow' && isActive) {
        ctx.fillStyle = captionColor || '#FFDE00';
        drawRoundedRect(ctx, cursorX, lineY - fontSize * 0.62, item.w, fontSize * 1.24, fontSize * 0.18);
        ctx.fill();
        ctx.fillStyle = '#000000';
        ctx.fillText(item.label, cursorX + padX, lineY);
      } else if (style === 'red-marker' && isActive) {
        ctx.fillStyle = '#DC2626';
        drawRoundedRect(ctx, cursorX, lineY - fontSize * 0.62, item.w, fontSize * 1.24, fontSize * 0.18);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(item.label, cursorX + padX, lineY);
      } else {
        let textColor = '#FFFFFF';
        if (style === 'karaoke-pop') {
          textColor = isActive ? '#FDE047' : isPast ? '#FFFFFF' : 'rgba(255,255,255,0.65)';
        } else if (style === 'neon-cyber') {
          textColor = isActive ? '#F472B6' : '#67E8F9';
        }

        ctx.lineWidth = Math.max(2, Math.round(fontSize * 0.12));
        ctx.strokeStyle = 'rgba(0,0,0,0.92)';
        ctx.strokeText(item.label, cursorX + padX, lineY);
        ctx.fillStyle = textColor;
        ctx.fillText(item.label, cursorX + padX, lineY);
      }

      cursorX += item.w + spaceW;
    });
  });

  ctx.restore();
}

export async function exportEditedVideo(options: ExportVideoOptions): Promise<ExportVideoResult> {
  const {
    clips,
    captions,
    overlays = [],
    audioTracks = [],
    audioDuckingEnabled = true,
    aspectRatio,
    reframeMode,
    activeFilter,
    activeCaptionStyle,
    captionFontFamily = '',
    captionColor,
    resolution,
    fps,
    burnCaptions,
    onProgress,
    signal,
  } = options;

  if (!clips || clips.length === 0) {
    throw new Error('Tidak ada klip video di timeline untuk diekspor.');
  }
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Browser Anda belum mendukung perekaman video (MediaRecorder). Gunakan Chrome atau Edge versi terbaru.');
  }

  const { width, height } = getTargetDimensions(aspectRatio, resolution);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Gagal membuat kanvas render video.');
  }

  const totalEffectiveDuration = clips.reduce(
    (acc, c) => acc + Math.max(0.2, (c.endTime - c.startTime) / (c.speed || 1)),
    0
  );
  const totalEstimatedFrames = Math.max(1, Math.round(totalEffectiveDuration * fps));

  const video = document.createElement('video');
  video.playsInline = true;
  video.crossOrigin = 'anonymous';
  video.preload = 'auto';

  // Preload active non-hidden overlay media elements
  const visibleOverlays = overlays.filter((o) => !o.isHidden);
  type LoadedOverlayMedia =
    | { type: 'image'; el: HTMLImageElement; overlay: VideoOverlayClip }
    | { type: 'video'; el: HTMLVideoElement; overlay: VideoOverlayClip };
  const overlayMediaMap = new Map<string, LoadedOverlayMedia>();

  for (const ov of visibleOverlays) {
    if (ov.mediaType === 'image') {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve) => {
        const t = window.setTimeout(() => resolve(), 5000);
        img.onload = () => {
          window.clearTimeout(t);
          resolve();
        };
        img.onerror = () => {
          window.clearTimeout(t);
          resolve();
        };
        img.src = ov.src;
      });
      if (img.naturalWidth > 0) {
        overlayMediaMap.set(ov.id, { type: 'image', el: img, overlay: ov });
      }
    } else {
      const ovVid = document.createElement('video');
      ovVid.playsInline = true;
      ovVid.crossOrigin = 'anonymous';
      ovVid.preload = 'auto';
      ovVid.muted = Boolean(ov.isMuted);
      ovVid.volume = Math.max(0, Math.min(1, (ov.volume ?? 100) / 100));
      await new Promise<void>((resolve) => {
        const t = window.setTimeout(() => resolve(), 6000);
        ovVid.onloadeddata = () => {
          window.clearTimeout(t);
          resolve();
        };
        ovVid.onerror = () => {
          window.clearTimeout(t);
          resolve();
        };
        ovVid.src = ov.src;
      });
      overlayMediaMap.set(ov.id, { type: 'video', el: ovVid, overlay: ov });
    }
  }

  // Route video audio + optional imported custom BGM + unmuted video overlays into MediaStreamAudioDestinationNode
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  let audioCtx: AudioContext | null = null;
  let audioStreamTracks: MediaStreamTrack[] = [];
  let customAudioEl: HTMLAudioElement | null = null;
  let customAudioGain: GainNode | null = null;
  const activeCustomAudioTrack = audioTracks.find(
    (t) => t.genre === 'custom' && Boolean(t.src) && !t.isMuted
  );

  if (AudioCtx) {
    try {
      audioCtx = new AudioCtx();
      const source = audioCtx.createMediaElementSource(video);
      const dest = audioCtx.createMediaStreamDestination();
      source.connect(dest);

      for (const item of overlayMediaMap.values()) {
        if (item.type === 'video' && !item.overlay.isMuted) {
          try {
            const ovSource = audioCtx.createMediaElementSource(item.el);
            const ovGain = audioCtx.createGain();
            ovGain.gain.setValueAtTime(
              Math.max(0, Math.min(1, (item.overlay.volume ?? 100) / 100)),
              audioCtx.currentTime
            );
            ovSource.connect(ovGain);
            ovGain.connect(dest);
          } catch {
            // ignore unroutable overlay audio
          }
        }
      }

      if (activeCustomAudioTrack?.src) {
        customAudioEl = new Audio(activeCustomAudioTrack.src);
        customAudioEl.loop = true;
        customAudioEl.crossOrigin = 'anonymous';
        customAudioEl.preload = 'auto';
        const bgmSource = audioCtx.createMediaElementSource(customAudioEl);
        customAudioGain = audioCtx.createGain();
        const baseGain = Math.max(0, Math.min(1, (activeCustomAudioTrack.volume ?? 65) / 100));
        customAudioGain.gain.setValueAtTime(baseGain, audioCtx.currentTime);
        bgmSource.connect(customAudioGain);
        customAudioGain.connect(dest);
      }

      audioStreamTracks = dest.stream.getAudioTracks();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume().catch(() => {});
      }
    } catch {
      audioCtx = null;
      customAudioEl = null;
      customAudioGain = null;
    }
  }

  const canvasStream = canvas.captureStream(fps);
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...audioStreamTracks,
  ]);

  const { mimeType, extension } = selectRecorderMimeType();
  const videoBitsPerSecond = resolution === '4k' ? 12_000_000 : resolution === '1080p' ? 6_500_000 : 3_500_000;

  const recorder = mimeType
    ? new MediaRecorder(combinedStream, { mimeType, videoBitsPerSecond })
    : new MediaRecorder(combinedStream, { videoBitsPerSecond });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) {
      chunks.push(e.data);
    }
  };

  const stopPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: mimeType || recorder.mimeType || 'video/webm' });
      if (blob.size === 0) {
        reject(new Error('Hasil ekspor video kosong. Pastikan sumber video dapat diputar dengan lancar.'));
      } else {
        resolve(blob);
      }
    };
    recorder.onerror = () => {
      reject(new Error('Terjadi kesalahan saat merekam hasil render video.'));
    };
  });

  const cleanup = () => {
    video.pause();
    video.removeAttribute('src');
    video.load();
    for (const item of overlayMediaMap.values()) {
      if (item.type === 'video') {
        item.el.pause();
        item.el.removeAttribute('src');
        item.el.load();
      }
    }
    overlayMediaMap.clear();
    if (customAudioEl) {
      customAudioEl.pause();
      customAudioEl.removeAttribute('src');
      customAudioEl.load();
    }
    combinedStream.getTracks().forEach((t) => t.stop());
    if (audioCtx) {
      audioCtx.close().catch(() => {});
    }
  };

  if (signal) {
    signal.addEventListener('abort', () => {
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
      cleanup();
    });
  }

  try {
    // Draw initial blank frame before starting recorder
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);
    recorder.start(250);

    if (customAudioEl) {
      customAudioEl.currentTime = 0;
      await customAudioEl.play().catch(() => {});
    }

    let elapsedEffective = 0;
    let elapsedTimeline = 0;
    let loadedSrc = '';

    for (let i = 0; i < clips.length; i++) {
      if (signal?.aborted) throw new Error('Ekspor dibatalkan.');
      const clip = clips[i];
      const clipSpeed = Math.max(0.5, Math.min(2.0, clip.speed || 1.0));
      const clipDuration = Math.max(0.2, clip.endTime - clip.startTime);
      const clipEffectiveDur = Math.max(0.2, clipDuration / clipSpeed);

      if (loadedSrc !== clip.src) {
        loadedSrc = clip.src;
        video.src = clip.src;
        await new Promise<void>((resolve, reject) => {
          const timeout = window.setTimeout(() => reject(new Error('Waktu muat video habis (CORS atau jaringan).')), 12000);
          video.onloadeddata = () => {
            clearTimeout(timeout);
            resolve();
          };
          video.onerror = () => {
            clearTimeout(timeout);
            reject(new Error('Gagal memuat sumber video untuk diekspor.'));
          };
        });
      }

      video.playbackRate = clipSpeed;
      video.volume = Math.max(0, Math.min(1, (clip.volume ?? 100) / 100));

      // Seek to clip startTime
      await new Promise<void>((resolve) => {
        const timeout = window.setTimeout(() => resolve(), 2000);
        video.onseeked = () => {
          clearTimeout(timeout);
          resolve();
        };
        video.currentTime = Math.max(0, clip.startTime);
      });

      await video.play().catch(() => {
        throw new Error('Browser memblokir pemutaran otomatis saat ekspor. Coba klik tombol Mulai Ekspor kembali.');
      });

      await new Promise<void>((resolve, reject) => {
        let rafId = 0;
        let finished = false;

        const finishClip = () => {
          if (finished) return;
          finished = true;
          cancelAnimationFrame(rafId);
          video.pause();
          elapsedEffective += clipEffectiveDur;
          elapsedTimeline += clipDuration;
          resolve();
        };

        const renderStep = () => {
          if (signal?.aborted) {
            finished = true;
            cancelAnimationFrame(rafId);
            reject(new Error('Ekspor dibatalkan.'));
            return;
          }

          const nowTime = video.currentTime;
          if (nowTime >= clip.endTime - 0.03 || video.ended) {
            finishClip();
            return;
          }

          const timelineTime = elapsedTimeline + Math.max(0, nowTime - clip.startTime);

          try {
            const filterCss = getFilterCss(clip.filter && clip.filter !== 'none' ? clip.filter : activeFilter);
            drawVideoFrame(ctx, video, width, height, aspectRatio, reframeMode, filterCss, Boolean(clip.zoomPunch));

            if (clip.transitionIn === 'flash' && nowTime - clip.startTime < 0.18) {
              const alpha = Math.max(0, 1 - (nowTime - clip.startTime) / 0.18);
              ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
              ctx.fillRect(0, 0, width, height);
            }

            // Draw active video/image overlays above main video and below captions
            for (const ov of visibleOverlays) {
              const loaded = overlayMediaMap.get(ov.id);
              const isActive = timelineTime >= ov.startTime && timelineTime <= ov.endTime;
              if (!loaded) continue;

              if (loaded.type === 'video') {
                const ovEl = loaded.el;
                if (!isActive) {
                  if (!ovEl.paused) ovEl.pause();
                  continue;
                }
                const targetOvTime = Math.max(0, (ov.sourceStart || 0) + (timelineTime - ov.startTime));
                if (Math.abs(ovEl.currentTime - targetOvTime) > 0.3) {
                  ovEl.currentTime = targetOvTime;
                }
                if (ovEl.paused && !ovEl.ended) {
                  ovEl.play().catch(() => {});
                }
                const nw = ovEl.videoWidth || 640;
                const nh = ovEl.videoHeight || 360;
                const drawW = Math.max(24, ((ov.scale || 45) / 100) * width);
                const drawH = drawW * (nh / Math.max(1, nw));
                const drawX = ((ov.x ?? 50) / 100) * width - drawW / 2;
                const drawY = ((ov.y ?? 50) / 100) * height - drawH / 2;
                const radius = ((ov.borderRadius || 0) * width) / getPreviewBaseWidth(aspectRatio);

                ctx.save();
                ctx.globalAlpha = Math.max(0, Math.min(1, (ov.opacity ?? 100) / 100));
                if (radius > 0) {
                  drawRoundedRect(ctx, drawX, drawY, drawW, drawH, radius);
                  ctx.clip();
                }
                ctx.drawImage(ovEl, drawX, drawY, drawW, drawH);
                ctx.restore();
              } else if (isActive) {
                const imgEl = loaded.el;
                const nw = imgEl.naturalWidth || 640;
                const nh = imgEl.naturalHeight || 360;
                const drawW = Math.max(24, ((ov.scale || 45) / 100) * width);
                const drawH = drawW * (nh / Math.max(1, nw));
                const drawX = ((ov.x ?? 50) / 100) * width - drawW / 2;
                const drawY = ((ov.y ?? 50) / 100) * height - drawH / 2;
                const radius = ((ov.borderRadius || 0) * width) / getPreviewBaseWidth(aspectRatio);

                ctx.save();
                ctx.globalAlpha = Math.max(0, Math.min(1, (ov.opacity ?? 100) / 100));
                if (radius > 0) {
                  drawRoundedRect(ctx, drawX, drawY, drawW, drawH, radius);
                  ctx.clip();
                }
                ctx.drawImage(imgEl, drawX, drawY, drawW, drawH);
                ctx.restore();
              }
            }

            if (burnCaptions) {
              const activeCap = captions.find((c) => nowTime >= c.start && nowTime <= c.end);
              if (activeCap) {
                drawCaptionOverlay(
                  ctx,
                  activeCap,
                  nowTime,
                  width,
                  height,
                  aspectRatio,
                  activeCaptionStyle,
                  captionColor,
                  captionFontFamily
                );
              }
            }

            if (customAudioGain && audioCtx && activeCustomAudioTrack) {
              const normalGain = Math.max(0, Math.min(1, (activeCustomAudioTrack.volume ?? 65) / 100));
              const isSpeaking =
                audioDuckingEnabled && captions.some((c) => nowTime >= c.start && nowTime <= c.end);
              const targetGain = isSpeaking
                ? Math.max(0.05, (activeCustomAudioTrack.duckingLevel ?? 0.22) * normalGain)
                : normalGain;
              customAudioGain.gain.setTargetAtTime(targetGain, audioCtx.currentTime, 0.08);
            }
          } catch (drawErr: any) {
            finished = true;
            cancelAnimationFrame(rafId);
            video.pause();
            if (drawErr?.name === 'SecurityError') {
              reject(new Error('Video eksternal dibatasi izin CORS browser. Unggah file video MP4/WebM dari perangkat Anda agar dapat diekspor.'));
            } else {
              reject(drawErr);
            }
            return;
          }

          const clipDoneEffective = Math.max(0, (nowTime - clip.startTime) / clipSpeed);
          const pct = Math.min(99, Math.round(((elapsedEffective + clipDoneEffective) / totalEffectiveDuration) * 100));
          const frameNum = Math.min(totalEstimatedFrames, Math.round((pct / 100) * totalEstimatedFrames));
          onProgress(pct, frameNum);

          rafId = requestAnimationFrame(renderStep);
        };

        rafId = requestAnimationFrame(renderStep);
      });
    }

    onProgress(100, totalEstimatedFrames);
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }

    const blob = await stopPromise;
    cleanup();
    return {
      blob,
      mimeType: blob.type || mimeType || 'video/webm',
      extension,
    };
  } catch (err) {
    if (recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    cleanup();
    throw err;
  }
}
