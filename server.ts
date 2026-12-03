import express from 'express';
import http from 'http';
import { GoogleGenAI, Type } from '@google/genai';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { buildWindowsLauncherExe } from './src/utils/windowsExeBuilder.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

app.use(express.json({ limit: '50mb' }));

// Initialize Gemini SDK with User-Agent header
const apiKey = process.env.GEMINI_API_KEY;
const ai = apiKey ? new GoogleGenAI({
  apiKey,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
}) : null;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function isTransientGeminiError(err: any): boolean {
  const status = Number(err?.status || err?.code || 0);
  const msg = String(err?.message || '').toLowerCase();
  return (
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    msg.includes('503') ||
    msg.includes('429') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('resource_exhausted') ||
    msg.includes('fetch failed')
  );
}

function formatGeminiErrorMessage(err: any): { status: number; message: string } {
  let rawMsg = String(err?.message || '');
  let code = Number(err?.status || err?.code || 0);

  if (rawMsg.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMsg);
      const inner = parsed?.error || parsed;
      if (inner?.code) code = Number(inner.code);
      if (inner?.message) rawMsg = String(inner.message);
    } catch {
      // Keep original string if not valid JSON
    }
  }

  const lower = rawMsg.toLowerCase();
  if (code === 503 || lower.includes('high demand') || lower.includes('unavailable') || lower.includes('overloaded')) {
    return {
      status: 503,
      message: 'Server AI Gemini sedang mengalami lonjakan trafik sementara (503). Tunggu beberapa detik lalu klik Generate lagi.',
    };
  }
  if (code === 429 || lower.includes('resource_exhausted') || lower.includes('quota') || lower.includes('rate limit')) {
    return {
      status: 429,
      message: 'Batas permintaan Gemini API tercapai sementara (429). Tunggu sebentar lalu coba lagi.',
    };
  }
  if (code === 401 || code === 403 || lower.includes('api key') || lower.includes('permission_denied') || lower.includes('unauthenticated')) {
    return {
      status: 403,
      message: 'Akses Gemini API ditolak atau GEMINI_API_KEY belum valid. Periksa kunci Anda di Settings > Secrets.',
    };
  }
  if (code === 400 || lower.includes('payload') || lower.includes('too large') || lower.includes('invalid argument')) {
    return {
      status: 400,
      message: 'Format atau ukuran audio video terlalu besar untuk diproses. Coba potong klip lebih pendek (< 2 menit).',
    };
  }

  return {
    status: 502,
    message: rawMsg && rawMsg.length < 180 ? rawMsg : 'Gagal menghubungi layanan AI Gemini. Silakan coba lagi.',
  };
}

function safeParseJson<T = any>(text: string | undefined): T {
  const cleaned = String(text || '{}')
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as T;
    }
    throw new Error('Respons AI tidak berformat JSON yang valid.');
  }
}

async function generateWithRetryAndFallback({
  models,
  contents,
  config,
  retriesPerModel = 1,
}: {
  models: string[];
  contents: any;
  config?: any;
  retriesPerModel?: number;
}) {
  if (!ai) {
    throw new Error('GEMINI_API_KEY belum terkonfigurasi.');
  }
  let lastError: any = null;

  for (const model of models) {
    for (let attempt = 0; attempt <= retriesPerModel; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents,
          ...(config ? { config } : {}),
        });
        return { response, modelUsed: model };
      } catch (err: any) {
        lastError = err;
        const transient = isTransientGeminiError(err);
        if (!transient) {
          throw err;
        }
        if (attempt < retriesPerModel) {
          await sleep(450 * (attempt + 1));
        }
      }
    }
  }

  throw lastError;
}

function alignVerbatimTranscriptToTimestamps(
  transcript: string,
  rangeStart: number,
  rangeEnd: number
): Array<{ start: number; end: number; text: string }> {
  const words = transcript.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const clipDuration = Math.max(1.0, rangeEnd - rangeStart);
  const chunks: string[] = [];
  let current: string[] = [];

  for (const w of words) {
    current.push(w);
    const endsSentence = /[.!?]$/.test(w);
    if (current.length >= 6 || (endsSentence && current.length >= 2)) {
      chunks.push(current.join(' '));
      current = [];
    }
  }
  if (current.length > 0) {
    chunks.push(current.join(' '));
  }

  const totalWords = words.length;
  let cursor = rangeStart;
  return chunks.map((text, idx) => {
    const chunkWords = text.split(/\s+/).length;
    const share = (chunkWords / totalWords) * clipDuration;
    const start = Number(cursor.toFixed(2));
    const end = idx === chunks.length - 1
      ? Number(rangeEnd.toFixed(2))
      : Number(Math.min(rangeEnd, cursor + Math.max(0.45, share)).toFixed(2));
    cursor = end;
    return { start, end: Math.max(start + 0.3, end), text };
  });
}

