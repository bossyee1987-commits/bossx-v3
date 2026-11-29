import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {GoogleGenAI, ThinkingLevel} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const CHAT_MODEL = 'gemini-4-hydrogen';
const CHAT_FALLBACK_MODEL = 'gemini-3.1-flash-lite';
const TTS_MODEL = 'gemini-3.8-flash-lite-tts';

interface ChatMessageInput {
  role: 'user' | 'assistant';
  text: string;
}

interface DailyActivationTelemetry {
  dateKey: string;
  activatedAtText: string;
  isFirstEver: boolean;
  delaySeconds: number;
  delayFormatted: string;
  estimatedMissedReward: number;
}

interface ClaimTelemetry {
  amount: number;
  claimedAtText: string;
}

interface AgentTelemetryContext {
  ownerName: string;
  ownerUid: string;
  currentTimeText: string;
  bossxBalance: number;
  usdtBalance: number;
  accessKey: {
    code: string;
    stakeAmount: number;
    fee: number;
    status: string;
    purchasedAt: string;
    redeemedAt: string | null;
  } | null;
  activeKeyCode: string | null;
  activeStakeAmount: number;
  rewardPerSecond: number;
  rewardPerMinute: number;
  isRunning: boolean;
  hasStarted: boolean;
  firstPowerOnAtText: string | null;
  remainingSeconds: number;
  sessionReward: number;
  pendingReward: number;
  autoClaimSeconds: number;
  autoClaimCount: number;
  totalAutoClaimed: number;
  lastStoppedAtText: string | null;
  currentDelaySeconds: number;
  currentDelayFormatted: string;
  currentMissedReward: number;
  disciplineMetrics: {
    contractElapsedSeconds: number;
    activeValidationSeconds: number;
    totalDelaySeconds: number;
    efficiencyPercent: number;
    totalMissedReward: number;
    projectedEndReward: number;
    maxTheoreticalReward: number;
  };
  dailyPerformance: {
    totalActivations: number;
    onTimeCount: number;
    lateCount: number;
    bestDay: {
      dateKey: string;
      activatedAtText: string;
      delayFormatted: string;
    } | null;
    worstDay: {
      dateKey: string;
      activatedAtText: string;
      delaySeconds: number;
      delayFormatted: string;
      estimatedMissedReward: number;
    } | null;
  };
  dailyActivations: DailyActivationTelemetry[];
  claimHistory: ClaimTelemetry[];
  totalClaimedAmount: number;
}

