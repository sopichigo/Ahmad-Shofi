/**
 * Client-side media extractor for AI video analysis
 * Extracts real video duration, key frames (JPEG), and anti-aliased 16kHz mono WAV audio
 */

export interface ExtractedVideoMedia {
  duration: number;
  framesBase64: string[];
  audioBase64?: string;
  audioMimeType?: string;
  extractionError?: string;
}

const MAX_DECODE_FILE_BYTES = 200 * 1024 * 1024;
const MAX_RAW_FALLBACK_BYTES = 22 * 1024 * 1024;
const MAX_AUDIO_SLICE_SECONDS = 180;

function encodePcm16Wav(monoSamples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + monoSamples.length * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + monoSamples.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, monoSamples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < monoSamples.length; i++) {
    const s = Math.max(-1, Math.min(1, monoSamples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function linearResampleTo16k(samples: Float32Array, sourceRate: number): Float32Array {
  const targetRate = 16000;
  if (sourceRate === targetRate || samples.length === 0) {
    return samples;
  }
  const ratio = sourceRate / targetRate;
  const newLength = Math.max(1, Math.floor(samples.length / ratio));
  const out = new Float32Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const pos = i * ratio;
    const idx0 = Math.min(samples.length - 1, Math.floor(pos));
    const idx1 = Math.min(samples.length - 1, idx0 + 1);
    const frac = pos - idx0;
    out[i] = samples[idx0] * (1 - frac) + samples[idx1] * frac;
  }
  return out;
}

async function encodeWav16kMono(samples: Float32Array, sampleRate: number): Promise<Blob> {
  const targetRate = 16000;
  if (sampleRate === targetRate) {
    return encodePcm16Wav(samples, targetRate);
  }

  try {
    const OfflineCtx =
      window.OfflineAudioContext || (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
    if (OfflineCtx) {
      const targetLength = Math.max(1, Math.ceil((samples.length / sampleRate) * targetRate));
      const offline = new OfflineCtx(1, targetLength, targetRate);
      const srcBuf = offline.createBuffer(1, samples.length, sampleRate);
      srcBuf.copyToChannel(new Float32Array(samples), 0);
      const source = offline.createBufferSource();
      source.buffer = srcBuf;
      source.connect(offline.destination);
      source.start(0);
      const rendered = await offline.startRendering();
      return encodePcm16Wav(rendered.getChannelData(0), targetRate);
    }
  } catch {
    // Fallback to linear interpolation resampling below
  }

  return encodePcm16Wav(linearResampleTo16k(samples, sampleRate), targetRate);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      const base64 = result.split(',')[1] || '';
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function extractFromSourceUrl(
  sourceUrl: string,
  clipStart?: number,
  clipEnd?: number
): Promise<{ duration: number; framesBase64: string[] }> {
  let duration = 30;
  const framesBase64: string[] = [];

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';
  video.preload = 'metadata';
  video.src = sourceUrl;

  await new Promise<void>((resolve) => {
    const timeout = window.setTimeout(() => resolve(), 5000);
    video.onloadedmetadata = () => {
      clearTimeout(timeout);
      if (video.duration && isFinite(video.duration)) {
        duration = video.duration;
      }
      resolve();
    };
    video.onerror = () => {
      clearTimeout(timeout);
      resolve();
    };
  });

  const start = Math.max(0, clipStart ?? 0);
  const end = Math.min(duration, clipEnd && clipEnd > start ? clipEnd : duration);
  const span = Math.max(1, end - start);

  const canvas = document.createElement('canvas');
  const targetWidth = 480;
  const aspect = video.videoWidth && video.videoHeight ? video.videoHeight / video.videoWidth : 16 / 9;
  canvas.width = targetWidth;
  canvas.height = Math.round(targetWidth * aspect);
  const ctx = canvas.getContext('2d');

  if (ctx && duration > 0) {
    const sampleCount = 4;
    for (let i = 0; i < sampleCount; i++) {
      const seekTime = Math.min(duration - 0.1, Math.max(0.1, start + (span * (i + 0.5)) / sampleCount));
      await new Promise<void>((resolve) => {
        const timeout = window.setTimeout(() => resolve(), 1500);
        video.onseeked = () => {
          clearTimeout(timeout);
          try {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
            const b64 = dataUrl.split(',')[1];
            if (b64) framesBase64.push(b64);
          } catch {
            // Ignore tainted canvas / CORS draw errors
          }
          resolve();
        };
        video.currentTime = seekTime;
      });
    }
  }

  return { duration, framesBase64 };
}

async function decodeAudioSlice(
  arrayBuffer: ArrayBuffer,
  clipStart = 0,
  clipEnd?: number
): Promise<{ audioBase64?: string; audioMimeType?: string; isSilent?: boolean; decodeFailed?: boolean }> {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    return { decodeFailed: true };
  }

  const audioCtx = new AudioCtx();
  try {
    // Pass a copy because decodeAudioData detaches the input ArrayBuffer in browsers
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer.slice(0));

    const startSample = Math.max(0, Math.floor(clipStart * audioBuffer.sampleRate));
    const maxEndSeconds =
      clipEnd && clipEnd > clipStart
        ? Math.min(clipEnd, clipStart + MAX_AUDIO_SLICE_SECONDS)
        : clipStart + MAX_AUDIO_SLICE_SECONDS;
    const endSample = Math.min(audioBuffer.length, Math.floor(maxEndSeconds * audioBuffer.sampleRate));
    const sampleCount = Math.max(0, endSample - startSample);

    if (sampleCount <= 0) {
      return { isSilent: true };
    }

    const mono = new Float32Array(sampleCount);
    const numChannels = Math.max(1, audioBuffer.numberOfChannels);

    for (let ch = 0; ch < numChannels; ch++) {
      const chData = audioBuffer.getChannelData(ch);
      for (let i = 0; i < sampleCount; i++) {
        mono[i] += chData[startSample + i] / numChannels;
      }
    }

    let peak = 0;
    for (let i = 0; i < mono.length; i += 8) {
      const abs = Math.abs(mono[i]);
      if (abs > peak) peak = abs;
    }

    if (peak <= 0.00015) {
      return { isSilent: true };
    }

    const wavBlob = await encodeWav16kMono(mono, audioBuffer.sampleRate);
    const audioBase64 = await blobToBase64(wavBlob);
    return { audioBase64, audioMimeType: 'audio/wav' };
  } catch {
    return { decodeFailed: true };
  } finally {
    await audioCtx.close().catch(() => {});
  }
}

async function extractAudioWithFallback(
  blob: Blob,
  clipStart = 0,
  clipEnd?: number
): Promise<{ audioBase64?: string; audioMimeType?: string; extractionError?: string }> {
  if (blob.size <= MAX_DECODE_FILE_BYTES) {
    const arrayBuffer = await blob.arrayBuffer();
    const audioRes = await decodeAudioSlice(arrayBuffer, clipStart, clipEnd);
    if (audioRes.audioBase64 && audioRes.audioMimeType) {
      return {
        audioBase64: audioRes.audioBase64,
        audioMimeType: audioRes.audioMimeType,
      };
    }

    if (audioRes.isSilent) {
      return {
        extractionError: 'Track audio pada video ini hening atau tidak memiliki suara ucapan.',
      };
    }
  }

  // Fallback: If Web Audio decodeAudioData failed (e.g. uncommon codec), send small media directly so Gemini reads the audio stream natively
  if (blob.size <= MAX_RAW_FALLBACK_BYTES) {
    const mimeType =
      blob.type && (blob.type.startsWith('audio/') || blob.type.startsWith('video/'))
        ? blob.type
        : 'video/mp4';
    const rawBase64 = await blobToBase64(blob);
    if (rawBase64) {
      return { audioBase64: rawBase64, audioMimeType: mimeType };
    }
  }

  if (blob.size > MAX_DECODE_FILE_BYTES) {
    return {
      extractionError:
        'Ukuran file video melebihi 200MB sehingga browser tidak dapat mengekstrak audio. Gunakan video berukuran lebih kecil (<200MB).',
    };
  }

  return {
    extractionError:
      'Format audio pada video ini tidak dapat didekode oleh browser. Coba konversi ke MP4 (AAC) standar lalu unggah kembali.',
  };
}

export async function getVideoDuration(file: File): Promise<number> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.preload = 'metadata';
    video.src = objectUrl;
    return await new Promise<number>((resolve) => {
      const timeout = window.setTimeout(() => resolve(30), 3000);
      video.onloadedmetadata = () => {
        clearTimeout(timeout);
        resolve(video.duration && isFinite(video.duration) ? video.duration : 30);
      };
      video.onerror = () => {
        clearTimeout(timeout);
        resolve(30);
      };
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function extractMediaForAI(file: File): Promise<ExtractedVideoMedia> {
  const objectUrl = URL.createObjectURL(file);
  let duration = 30;
  let framesBase64: string[] = [];

  try {
    const extracted = await extractFromSourceUrl(objectUrl);
    duration = extracted.duration;
    framesBase64 = extracted.framesBase64;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }

  const audioResult = await extractAudioWithFallback(file, 0, Math.min(duration, MAX_AUDIO_SLICE_SECONDS));

  return {
    duration,
    framesBase64,
    audioBase64: audioResult.audioBase64,
    audioMimeType: audioResult.audioMimeType,
    extractionError: audioResult.extractionError,
  };
}

export async function extractMediaForAutoCaption(
  file: File | null,
  videoUrl: string,
  clipStart = 0,
  clipEnd?: number
): Promise<ExtractedVideoMedia> {
  if (file) {
    const objectUrl = URL.createObjectURL(file);
    let duration = 30;
    let framesBase64: string[] = [];

    try {
      const extracted = await extractFromSourceUrl(objectUrl, clipStart, clipEnd);
      duration = extracted.duration;
      framesBase64 = extracted.framesBase64;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }

    const audioResult = await extractAudioWithFallback(file, clipStart, clipEnd);
    return {
      duration,
      framesBase64,
      audioBase64: audioResult.audioBase64,
      audioMimeType: audioResult.audioMimeType,
      extractionError: audioResult.extractionError,
    };
  }

  const { duration, framesBase64 } = await extractFromSourceUrl(videoUrl, clipStart, clipEnd);
  if (!videoUrl) {
    return {
      duration,
      framesBase64,
      extractionError: 'Sumber video tidak ditemukan di timeline.',
    };
  }

  try {
    const resp = await fetch(videoUrl);
    if (!resp.ok) {
      return {
        duration,
        framesBase64,
        extractionError: 'Tidak dapat mengakses audio dari URL video ini. Silakan unggah file video MP4/WebM langsung.',
      };
    }
    const blob = await resp.blob();
    const audioResult = await extractAudioWithFallback(blob, clipStart, clipEnd);
    return {
      duration,
      framesBase64,
      audioBase64: audioResult.audioBase64,
      audioMimeType: audioResult.audioMimeType,
      extractionError: audioResult.extractionError,
    };
  } catch {
    return {
      duration,
      framesBase64,
      extractionError:
        'Browser dibatasi membaca audio dari URL eksternal (CORS). Unggah file video langsung dari perangkat Anda agar Auto Caption dapat membaca suaranya.',
    };
  }
}