// Endpoint: AI Highlight Analysis
app.post('/api/ai/analyze-highlights', async (req, res) => {
  try {
    const { title, duration, transcript, genre } = req.body;

    if (!ai) {
      // Fallback heuristics if API key is not yet set
      return res.json({
        highlights: getFallbackHighlights(title, duration, transcript),
        source: 'local_heuristic',
      });
    }

    const prompt = `Analyze this video transcript/metadata to extract the 3 to 5 most viral short-form clips (TikTok/Reels/Shorts format, 15 to 45 seconds each).
Video Title: ${title || 'Source Video'}
Duration: ${duration || 180} seconds
Genre/Topic: ${genre || 'Podcast / Talk Show'}
Transcript / Context:
${transcript ? JSON.stringify(transcript).slice(0, 4000) : 'General high energy dialogue and insightful conversation.'}

For each highlight clip, provide:
- id (string)
- title (catchy clickbait hook title)
- startTime (number in seconds)
- endTime (number in seconds)
- viralScore (integer between 80 and 99)
- hookText (the punchy opening sentence)
- rationale (why this clip will keep viewers watching)
- recommendedBgm (one of: 'energetic-phonk', 'suspense-drone', 'lofi-chill', 'upbeat-tech')
- captionStyle (one of: 'hormozi-yellow', 'karaoke-pop', 'neon-cyber', 'cinematic-minimal')
- autoCropReframe (one of: 'center-speaker', 'split-podcast', 'fit-blur')
`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            highlights: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  title: { type: Type.STRING },
                  startTime: { type: Type.NUMBER },
                  endTime: { type: Type.NUMBER },
                  viralScore: { type: Type.INTEGER },
                  hookText: { type: Type.STRING },
                  rationale: { type: Type.STRING },
                  recommendedBgm: { type: Type.STRING },
                  captionStyle: { type: Type.STRING },
                  autoCropReframe: { type: Type.STRING },
                },
                required: ['id', 'title', 'startTime', 'endTime', 'viralScore', 'hookText', 'rationale'],
              },
            },
          },
          required: ['highlights'],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}');
    if (parsed.highlights && parsed.highlights.length > 0) {
      return res.json({
        highlights: parsed.highlights,
        source: 'gemini_4_hydrogen',
      });
    } else {
      return res.json({
        highlights: getFallbackHighlights(title, duration, transcript),
        source: 'local_heuristic',
      });
    }
  } catch (err: any) {
    console.error('Error in /api/ai/analyze-highlights:', err);
    res.json({
      highlights: getFallbackHighlights(req.body.title, req.body.duration, req.body.transcript),
      source: 'fallback_error',
      message: err.message,
    });
  }
});

// Endpoint: AI Process Uploaded Video (Multimodal Audio + Keyframes -> Clips + Auto Captions)
app.post('/api/ai/process-uploaded-video', async (req, res) => {
  try {
    const { fileName, duration, audioBase64, audioMimeType, framesBase64 } = req.body;
    const safeDuration = Math.max(2, Number(duration) || 30);

    if (!ai) {
      return res.status(400).json({
        error: 'GEMINI_API_KEY belum terkonfigurasi di Settings > Secrets untuk menjalankan Auto-Edit AI.',
      });
    }

    let verbatimTranscript = '';
    const hasAudio = Boolean(audioBase64 && audioMimeType);
    if (hasAudio) {
      try {
        const transcribeResp = await ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: audioMimeType,
                  data: audioBase64,
                },
              },
              {
                text: 'Transcribe the exact spoken words in this audio verbatim in the original spoken language. Do not translate or add commentary. If there is no spoken human speech, reply exactly: [NO_SPEECH]',
              },
            ],
          },
        });
        const txt = (transcribeResp.text || '').trim();
        if (txt && !txt.includes('[NO_SPEECH]')) {
          verbatimTranscript = txt;
        }
      } catch (err) {
        console.warn('gemini-3.5-transcribe in process-uploaded-video:', err);
      }
    }

    const parts: any[] = [];

    if (hasAudio) {
      parts.push({
        inlineData: {
          mimeType: audioMimeType,
          data: audioBase64,
        },
      });
    }

    if (Array.isArray(framesBase64)) {
      for (const frame of framesBase64.slice(0, 4)) {
        if (typeof frame === 'string' && frame.length > 0) {
          parts.push({
            inlineData: {
              mimeType: 'image/jpeg',
              data: frame,
            },
          });
        }
      }
    }

    parts.push({
      text: `Anda adalah AI Video Editor & Transcriber profesional seperti CapCut AI.
Pengguna memiliki video:
- Nama file: "${fileName || 'video.mp4'}"
- Durasi asli: ${safeDuration.toFixed(2)} detik
- Transkrip ucapan dari audio: ${verbatimTranscript ? `"${verbatimTranscript}"` : 'Tidak ada ucapan suara yang terdeteksi.'}

Tugas Anda:
1. Buat "suggestedTitle": judul singkat sesuai isi video.
2. Buat "clips": array berisi ${safeDuration >= 12 ? '2 hingga 4' : '1 hingga 2'} potongan klip berurutan dalam rentang waktu 0 hingga ${safeDuration.toFixed(2)} detik (minimal durasi klip 1.5 detik).
3. Buat "captions":
   ${verbatimTranscript
     ? 'HANYA pecah transkrip ucapan verbatim di atas menjadi segmen subtitle pendek (3-7 kata per segmen) dengan timestamp akurat sesuai audio (0 hingga ' + safeDuration.toFixed(2) + ' detik). JANGAN mengarang kata di luar ucapan di audio.'
     : 'Karena tidak ada ucapan suara yang terdeteksi di audio, kembalikan array captions KOSONG []. Jangan mengarang subtitle.'}
4. Rekomendasikan:
   - recommendedBgm: 'energetic-phonk' | 'upbeat-tech' | 'lofi-chill' | 'suspense-drone'
   - recommendedCaptionStyle: 'hormozi-yellow' | 'karaoke-pop' | 'neon-cyber' | 'cinematic-minimal' | 'red-marker'
   - recommendedFilter: 'none' | 'cinematic' | 'teal-orange' | 'vibrant' | 'noir' | 'warm-sunset'
   - aiSummary: ringkasan 1 kalimat dalam Bahasa Indonesia.`,
    });

    const { response, modelUsed } = await generateWithRetryAndFallback({
      models: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
      contents: [{ role: 'user', parts }],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            suggestedTitle: { type: Type.STRING },
            clips: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  startTime: { type: Type.NUMBER },
                  endTime: { type: Type.NUMBER },
                  speed: { type: Type.NUMBER },
                  filter: { type: Type.STRING },
                  transitionIn: { type: Type.STRING },
                  zoomPunch: { type: Type.BOOLEAN },
                },
                required: ['name', 'startTime', 'endTime'],
              },
            },
            captions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  start: { type: Type.NUMBER },
                  end: { type: Type.NUMBER },
                  text: { type: Type.STRING },
                },
                required: ['start', 'end', 'text'],
              },
            },
            recommendedBgm: { type: Type.STRING },
            recommendedCaptionStyle: { type: Type.STRING },
            recommendedFilter: { type: Type.STRING },
            aiSummary: { type: Type.STRING },
          },
          required: ['suggestedTitle', 'clips', 'captions', 'aiSummary'],
        },
      },
    });

    const parsed = safeParseJson(response.text);
    const sanitized = sanitizeUploadedPlan(parsed, fileName, safeDuration, Boolean(verbatimTranscript));
    return res.json({
      plan: sanitized,
      source: modelUsed,
    });
  } catch (err: any) {
    console.error('Error in /api/ai/process-uploaded-video:', err);
    const formatted = formatGeminiErrorMessage(err);
    return res.status(formatted.status).json({
      error: formatted.message,
    });
  }
});