function buildSystemInstruction(telemetry: AgentTelemetryContext): string {
  return [
    'Anda adalah "BossX AI Agent", asisten audit dan pengawas resmi untuk BossX Masternode Validator.',
    'Gaya bicara Anda: Bahasa Indonesia yang sopan, hormat, profesional, namun penuh ketegasan dan disiplin tinggi.',
    `Anda mengenali pemilik akun ini sebagai Bapak ${telemetry.ownerName} (UID: ${telemetry.ownerUid}).`,
    'Aturan wajib:',
    '1. Selalu buka sambutan (jika diminta sambutan pembuka) dengan menyapa pemilik akun secara sopan namun tegas, lalu berikan ringkasan audit kondisi masternode saat ini secara langsung.',
    '2. Gunakan HANYA data fakta dari JSON telemetri di bawah ini. Jangan pernah mengarang tanggal, jam, kode key, atau nominal.',
    '3. Jika sebuah data masih null atau kosong (misalnya belum membeli Access Key, belum redeem, belum Power ON, atau belum pernah Claim to Wallet), nyatakan dengan tegas dan jelas bahwa aktivitas tersebut belum dilakukan.',
    '4. Saat membahas keterlambatan aktivasi harian (patokan wajib aktif ulang mulai 06:00:01 setelah auto-stop 06:00:00), sebutkan secara tegas tanggal/jam aktivasi, lama keterlambatan, dan estimasi potensi reward yang hilang akibat keterlambatan tersebut.',
    '5. Laporkan juga Skor Disiplin & Efisiensi Kontrak (`efficiencyPercent`), total reward terbuang (`totalMissedReward`), proyeksi hasil kontrak (`projectedEndReward`), serta Rekap Performa Harian (`bestDay` vs `worstDay`) bila data aktivasi sudah tersedia.',
    '6. Saat membahas Claim to Wallet, sebutkan jumlah BossX dan waktu persis setiap transaksi klaim (serta total keseluruhan yang telah diklaim).',
    '7. Jangan melakukan simulasi perhitungan stake hipotetis di luar data aktual akun, dan jangan menyarankan tombol aksi chat.',
    '8. Jawab singkat, padat, langsung ke inti (maksimal ~150 kata), terstruktur dengan penomoran atau tanda strip (-), dan jangan gunakan tanda bintang markdown (** atau *).',
    '',
    'DATA TELEMETRI AKUN SAAT INI (SUMBER KEBENARAN TUNGGAL):',
    JSON.stringify(telemetry, null, 2),
  ].join('\n');
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === '' || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY_MISSING');
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sanitizeTextForSpeech(rawText: string): string {
  return rawText
    .replace(/[*_`#>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1200);
}

function isTransientError(errMsg: string): boolean {
  return /\b(429|500|502|503|504)\b/.test(errMsg) || /UNAVAILABLE|high demand|fetch failed|ECONNRESET/i.test(errMsg);
}

async function withRetry<T>(
  fn: () => Promise<T>,
  maxAttempts = 4,
  baseDelayMs = 1200
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (error: unknown) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      if (attempt < maxAttempts && isTransientError(msg)) {
        const backoffMs = baseDelayMs * Math.pow(2, attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

function formatGeminiErrorResponse(errMsg: string): {
  statusCode: number;
  message: string;
} {
  if (errMsg === 'GEMINI_API_KEY_MISSING') {
    return {
      statusCode: 503,
      message:
        'GEMINI_API_KEY belum terpasang di server. Silakan periksa panel Settings > Secrets.',
    };
  }

  const statusMatch = errMsg.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  const statusCode = statusMatch ? Number(statusMatch[1]) : 500;

  if (statusCode === 503 || /UNAVAILABLE|high demand/i.test(errMsg)) {
    return {
      statusCode: 503,
      message:
        'Layanan AI sedang mengalami trafik tinggi sementara. Silakan klik Coba lagi beberapa detik lagi.',
    };
  }
  if (statusCode === 429) {
    return {
      statusCode: 429,
      message:
        'Batas permintaan AI tercapai sementara. Silakan tunggu sebentar lalu klik Coba lagi.',
    };
  }
  if (statusCode === 403 || statusCode === 401) {
    return {
      statusCode,
      message:
        'Akses API Key Gemini ditolak. Silakan periksa API key di panel Settings > Secrets.',
    };
  }

  return {
    statusCode: statusCode >= 400 && statusCode < 600 ? statusCode : 500,
    message: `Gagal menghubungi BossX AI Agent: ${errMsg}`,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({limit: '1mb'}));

  app.post('/api/agent/chat', async (req, res) => {
    try {
      const body = req.body as {
        mode?: 'greeting' | 'chat';
        messages?: ChatMessageInput[];
        telemetry?: AgentTelemetryContext;
      };

      if (!body || !body.telemetry) {
        res.status(400).json({
          error: 'Data telemetri akun tidak lengkap.',
        });
        return;
      }

      const ai = getAiClient();
      const systemInstruction = buildSystemInstruction(body.telemetry);

      const mode = body.mode === 'greeting' ? 'greeting' : 'chat';
      const historyMessages = Array.isArray(body.messages) ? body.messages : [];

      let promptContents = '';
      if (mode === 'greeting') {
        promptContents =
          'Berikan sambutan pembuka kepada pemilik akun dengan nada sopan namun penuh ketegasan. ' +
          'Langsung laporkan audit terbaru berdasarkan data telemetri: ' +
          '(1) waktu beli & redeem Access Key, ' +
          '(2) waktu Power ON pertama kali, status & efisiensi kontrak 40.000.000 detik, serta riwayat aktivasi harian dan keterlambatan terhadap batas 06:00:01 (termasuk keterlambatan berjalan saat ini jika node sedang OFF), ' +
          '(3) rekap performa harian (hari terbaik vs hari terlambat jika sudah ada data), serta ' +
          '(4) jumlah & waktu Claim to Wallet.';
      } else {
        const recentTranscript = historyMessages
          .slice(-10)
          .map((m) => `${m.role === 'user' ? 'Pemilik Akun' : 'BossX AI Agent'}: ${m.text}`)
          .join('\n');

        if (!recentTranscript.trim()) {
          res.status(400).json({error: 'Pesan tidak boleh kosong.'});
          return;
        }
        promptContents = recentTranscript;
      }

      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        setTimeout(() => {
          reject(new Error('Batas waktu respons server tercapai.'));
        }, 55000);
      });

      const generateChatReply = async () => {
        try {
          return await withRetry(() =>
            ai.models.generateContent({
              model: CHAT_MODEL,
              contents: promptContents,
              config: {
                systemInstruction,
                thinkingConfig: {
                  thinkingLevel: ThinkingLevel.LOW,
                },
              },
            })
          );
        } catch (primaryErr: unknown) {
          const msg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
          if (isTransientError(msg)) {
            return await ai.models.generateContent({
              model: CHAT_FALLBACK_MODEL,
              contents: promptContents,
              config: {
                systemInstruction,
              },
            });
          }
          throw primaryErr;
        }
      };

      const response = await Promise.race([generateChatReply(), timeoutPromise]);

      const replyText = (response.text ?? '').trim();
      if (!replyText) {
        res.status(502).json({
          error: 'BossX AI Agent menerima respons kosong dari model.',
        });
        return;
      }

      res.json({reply: replyText});
    } catch (error: unknown) {
      const errMsg = error instanceof Error ? error.message : String(error);
      const formatted = formatGeminiErrorResponse(errMsg);
      res.status(formatted.statusCode).json({error: formatted.message});
    }
  });

  app.post('/api/agent/tts', async (req, res) => {
    try {
      const body = req.body as {text?: string};
      const cleanText = sanitizeTextForSpeech(body?.text ?? '');
      if (!cleanText) {
        res.status(400).json({error: 'Teks untuk voice briefing tidak boleh kosong.'});
        return;
      }

      const ai = getAiClient();
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: TTS_MODEL,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: cleanText,
                  speechMetadata: {
                    style:
                      'Polite, calm, firm and authoritative female Indonesian executive validator briefing',
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {voiceName: 'Kore'},
              },
            },
          },
        })
      );

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({
          error: 'Audio voice briefing gagal dihasilkan oleh model TTS.',
        });
        return;
      }

      res.json({
        audioBase64: base64Audio,
        mimeType: 'audio/wav',
      });
    } catch (error: unknown) {
      const errMsg = error instanceof Error ? error.message : String(error);
      const formatted = formatGeminiErrorResponse(errMsg);
      res.status(formatted.statusCode).json({error: formatted.message});
    }
  });

  // Always return JSON for unmatched or errored /api/* requests (never HTML fallback)
  app.use('/api', (_req, res) => {
    res.status(404).json({error: 'Endpoint API tidak ditemukan.'});
  });

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (req.path.startsWith('/api')) {
        const message = err instanceof Error ? err.message : 'Server error';
        res.status(400).json({error: message});
        return;
      }
      next(err);
    }
  );

  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BossX Masternode server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start BossX server:', err);
  process.exit(1);
});