// Endpoint: AI Auto Caption (Transcribe Video Audio into Accurate Timestamped Subtitles)
app.post('/api/ai/auto-caption', async (req, res) => {
  try {
    const {
      title,
      startTime,
      endTime,
      language = 'auto',
      audioBase64,
      audioMimeType,
    } = req.body;

    if (!ai) {
      return res.status(400).json({
        error: 'GEMINI_API_KEY belum terkonfigurasi. Silakan periksa API key di Settings > Secrets untuk menjalankan Auto Caption.',
      });
    }

    if (!audioBase64 || !audioMimeType) {
      return res.status(422).json({
        error: 'Track audio tidak ditemukan atau video hening. Auto Caption membutuhkan suara ucapan di dalam video agar sesuai dengan yang diucapkan.',
      });
    }

    const rangeStart = Math.max(0, Number(startTime) || 0);
    const rangeEnd = Math.max(rangeStart + 1.0, Number(endTime) || rangeStart + 30);
    const clipDuration = Math.min(180, rangeEnd - rangeStart);

    let verbatimTranscript = '';

    // Step 1: Dedicated verbatim speech-to-text transcription (audio/* MIME types)
    if (String(audioMimeType).startsWith('audio/')) {
      try {
        const langHint =
          language === 'id'
            ? 'Transcribe the exact spoken words in this audio verbatim in Indonesian. Do not add words that are not spoken. If there is no human speech, reply exactly: [NO_SPEECH]'
            : language === 'en'
            ? 'Transcribe the exact spoken words in this audio verbatim in English. Do not add words that are not spoken. If there is no human speech, reply exactly: [NO_SPEECH]'
            : 'Transcribe the exact spoken words in this audio verbatim in the original spoken language. Do not translate, summarize, or invent words. If there is no human speech, reply exactly: [NO_SPEECH]';

        const { response: transcribeResp } = await generateWithRetryAndFallback({
          models: ['gemini-3.5-transcribe'],
          retriesPerModel: 0,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: audioMimeType,
                  data: audioBase64,
                },
              },
              { text: langHint },
            ],
          },
        });
        const rawText = (transcribeResp.text || '').trim();
        if (rawText.includes('[NO_SPEECH]')) {
          return res.status(422).json({
            error: 'Tidak terdengar ucapan suara manusia pada video ini sehingga subtitle tidak dibuat.',
          });
        }
        verbatimTranscript = rawText;
      } catch (transcribeErr) {
        console.warn('gemini-3.5-transcribe warning:', transcribeErr);
      }
    }

    // Step 2: Align exact spoken words to relative timestamps (0 .. clipDuration)
    const languageInstruction =
      language === 'id'
        ? 'Pertahankan ucapan sesuai audio dalam Bahasa Indonesia.'
        : language === 'en'
        ? 'Keep spoken words accurately in English.'
        : 'Gunakan bahasa asli persis seperti yang diucapkan pembicara di audio (JANGAN diterjemahkan jika tidak diminta).';

    const parts: any[] = [
      {
        inlineData: {
          mimeType: audioMimeType,
          data: audioBase64,
        },
      },
      {
        text: `Anda adalah mesin Auto Caption verbatim profesional.
Dengarkan media berdurasi ${clipDuration.toFixed(2)} detik ini (dimulai dari detik 0.00 sampai ${clipDuration.toFixed(2)}).
${verbatimTranscript ? `Transkrip ucapan persis dari audio:\n"${verbatimTranscript}"\n` : ''}
Aturan KETAT:
1. ${languageInstruction}
2. Subtitle HARUS persis kata demi kata sesuai apa yang benar-benar DIUCAPKAN di audio. DILARANG mengarang, menebak, menambah kalimat motivasi, atau membuat narasi visual.
3. Jika tidak ada ucapan manusia sama sekali (hanya musik/hening), kembalikan array captions kosong [].
4. Pecah ucapan menjadi segmen pendek 3–7 kata agar nyaman dibaca.
5. Gunakan timestamp RELATIF terhadap media ini: "start" dan "end" berada di antara 0.00 hingga ${clipDuration.toFixed(2)} detik, berurutan, dan sinkron tepat saat kata tersebut diucapkan.
Nama klip: "${title || 'Video'}"`,
      },
    ];

    try {
      const { response, modelUsed } = await generateWithRetryAndFallback({
        models: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
        retriesPerModel: 1,
        contents: { parts },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedLanguage: { type: Type.STRING },
              transcriptSummary: { type: Type.STRING },
              captions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    start: { type: Type.NUMBER },
                    end: { type: Type.NUMBER },
                    text: { type: Type.STRING },
                  },
                  required: ['start', 'end', 'text'],
                },
              },
            },
            required: ['detectedLanguage', 'transcriptSummary', 'captions'],
          },
        },
      });

      const parsed = safeParseJson(response.text);
      const rawList = Array.isArray(parsed.captions) ? parsed.captions : [];

      // Offset relative timestamps back to timeline coordinates (rangeStart .. rangeEnd)
      const captions = rawList
        .map((item: any) => {
          const relStart = Math.max(0, Math.min(clipDuration - 0.3, Number(item.start) || 0));
          const relEnd = Math.max(relStart + 0.3, Math.min(clipDuration, Number(item.end) || relStart + 1.5));
          return {
            start: Number((rangeStart + relStart).toFixed(2)),
            end: Number(Math.min(rangeEnd, rangeStart + relEnd).toFixed(2)),
            text: String(item.text || '').trim(),
          };
        })
        .filter((c: any) => c.text.length > 0)
        .sort((a: any, b: any) => a.start - b.start);

      if (captions.length === 0) {
        if (verbatimTranscript) {
          const aligned = alignVerbatimTranscriptToTimestamps(verbatimTranscript, rangeStart, rangeEnd);
          if (aligned.length > 0) {
            return res.json({
              detectedLanguage: language,
              transcriptSummary: `Berhasil menyalin ${aligned.length} baris subtitle dari audio video.`,
              captions: aligned,
              source: 'gemini_3.5_transcribe',
            });
          }
        }
        return res.status(422).json({
          error: 'Tidak ada ucapan suara manusia yang terdeteksi di audio video ini.',
        });
      }

      return res.json({
        detectedLanguage: parsed.detectedLanguage || language,
        transcriptSummary: parsed.transcriptSummary || `Berhasil menyalin ${captions.length} baris subtitle sesuai ucapan di video.`,
        captions,
        source: verbatimTranscript ? `gemini_3.5_transcribe_plus_${modelUsed}` : modelUsed,
      });
    } catch (alignErr: any) {
      // If verbatim transcript from gemini-3.5-transcribe already succeeded, align its real words cleanly instead of failing
      if (verbatimTranscript) {
        const aligned = alignVerbatimTranscriptToTimestamps(verbatimTranscript, rangeStart, rangeEnd);
        if (aligned.length > 0) {
          return res.json({
            detectedLanguage: language,
            transcriptSummary: `Berhasil menyalin ${aligned.length} baris subtitle verbatim dari ucapan video.`,
            captions: aligned,
            source: 'gemini_3.5_transcribe_aligned',
          });
        }
      }
      throw alignErr;
    }
  } catch (err: any) {
    console.error('Error in /api/ai/auto-caption:', err);
    const formatted = formatGeminiErrorMessage(err);
    return res.status(formatted.status).json({
      error: formatted.message,
    });
  }
});

// Endpoint: AI Revisions (CapCut AI Copilot)
app.post('/api/ai/revise-clip', async (req, res) => {
  try {
    const { prompt, currentClip, clipsSummary, captionsCount, settings } = req.body;

    if (!ai) {
      const fallback = getFallbackRevision(prompt, currentClip);
      return res.json({
        revision: fallback,
        explanation: fallback.aiNotes || 'Diproses dengan AI Copilot heuristic engine.',
      });
    }

    const aiPrompt = `You are a professional video editor AI co-pilot like CapCut Pro.
The user requested a revision to their current video edit (which may be a user-uploaded video or sample clip):
User instruction: "${prompt}"

Current Project & Clip Context:
${JSON.stringify({ currentClip, clipsSummary, captionsCount, settings }, null, 2)}

Provide the updated settings and editing actions to execute in response to the user's prompt.
Supported actions (only set fields that should change or are requested):
- trimIntro: number of seconds to trim from clip start (0 if none)
- trimOutro: number of seconds to trim from clip end (0 if none)
- splitIntoClips: integer 0 if no split needed, or 2-5 if user wants to cut/split the video into multiple dynamic segments
- speedMultiplier: 0.5 to 2.0 (default current clip speed or 1.0)
- captionStyle: 'hormozi-yellow' | 'karaoke-pop' | 'neon-cyber' | 'cinematic-minimal' | 'red-marker'
- captionColor: hex code (e.g. '#FFDE00')
- filter: 'none' | 'cinematic' | 'teal-orange' | 'vibrant' | 'noir' | 'warm-sunset'
- transitionIn: 'none' | 'flash' | 'zoom' | 'dissolve' | 'glitch'
- addWhiteFlashTransition: boolean
- addZoomPunches: boolean
- audioDucking: boolean
- bgmVolume: number (0 to 1)
- bgmGenre: 'energetic-phonk' | 'upbeat-tech' | 'lofi-chill' | 'suspense-drone' | 'none'
- reframeMode: '9:16' | '16:9' | '1:1' | '4:5' | 'center-speaker' | 'fit-blur' | 'fill-crop' | 'split-podcast'
- aiNotes: Brief 1-2 sentence explanation in Indonesian of what was revised.
`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: aiPrompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            trimIntro: { type: Type.NUMBER },
            trimOutro: { type: Type.NUMBER },
            splitIntoClips: { type: Type.INTEGER },
            speedMultiplier: { type: Type.NUMBER },
            captionStyle: { type: Type.STRING },
            captionColor: { type: Type.STRING },
            filter: { type: Type.STRING },
            transitionIn: { type: Type.STRING },
            addWhiteFlashTransition: { type: Type.BOOLEAN },
            addZoomPunches: { type: Type.BOOLEAN },
            audioDucking: { type: Type.BOOLEAN },
            bgmVolume: { type: Type.NUMBER },
            bgmGenre: { type: Type.STRING },
            reframeMode: { type: Type.STRING },
            aiNotes: { type: Type.STRING },
          },
          required: ['aiNotes'],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}');
    return res.json({
      revision: parsed,
      explanation: parsed.aiNotes || 'Revisi berhasil diterapkan ke timeline.',
    });
  } catch (err: any) {
    console.error('Error in /api/ai/revise-clip:', err);
    const fallback = getFallbackRevision(req.body.prompt, req.body.currentClip);
    res.json({
      revision: fallback,
      explanation: fallback.aiNotes || 'Revisi berhasil diterapkan dengan preset intelligent editor.',
    });
  }
});

// Endpoint: AI Smart Title & Hashtag Generator
app.post('/api/ai/generate-metadata', async (req, res) => {
  try {
    const { clipTitle, transcriptSnippet } = req.body;
    if (!ai) {
      return res.json({
        titles: [
          `🔥 INI ALASANNYA: ${clipTitle || 'Rahasia Tersembunyi'}`,
          `JANGAN LAKUKAN INI! Tips penting wajib tahu`,
          `99% Orang Salah Paham Tentang Ini...`,
        ],
        hashtags: ['#fyp', '#viral', '#trending', '#videoclipper', '#capcut'],
        hookScore: 94,
      });
    }

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Create 3 ultra-viral titles, 5 trending hashtags, and an attention hook score (1-100) for this short video clip:
Title: ${clipTitle}
Transcript: ${transcriptSnippet || ''}
Output in Indonesian & viral TikTok/Reels style.`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            titles: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            hashtags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            hookScore: { type: Type.INTEGER },
          },
          required: ['titles', 'hashtags', 'hookScore'],
        },
      },
    });

    const result = JSON.parse(response.text || '{}');
    res.json(result);
  } catch (err) {
    res.json({
      titles: [
        `🔥 CARA TERBAIK: ${req.body.clipTitle || 'Tips Menarik'}`,
        `Fakta yang Jarang Diketahui Orang Banyak`,
      ],
      hashtags: ['#fyp', '#viral', '#shortsvideo', '#contentcreator'],
      hookScore: 92,
    });
  }
});

// Endpoint: AI Trend Level Analysis of the Edited Video
app.post('/api/ai/analyze-trend', async (req, res) => {
  try {
    const {
      projectTitle,
      totalDuration,
      aspectRatio,
      reframeMode,
      clipsCount,
      avgSpeed,
      activeCaptionStyle,
      captionsCount,
      captionsText,
      activeFilter,
      activeTransition,
      audioDuckingEnabled,
      activeBgmGenre,
    } = req.body;

    if (!ai) {
      return res.json({
        analysis: buildFallbackTrendAnalysis(req.body),
        source: 'local_heuristic',
      });
    }

    const prompt = `Anda adalah pakar algoritma TikTok, Instagram Reels, dan YouTube Shorts.
Evaluasi tingkat trend dan potensi FYP/viral dari hasil video yang SUDAH DIEDIT pengguna berikut ini:
- Judul Klip: ${projectTitle || 'Video Editan'}
- Total Durasi Hasil Edit: ${Number(totalDuration || 0).toFixed(1)} detik
- Rasio Layar: ${aspectRatio || '9:16'} (Reframe: ${reframeMode || 'center-speaker'})
- Jumlah Potongan Klip (Cuts): ${clipsCount || 0} klip
- Rata-rata Kecepatan Video: ${avgSpeed || 1}x
- Gaya Subtitle: ${activeCaptionStyle || 'hormozi-yellow'} (${captionsCount || 0} segmen teks)
- Contoh Teks Subtitle: ${(captionsText || '').slice(0, 600)}
- Filter Warna: ${activeFilter || 'none'}
- Transisi: ${activeTransition || 'none'}
- Musik Latar (BGM): ${activeBgmGenre || 'none'} (Audio Ducking: ${audioDuckingEnabled ? 'Aktif' : 'Mati'})

Berikan analisis tingkat trend hasil editan dalam bahasa Indonesia dalam format JSON:
- overallTrendScore (integer 0-100)
- trendTier (string singkat, misal: "🔥 Trending Ready", "📈 Potensi Tinggi", "⚡ Perlu Optimasi")
- platformFit (string, platform paling cocok misal: "TikTok FYP & Reels")
- summary (1-2 kalimat ringkasan kualitas trend editan saat ini)
- metrics: array berisi 3 objek { label, score (0-100), status ('optimal'|'good'|'improve'), detail }
- strengths: array 2-3 string kekuatan utama dari hasil editan ini
- recommendations: array 2-3 string saran praktis untuk menaikkan tingkat trend
- trendingHashtags: array 4-5 hashtag relevan`;

    const { response, modelUsed } = await generateWithRetryAndFallback({
      models: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            overallTrendScore: { type: Type.INTEGER },
            trendTier: { type: Type.STRING },
            platformFit: { type: Type.STRING },
            summary: { type: Type.STRING },
            metrics: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  score: { type: Type.INTEGER },
                  status: { type: Type.STRING },
                  detail: { type: Type.STRING },
                },
                required: ['label', 'score', 'status', 'detail'],
              },
            },
            strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
            recommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
            trendingHashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['overallTrendScore', 'trendTier', 'platformFit', 'summary', 'metrics', 'strengths', 'recommendations', 'trendingHashtags'],
        },
      },
    });

    const parsed = safeParseJson(response.text);
    if (typeof parsed.overallTrendScore === 'number') {
      return res.json({
        analysis: parsed,
        source: modelUsed,
      });
    }
    return res.json({
      analysis: buildFallbackTrendAnalysis(req.body),
      source: 'local_heuristic',
    });
  } catch (err: any) {
    console.error('Error in /api/ai/analyze-trend:', err);
    res.json({
      analysis: buildFallbackTrendAnalysis(req.body),
      source: 'fallback_error',
    });
  }
});

function buildFallbackTrendAnalysis(data: any) {
  const clipsCount = Number(data?.clipsCount || 0);
  const totalDuration = Number(data?.totalDuration || 0);
  const aspectRatio = data?.aspectRatio || '9:16';
  const captionsCount = Number(data?.captionsCount || 0);
  const captionStyle = data?.activeCaptionStyle || 'hormozi-yellow';
  const transition = data?.activeTransition || 'none';
  const bgm = data?.activeBgmGenre || 'none';
  const ducking = Boolean(data?.audioDuckingEnabled);
  const avgSpeed = Number(data?.avgSpeed || 1);

  if (clipsCount === 0 || totalDuration <= 0) {
    return {
      overallTrendScore: 0,
      trendTier: '⏸️ Timeline Kosong',
      platformFit: 'Belum Ada Klip',
      summary: 'Belum ada klip video di timeline untuk dianalisis tingkat trend-nya. Tambahkan atau kembalikan klip terlebih dahulu.',
      metrics: [
        { label: 'Hook & Pacing', score: 0, status: 'improve', detail: 'Timeline belum memiliki potongan klip aktif.' },
        { label: 'Format & Visual Trend', score: 0, status: 'improve', detail: 'Belum ada visual klip yang dapat dievaluasi.' },
        { label: 'Audio & Retensi', score: 0, status: 'improve', detail: 'Tambahkan klip dan BGM untuk analisis audio.' },
      ],
      strengths: ['Siap untuk memulai editing klip baru dengan rasio ' + aspectRatio],
      recommendations: [
        'Pilih video sumber di atas atau tekan Ctrl+Z jika Anda baru saja menghapus timeline.',
        'Gunakan format vertikal 9:16 dengan durasi 15–35 detik untuk peluang FYP terbaik.',
      ],
      trendingHashtags: ['#fyp', '#reels', '#youtubeshorts', '#capcutedit'],
    };
  }

  let hookPacingScore = 68;
  if (totalDuration >= 12 && totalDuration <= 42) hookPacingScore += 14;
  else if (totalDuration > 60) hookPacingScore -= 8;
  if (clipsCount >= 2) hookPacingScore += 10;
  if (avgSpeed >= 1.05 && avgSpeed <= 1.35) hookPacingScore += 6;
  if (transition !== 'none') hookPacingScore += 5;
  hookPacingScore = Math.max(40, Math.min(99, hookPacingScore));

  let visualStyleScore = 64;
  if (aspectRatio === '9:16') visualStyleScore += 18;
  else if (aspectRatio === '4:5' || aspectRatio === '1:1') visualStyleScore += 10;
  if (captionsCount > 0) visualStyleScore += 10;
  if (captionStyle === 'hormozi-yellow' || captionStyle === 'neon-cyber' || captionStyle === 'karaoke-pop') visualStyleScore += 6;
  visualStyleScore = Math.max(40, Math.min(99, visualStyleScore));

  let audioRetentionScore = 65;
  if (bgm !== 'none') audioRetentionScore += 16;
  if (ducking) audioRetentionScore += 12;
  if (bgm === 'energetic-phonk' || bgm === 'upbeat-tech') audioRetentionScore += 5;
  audioRetentionScore = Math.max(40, Math.min(99, audioRetentionScore));

  const overallTrendScore = Math.round((hookPacingScore * 0.4) + (visualStyleScore * 0.35) + (audioRetentionScore * 0.25));
  const trendTier = overallTrendScore >= 88
    ? '🔥 Sangat Tinggi (Siap FYP)'
    : overallTrendScore >= 75
    ? '📈 Trend Kuat'
    : '⚡ Perlu Optimasi Trend';

  const platformFit = aspectRatio === '9:16'
    ? 'TikTok FYP, Reels & YT Shorts'
    : aspectRatio === '1:1' || aspectRatio === '4:5'
    ? 'Instagram Feed & LinkedIn'
    : 'YouTube Horizontal';

  const strengths: string[] = [];
  if (aspectRatio === '9:16') strengths.push('Rasio 9:16 vertikal sudah sesuai standar utama algoritma FYP TikTok & Shorts.');
  if (captionsCount > 0) strengths.push(`Subtitle dinamis (${captionStyle}) membantu retensi penonton tanpa suara hingga +38%.`);
  if (ducking && bgm !== 'none') strengths.push(`Audio Ducking aktif menjaga suara pembicara tetap jernih di atas BGM (${bgm}).`);
  if (clipsCount >= 2) strengths.push(`Memiliki ${clipsCount} potongan klip sehingga ritme visual terasa dinamis.`);
  if (strengths.length === 0) strengths.push('Struktur video sudah tersusun rapi di timeline dan siap dioptimasi.');

  const recommendations: string[] = [];
  if (aspectRatio !== '9:16') recommendations.push('Ubah rasio ke 9:16 agar video memenuhi layar penuh di TikTok, Reels, dan Shorts.');
  if (clipsCount < 2) recommendations.push('Tambahkan minimal 1-2 potongan (tekan C) atau transisi Flash untuk menjaga retensi tiap 5–8 detik.');
  if (bgm === 'none') recommendations.push('Tambahkan BGM yang sedang tren (seperti Energetic Phonk atau Upbeat Tech) di tab Audio.');
  if (!ducking) recommendations.push('Aktifkan Audio Ducking agar musik latar tidak menenggelamkan suara narasi.');
  if (totalDuration > 45) recommendations.push('Padatkan durasi hasil editan ke kisaran 20–35 detik untuk rasio penyelesaian tontonan (completion rate) yang lebih tinggi.');
  if (recommendations.length === 0) recommendations.push('Komposisi editan sudah sangat optimal! Tambahkan judul hook pancingan sebelum ekspor.');

  return {
    overallTrendScore,
    trendTier,
    platformFit,
    summary: `Hasil editan berdurasi ${Math.round(totalDuration)} detik (${clipsCount} klip, rasio ${aspectRatio}) memiliki skor trend ${overallTrendScore}% dan paling cocok untuk ${platformFit}.`,
    metrics: [
      {
        label: 'Hook & Ritme Potongan',
        score: hookPacingScore,
        status: hookPacingScore >= 85 ? 'optimal' : hookPacingScore >= 70 ? 'good' : 'improve',
        detail: `${clipsCount} klip • Durasi ${Math.round(totalDuration)}d • Kecepatan ${avgSpeed}x • Transisi ${transition}`,
      },
      {
        label: 'Tren Format & Subtitle',
        score: visualStyleScore,
        status: visualStyleScore >= 85 ? 'optimal' : visualStyleScore >= 70 ? 'good' : 'improve',
        detail: `Rasio ${aspectRatio} • ${captionsCount} segmen teks (${captionStyle})`,
      },
      {
        label: 'Kualitas Audio & BGM',
        score: audioRetentionScore,
        status: audioRetentionScore >= 85 ? 'optimal' : audioRetentionScore >= 70 ? 'good' : 'improve',
        detail: `BGM: ${bgm} • Audio Ducking: ${ducking ? 'Aktif' : 'Nonaktif'}`,
      },
    ],
    strengths,
    recommendations,
    trendingHashtags: ['#fyp', '#viralindonesia', '#shortscontent', '#capcutpro', '#tipsediting'],
  };
}

function getFallbackHighlights(title?: string, duration: number = 120, transcript?: any[]) {
  const maxDur = Math.max(duration, 60);
  return [
    {
      id: 'clip-1',
      title: '🎯 The Golden Rule (Hook Terkuat)',
      startTime: 4,
      endTime: Math.min(32, maxDur - 10),
      viralScore: 97,
      hookText: 'Kalau kamu cuma ingat satu hal dari video ini, ingat kalimat ini!',
      rationale: 'Retensi 95% di 5 detik pertama. Pembuka kontroversial dan langsung to-the-point.',
      recommendedBgm: 'energetic-phonk',
      captionStyle: 'hormozi-yellow',
      autoCropReframe: 'center-speaker',
    },
    {
      id: 'clip-2',
      title: '💡 Rahasia Terbesar yang Dibongkar',
      startTime: Math.floor(maxDur * 0.35),
      endTime: Math.floor(maxDur * 0.35) + 26,
      viralScore: 93,
      hookText: 'Banyak orang gagal karena melewatkan langkah krusial nomor dua.',
      rationale: 'Storytelling emosional dengan twist yang memancing komentar penonton.',
      recommendedBgm: 'suspense-drone',
      captionStyle: 'neon-cyber',
      autoCropReframe: 'split-podcast',
    },
    {
      id: 'clip-3',
      title: '⚡ Cara Eksekusi Cepat Tanpa Modal',
      startTime: Math.floor(maxDur * 0.65),
      endTime: Math.min(Math.floor(maxDur * 0.65) + 28, maxDur - 2),
      viralScore: 89,
      hookText: 'Terapkan rumus ini dalam 24 jam ke depan dan lihat hasilnya.',
      rationale: 'Actionable step-by-step insight yang sangat mudah dibagikan (shareability tinggi).',
      recommendedBgm: 'upbeat-tech',
      captionStyle: 'karaoke-pop',
      autoCropReframe: 'center-speaker',
    },
  ];
}

function sanitizeUploadedPlan(raw: any, fileName: string | undefined, duration: number, hasSpeech: boolean) {
  const baseName = (fileName || 'Video Unggahan').replace(/\.[^/.]+$/, '');
  const safeDur = Math.max(2, duration);

  const rawClips = Array.isArray(raw?.clips) && raw.clips.length > 0 ? raw.clips : null;
  const clips = rawClips
    ? rawClips
        .map((c: any, idx: number) => {
          const start = Math.max(0, Math.min(safeDur - 1, Number(c.startTime) || 0));
          const end = Math.max(start + 1, Math.min(safeDur, Number(c.endTime) || safeDur));
          return {
            name: c.name || `${baseName} (${idx + 1})`,
            startTime: Number(start.toFixed(2)),
            endTime: Number(end.toFixed(2)),
            speed: Math.max(0.5, Math.min(2.0, Number(c.speed) || 1.0)),
            filter: c.filter || raw?.recommendedFilter || 'none',
            transitionIn: c.transitionIn || (idx === 0 ? 'flash' : 'zoom'),
            zoomPunch: Boolean(c.zoomPunch),
          };
        })
        .filter((c: any) => c.endTime - c.startTime >= 0.8)
    : [
        {
          name: baseName,
          startTime: 0,
          endTime: Number(safeDur.toFixed(2)),
          speed: 1.0,
          filter: 'none',
          transitionIn: 'none',
          zoomPunch: false,
        },
      ];

  const rawCaptions = hasSpeech && Array.isArray(raw?.captions) ? raw.captions : [];
  const captions = rawCaptions
    .map((cap: any) => {
      const start = Math.max(0, Math.min(safeDur - 0.3, Number(cap.start) || 0));
      const end = Math.max(start + 0.3, Math.min(safeDur, Number(cap.end) || start + 1.5));
      return {
        start: Number(start.toFixed(2)),
        end: Number(end.toFixed(2)),
        text: String(cap.text || '').trim(),
      };
    })
    .filter((c: any) => c.text.length > 0);

  return {
    suggestedTitle: raw?.suggestedTitle || baseName,
    clips,
    captions,
    recommendedBgm: raw?.recommendedBgm || 'none',
    recommendedCaptionStyle: raw?.recommendedCaptionStyle || 'hormozi-yellow',
    recommendedFilter: raw?.recommendedFilter || 'none',
    aiSummary: raw?.aiSummary || `AI selesai memproses "${baseName}" (${Math.round(safeDur)}d).`,
  };
}

function getFallbackRevision(prompt: string, currentClip?: any) {
  const lower = (prompt || '').toLowerCase();
  const revision: any = {};
  const appliedActions: string[] = [];

  if (lower.includes('potong') && (lower.includes('akhir') || lower.includes('outro') || lower.includes('belakang'))) {
    revision.trimOutro = 2.0;
    appliedActions.push('memotong 2 detik bagian akhir');
  } else if (lower.includes('hook') || lower.includes('awal') || lower.includes('intro') || lower.includes('jeda')) {
    revision.trimIntro = 2.0;
    appliedActions.push('memotong 2 detik jeda awal');
  }

  if (lower.includes('bagi') || lower.includes('split') || lower.includes('bagian') || lower.includes('dinamis') || lower.includes('cut')) {
    const match = lower.match(/(\d+)\s*(bagian|klip|potong)/);
    revision.splitIntoClips = match ? Math.min(5, Math.max(2, parseInt(match[1], 10))) : 3;
    appliedActions.push(`memecah klip menjadi ${revision.splitIntoClips} bagian`);
  }

  if (lower.includes('cepat') || lower.includes('speed') || lower.includes('1.25') || lower.includes('1.5')) {
    const speedMatch = lower.match(/(1\.\d+|2\.0|0\.\d+)/);
    revision.speedMultiplier = speedMatch ? parseFloat(speedMatch[1]) : 1.25;
    appliedActions.push(`mengatur kecepatan ke ${revision.speedMultiplier}x`);
  } else if (lower.includes('lambat') || lower.includes('slow')) {
    revision.speedMultiplier = 0.75;
    appliedActions.push('melambatkan video ke 0.75x');
  }

  if (lower.includes('zoom') || lower.includes('punch')) {
    revision.addZoomPunches = true;
    revision.transitionIn = 'zoom';
    appliedActions.push('menambahkan efek Zoom Punch');
  }

  if (lower.includes('flash') || lower.includes('putih')) {
    revision.addWhiteFlashTransition = true;
    revision.transitionIn = 'flash';
    appliedActions.push('menerapkan transisi Flash Putih');
  } else if (lower.includes('glitch')) {
    revision.transitionIn = 'glitch';
    appliedActions.push('menerapkan transisi Glitch');
  } else if (lower.includes('dissolve') || lower.includes('halus') || lower.includes('lembut')) {
    revision.transitionIn = 'dissolve';
    appliedActions.push('menerapkan transisi Dissolve');
  }

  if (lower.includes('neon') || lower.includes('cyber')) {
    revision.captionStyle = 'neon-cyber';
    revision.captionColor = '#00F0FF';
    appliedActions.push('mengubah subtitle ke Neon Cyber');
  } else if (lower.includes('karaoke')) {
    revision.captionStyle = 'karaoke-pop';
    revision.captionColor = '#38EF7D';
    appliedActions.push('mengubah subtitle ke Karaoke Glow');
  } else if (lower.includes('minimal')) {
    revision.captionStyle = 'cinematic-minimal';
    revision.captionColor = '#FFFFFF';
    appliedActions.push('mengubah subtitle ke Cinematic Minimal');
  } else if (lower.includes('hormozi') || lower.includes('kuning') || lower.includes('tebal')) {
    revision.captionStyle = 'hormozi-yellow';
    revision.captionColor = '#FFDE00';
    appliedActions.push('mengubah subtitle ke Hormozi Kuning');
  } else if (lower.includes('merah') || lower.includes('marker')) {
    revision.captionStyle = 'red-marker';
    revision.captionColor = '#FF0055';
    appliedActions.push('mengubah subtitle ke Red Marker');
  }

  if (lower.includes('cinematic') || lower.includes('sinematik') || lower.includes('film')) {
    revision.filter = 'cinematic';
    appliedActions.push('menerapkan filter warna Cinematic');
  } else if (lower.includes('teal') || lower.includes('orange')) {
    revision.filter = 'teal-orange';
    appliedActions.push('menerapkan filter Teal & Orange');
  } else if (lower.includes('vibrant') || lower.includes('cerah') || lower.includes('pop')) {
    revision.filter = 'vibrant';
    appliedActions.push('menerapkan filter Vibrant Pop');
  } else if (lower.includes('noir') || lower.includes('hitam putih') || lower.includes('bw')) {
    revision.filter = 'noir';
    appliedActions.push('menerapkan filter Noir B&W');
  } else if (lower.includes('sunset') || lower.includes('hangat') || lower.includes('warm')) {
    revision.filter = 'warm-sunset';
    appliedActions.push('menerapkan filter Warm Sunset');
  }

  if (lower.includes('ducking') || lower.includes('suara') || lower.includes('narasi')) {
    revision.audioDucking = true;
    revision.bgmVolume = 0.25;
    appliedActions.push('mengaktifkan Audio Ducking (BGM 25%)');
  }

  if (lower.includes('phonk')) {
    revision.bgmGenre = 'energetic-phonk';
    appliedActions.push('mengganti BGM ke Energetic Phonk');
  } else if (lower.includes('lofi')) {
    revision.bgmGenre = 'lofi-chill';
    appliedActions.push('mengganti BGM ke Lo-Fi Chill');
  }

  if (lower.includes('9:16') || lower.includes('vertikal') || lower.includes('tiktok') || lower.includes('reels')) {
    revision.reframeMode = '9:16';
    appliedActions.push('mengubah rasio ke 9:16 Vertikal');
  } else if (lower.includes('16:9') || lower.includes('youtube') || lower.includes('horizontal')) {
    revision.reframeMode = '16:9';
    appliedActions.push('mengubah rasio ke 16:9 Horizontal');
  } else if (lower.includes('1:1') || lower.includes('kotak')) {
    revision.reframeMode = '1:1';
    appliedActions.push('mengubah rasio ke 1:1 Kotak');
  } else if (lower.includes('blur')) {
    revision.reframeMode = 'fit-blur';
    appliedActions.push('mengaktifkan mode Fit + Background Blur');
  }

  if (appliedActions.length === 0) {
    revision.addZoomPunches = true;
    revision.filter = 'cinematic';
    revision.audioDucking = true;
    appliedActions.push('mengoptimasi filter Cinematic, Zoom Punch, dan Audio Ducking');
  }

  revision.aiNotes = `Berhasil ${appliedActions.join(', ')} pada klip "${currentClip?.name || 'Timeline'}".`;
  return revision;
}

// Endpoint: Download real 64-bit Windows GUI Executable (.exe) launcher
app.get('/api/download/windows-exe', (req, res) => {
  try {
    const queryUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const host = req.get('host') || `localhost:${PORT}`;
    const protocol = req.headers['x-forwarded-proto'] === 'https' || req.protocol === 'https' ? 'https' : 'http';
    const fallbackUrl = `${protocol}://${host}/`;
    const targetUrl = queryUrl || fallbackUrl;

    const exeBuffer = buildWindowsLauncherExe(targetUrl);
    res.setHeader('Content-Type', 'application/vnd.microsoft.portable-executable');
    res.setHeader('Content-Disposition', 'attachment; filename="ClipCraft-AI-Windows.exe"');
    res.setHeader('Content-Length', String(exeBuffer.length));
    res.setHeader('Cache-Control', 'no-store');
    return res.send(exeBuffer);
  } catch (err: any) {
    console.error('Error building Windows .exe:', err);
    return res.status(500).json({ error: 'Gagal membuat file installer Windows (.exe).' });
  }
});

// Setup Vite middleware in dev or static files in production
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const httpServer = http.createServer(app);

  if (!isProd) {
    const disableHmr = process.env.DISABLE_HMR === 'true';

    if (disableHmr) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript');
        res.send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {
  close() { this.parentNode?.removeChild(this); }
}
`);
      });
    }

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        ws: disableHmr ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ClipCraft Studio Server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
