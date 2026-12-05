import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import pkg from "pg";
const { Pool } = pkg;
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";
import {
  PIN_ALGORITHM,
  extractBearerToken,
  getPinThrottleState,
  hashPinServer,
  isValidPinFormat,
  isValidUnlockToken,
  issueUnlockToken,
  recordFailedPinAttempt,
  resetPinAttempts,
  revokeUnlockToken,
  verifyPinServer,
} from "./server/pinSecurity.ts";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: "6mb" }));

const DEFAULT_NEON_REST_URL =
  "https://ep-cold-wave-bctepioz.apirest.c-16.us-east-1.aws.neon.tech/neondb/rest/v1";

function getValidatedNeonRestUrl(): string {
  const raw = process.env.NEON_REST_API_URL || DEFAULT_NEON_REST_URL;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") {
      return DEFAULT_NEON_REST_URL;
    }
    return parsed.toString().replace(/\/$/, "");
  } catch {
    return DEFAULT_NEON_REST_URL;
  }
}

const neonRestUrl = getValidatedNeonRestUrl();
const neonRestToken = process.env.NEON_REST_API_TOKEN || "";

let pool: pkg.Pool | null = null;
if (process.env.DATABASE_URL) {
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });
}

const EXPECTED_TABLES = [
  "journal_entries",
  "journal_prompts",
  "journal_entry_prompts",
  "journal_entry_context",
  "personal_milestones",
  "gratitude_items",
  "ai_insights",
  "app_security_settings",
];

let detectedTables: string[] = [];

interface JournalEntryContextPayload {
  journal_entry_id?: number;
  sleep_quality: number | null;
  energy_level: number | null;
  stress_level: number | null;
  activities: string[];
  notes: string;
  created_at?: string;
  updated_at?: string;
}

interface GratitudeItemPayload {
  id?: number;
  journal_entry_id?: number;
  item_text: string;
  position: number;
  created_at?: string;
}

interface JournalEntry {
  id: number;
  entry_date: string;
  entry_title?: string;
  journal_content: string;
  mood_score: number;
  mood_label?: string;
  mood_emoji?: string;
  is_pinned: boolean;
  created_at: string;
  context?: JournalEntryContextPayload | null;
  prompt?: {
    id: number;
    slug?: string;
    title: string;
    prompt_text: string;
    category?: string;
  } | null;
  gratitude_items?: GratitudeItemPayload[];
}

const MOOD_CATEGORY_DEFAULTS: Record<string, { score: number; emoji: string }> = {
  "Sangat Bahagia": { score: 5, emoji: "🥰" },
  Bersemangat: { score: 5, emoji: "🤩" },
  Bersyukur: { score: 5, emoji: "🙏" },
  Bahagia: { score: 4, emoji: "😊" },
  Tenang: { score: 4, emoji: "😌" },
  Netral: { score: 3, emoji: "😐" },
  Lelah: { score: 2, emoji: "😮‍💨" },
  Cemas: { score: 2, emoji: "😰" },
  Kecewa: { score: 2, emoji: "😞" },
  Sedih: { score: 2, emoji: "😔" },
  Kesal: { score: 1, emoji: "😤" },
  Terpuruk: { score: 1, emoji: "😭" },
};

const VALID_INSIGHT_TYPES = new Set([
  "mood_analysis",
  "reflection",
  "pattern_insight",
  "weekly_summary",
  "monthly_summary",
]);

function scoreToDefaultEmoji(score: number): string {
  if (score >= 5) return "🥰";
  if (score === 4) return "😊";
  if (score === 3) return "😐";
  if (score === 2) return "😔";
  return "😭";
}

function scoreToDefaultLabel(score: number): string {
  if (score >= 5) return "Sangat Bahagia";
  if (score === 4) return "Bahagia";
  if (score === 3) return "Netral";
  if (score === 2) return "Sedih";
  return "Terpuruk";
}

function formatPgDate(val: any): string {
  if (!val) return "";
  if (val instanceof Date) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, "0");
    const d = String(val.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return String(val).split("T")[0];
}

function packServerJournalContent(
  htmlContent: string,
  meta: { title?: string; moodLabel?: string; moodEmoji?: string }
): string {
  const cleanContent = htmlContent.replace(/^<!--htk:[\s\S]*?-->\s*/i, "").trim();
  const payload: Record<string, string> = {};
  if (meta.title && meta.title.trim()) payload.title = meta.title.trim().slice(0, 160);
  if (meta.moodLabel && meta.moodLabel.trim()) payload.moodLabel = meta.moodLabel.trim().slice(0, 60);
  if (meta.moodEmoji && meta.moodEmoji.trim()) payload.moodEmoji = meta.moodEmoji.trim().slice(0, 16);

  if (Object.keys(payload).length === 0) return cleanContent;
  const json = JSON.stringify(payload).replace(/-->/g, "--\\u003e");
  return `<!--htk:${json}-->\n${cleanContent}`;
}

const customEmojiMap = new Map<number, string>();

function unpackServerJournalRow(row: any): JournalEntry {
  const raw = String(row.journal_content || "");
  const match = raw.match(/^<!--htk:([\s\S]*?)-->\s*([\s\S]*)$/);
  let title = "";
  let moodLabel: string | undefined;
  let moodEmoji: string | undefined;
  let htmlContent = raw;

  if (match) {
    try {
      const parsed = JSON.parse(match[1]);
      if (typeof parsed.title === "string") title = parsed.title;
      if (typeof parsed.moodLabel === "string") moodLabel = parsed.moodLabel;
      if (typeof parsed.moodEmoji === "string") moodEmoji = parsed.moodEmoji;
      htmlContent = match[2] || "";
    } catch {
      // Keep raw content if metadata comment is malformed
    }
  }

  const score = Number(row.mood_score) || 3;
  const resolvedLabel = moodLabel || scoreToDefaultLabel(score);
  const resolvedEmoji = moodEmoji || customEmojiMap.get(Number(row.id)) || scoreToDefaultEmoji(score);

  return {
    id: Number(row.id),
    entry_date: formatPgDate(row.entry_date),
    entry_title: title || row.entry_title || "",
    journal_content: htmlContent,
    mood_score: score,
    mood_label: resolvedLabel,
    mood_emoji: resolvedEmoji,
    is_pinned: Boolean(row.is_pinned),
    created_at: row.created_at,
  };
}

function extractTitleFromRawContent(raw: string): string {
  const match = String(raw || "").match(/^<!--htk:([\s\S]*?)-->/);
  if (!match) return "";
  try {
    const parsed = JSON.parse(match[1]);
    return typeof parsed.title === "string" ? parsed.title : "";
  } catch {
    return "";
  }
}

// In-memory fallbacks when DATABASE_URL is not configured
let memoryEntries: JournalEntry[] = [];
let memoryPrompts = [
  {
    id: 1,
    slug: "gratitude-highlight",
    title: "Tiga Hal yang Disyukuri",
    prompt_text: "Tiga hal kecil apa yang membuat harimu terasa lebih ringan atau patut disyukuri hari ini?",
    category: "gratitude",
    is_active: true,
  },
  {
    id: 2,
    slug: "evening-reflection",
    title: "Refleksi Sebelum Tidur",
    prompt_text: "Perasaan apa yang paling dominan hari ini, dan apa yang ingin kamu lepaskan sebelum beristirahat?",
    category: "reflection",
    is_active: true,
  },
  {
    id: 3,
    slug: "self-kindness",
    title: "Pesan Lembut untuk Diri Sendiri",
    prompt_text: "Jika sahabat terdekatmu mengalami hari sepertimu hari ini, kata-kata lembut apa yang akan kamu sampaikan kepadanya?",
    category: "self_care",
    is_active: true,
  },
];
let memoryMilestones: any[] = [];
let memoryInsights: any[] = [];
let memorySecurity = {
  pin_enabled: false,
  pin_hash: null as string | null,
  pin_salt: null as string | null,
  pin_algorithm: PIN_ALGORITHM,
};

// Read-only inspection of the already-migrated public schema (never creates/alters/truncates tables)
async function inspectPublicSchema(): Promise<string[]> {
  if (!pool) return [];
  try {
    const res = await pool.query(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
       ORDER BY table_name`
    );
    detectedTables = res.rows.map((r: any) => String(r.table_name));
    const missing = EXPECTED_TABLES.filter((t) => !detectedTables.includes(t));
    if (missing.length === 0) {
      console.log("Verified all 8 Neon PostgreSQL tables in public schema.");
    } else {
      console.warn("Detected public tables:", detectedTables, "| Missing:", missing);
    }
    return detectedTables;
  } catch (err) {
    console.error("Failed to inspect Neon DB schema:", err);
    return [];
  }
}
inspectPublicSchema();

async function neonRestFetch(subPath: string, options: RequestInit = {}) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (neonRestToken) {
    headers["Authorization"] = `Bearer ${neonRestToken}`;
  }
  return fetch(`${neonRestUrl}${subPath}`, {
    ...options,
    headers,
  });
}

async function isNeonRestReady(): Promise<{ ready: boolean; status: number; detail: string }> {
  try {
    const res = await neonRestFetch("/journal_entries?select=id&limit=1", { method: "GET" });
    if (res.ok) {
      return { ready: true, status: res.status, detail: "Terhubung ke Neon Data API (REST) dengan sukses." };
    }
    const text = await res.text();
    return {
      ready: false,
      status: res.status,
      detail: text || `HTTP ${res.status}`,
    };
  } catch (err: any) {
    return { ready: false, status: 0, detail: err.message || "Network error" };
  }
}

function getClientThrottleKey(req: express.Request): string {
  const fwd = req.headers["x-forwarded-for"];
  const ip = typeof fwd === "string" ? fwd.split(",")[0].trim() : req.ip || "local";
  return `pin:${ip}`;
}

async function getSecurityRow(): Promise<{
  pin_enabled: boolean;
  pin_hash: string | null;
  pin_salt: string | null;
  pin_algorithm: string;
}> {
  if (!pool) {
    return memorySecurity;
  }
  const res = await pool.query(
    `SELECT pin_enabled, pin_hash, pin_salt, pin_algorithm
     FROM app_security_settings
     WHERE id = 1`
  );
  if (res.rows.length === 0) {
    await pool.query(
      `INSERT INTO app_security_settings (id, pin_enabled)
       VALUES (1, false)
       ON CONFLICT (id) DO NOTHING`
    );
    return {
      pin_enabled: false,
      pin_hash: null,
      pin_salt: null,
      pin_algorithm: PIN_ALGORITHM,
    };
  }
  const r = res.rows[0];
  return {
    pin_enabled: Boolean(r.pin_enabled),
    pin_hash: r.pin_hash || null,
    pin_salt: r.pin_salt || null,
    pin_algorithm: r.pin_algorithm || PIN_ALGORITHM,
  };
}

async function requireAppUnlocked(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  try {
    const sec = await getSecurityRow();
    if (!sec.pin_enabled) {
      return next();
    }
    const token = extractBearerToken(req.headers.authorization);
    if (isValidUnlockToken(token)) {
      return next();
    }
    return res.status(401).json({
      error: "Buku harian terkunci. Masukkan PIN untuk melanjutkan.",
      locked: true,
    });
  } catch (err: any) {
    console.error("Security check error:", err);
    return res.status(500).json({ error: "Gagal memeriksa status keamanan aplikasi." });
  }
}

function isTransientGeminiError(err: any): boolean {
  const msg = String(err?.message || err || "");
  return (
    err?.status === 503 ||
    err?.status === 429 ||
    msg.includes("503") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("high demand") ||
    msg.includes("RESOURCE_EXHAUSTED")
  );
}

function formatGeminiError(err: any): { status: number; message: string } {
  const msg = String(err?.message || err || "");
  if (
    err?.status === 503 ||
    msg.includes("503") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("high demand")
  ) {
    return {
      status: 503,
      message: "Server AI sedang mengalami lonjakan permintaan sementara. Silakan coba lagi sebentar lagi.",
    };
  }
  if (err?.status === 429 || msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message: "Batas permintaan AI sementara tercapai. Tunggu beberapa detik lalu coba lagi.",
    };
  }
  return {
    status: 500,
    message: "Terjadi kendala saat menghubungi layanan AI. Silakan coba lagi.",
  };
}

async function generateTextWithRetry(params: {
  contents: any;
  config?: any;
  primaryModel?: string;
  fallbackModel?: string;
}): Promise<{ response: any; modelName: string }> {
  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });

  const primary = params.primaryModel || "gemini-4-hydrogen";
  const fallback = params.fallbackModel || "gemini-3.1-flash-lite";
  const modelsToTry = [primary, primary, fallback];

  let lastErr: any;
  for (let i = 0; i < modelsToTry.length; i++) {
    const model = modelsToTry[i];
    try {
      const response = await ai.models.generateContent({
        model,
        contents: params.contents,
        config: params.config,
      });
      return { response, modelName: model };
    } catch (err: any) {
      lastErr = err;
      if (!isTransientGeminiError(err) || i === modelsToTry.length - 1) {
        throw err;
      }
      const delayMs = 500 * Math.pow(2, i);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastErr;
}

async function analyzeMoodWithAI(
  moodText: string
): Promise<{ score: number; label: string; emoji: string }> {
  const exactPreset = Object.keys(MOOD_CATEGORY_DEFAULTS).find(
    (k) => k.toLowerCase() === moodText.trim().toLowerCase()
  );
  if (exactPreset) {
    const preset = MOOD_CATEGORY_DEFAULTS[exactPreset];
    return { score: preset.score, label: exactPreset, emoji: preset.emoji };
  }

  try {
    const prompt = `Analisis deskripsi suasana hati berikut (bisa mengandung typo, singkatan gaul, atau huruf besar/kecil yang tidak konsisten): "${moodText}".
Kategorikan secara akurat ke salah satu dari 12 label berikut (pilih yang paling tepat mewakili nuansa perasaannya):
- "Sangat Bahagia" (skor 5)
- "Bersemangat" (skor 5)
- "Bersyukur" (skor 5)
- "Bahagia" (skor 4)
- "Tenang" (skor 4)
- "Netral" (skor 3)
- "Lelah" (skor 2)
- "Cemas" (skor 2)
- "Kecewa" (skor 2)
- "Sedih" (skor 2)
- "Kesal" (skor 1)
- "Terpuruk" (skor 1)

Tentukan:
1. label: salah satu dari 12 label di atas (persis sesuai ejaan).
2. score: integer 1 sampai 5 yang sesuai.
3. emoji: satu emoji ekspresif yang paling mewakili perasaan tersebut.

Berikan dalam format JSON.`;

    const { response } = await generateTextWithRetry({
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            label: { type: Type.STRING, description: "Kategori perasaan (dari 12 pilihan)" },
            score: { type: Type.INTEGER, description: "Skor mood dari 1 sampai 5" },
            emoji: { type: Type.STRING, description: "Emoji representatif" },
          },
          required: ["label", "score", "emoji"],
        },
      },
    });

    const data = JSON.parse(response.text || '{"label": "Netral", "score": 3, "emoji": "😐"}');
    let score = Number(data.score) || 3;
    if (score < 1) score = 1;
    if (score > 5) score = 5;
    const label = String(data.label || scoreToDefaultLabel(score)).trim();
    return { score, label, emoji: data.emoji || scoreToDefaultEmoji(score) };
  } catch (err) {
    console.error("AI mood analysis fallback:", err);
    const lower = moodText.toLowerCase();
    if (/(syukur|bersyukur|alhamdulillah|grateful|blessed|terima kasih)/.test(lower)) {
      return { score: 5, label: "Bersyukur", emoji: "🙏" };
    }
    if (/(semangat|antusias|excited|gas|hype|motivasi|membara)/.test(lower)) {
      return { score: 5, label: "Bersemangat", emoji: "🤩" };
    }
    if (/(sangat senang|sangat bahagia|happy bgt|seneng bgt|gembira bgt|bahagia sekali)/.test(lower)) {
      return { score: 5, label: "Sangat Bahagia", emoji: "🥰" };
    }
    if (/(tenang|damai|lega|adem|nyaman|rileks|kalem)/.test(lower)) {
      return { score: 4, label: "Tenang", emoji: "😌" };
    }
    if (/(senang|seneng|bahagia|seru|mantap|happy|gembira|baik|lumayan|ok)/.test(lower)) {
      return { score: 4, label: "Bahagia", emoji: "😊" };
    }
    if (/(kecewa|kcewa|nyesel|menyesal|patah hati|dikhianati|gak sesuai|gagal)/.test(lower)) {
      return { score: 2, label: "Kecewa", emoji: "😞" };
    }
    if (/(cemas|gelisah|khawatir|takut|overthinking|deg-degan|panik|gugup)/.test(lower)) {
      return { score: 2, label: "Cemas", emoji: "😰" };
    }
    if (/(lelah|capek|cape|kcapek|penat|ngantuk|burnout|letih)/.test(lower)) {
      return { score: 2, label: "Lelah", emoji: "😮‍💨" };
    }
    if (/(kesal|marah|jengkel|sebal|sebel|emosi|dongkol|benci)/.test(lower)) {
      return { score: 1, label: "Kesal", emoji: "😤" };
    }
    if (/(suram|depresi|menangis|nangis|hancur|parah|terpuruk|putus asa)/.test(lower)) {
      return { score: 1, label: "Terpuruk", emoji: "😭" };
    }
    if (/(sedih|galau|badmood|murung|sepi|kesepian|rindu|kangen)/.test(lower)) {
      return { score: 2, label: "Sedih", emoji: "😔" };
    }
    return { score: 3, label: "Netral", emoji: "😐" };
  }
}

function isValidDateString(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function parseRating1To5(val: any): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  if (!Number.isInteger(n) || n < 1 || n > 5) return null;
  return n;
}

function sanitizeContextInput(raw: any): JournalEntryContextPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const sleep_quality = parseRating1To5(raw.sleep_quality);
  const energy_level = parseRating1To5(raw.energy_level);
  const stress_level = parseRating1To5(raw.stress_level);
  const activities = Array.isArray(raw.activities)
    ? Array.from(
        new Set(
          raw.activities
            .map((a: any) => (typeof a === "string" ? a.trim().slice(0, 40) : ""))
            .filter(Boolean)
        )
      ).slice(0, 15) as string[]
    : [];
  const notes = typeof raw.notes === "string" ? raw.notes.trim().slice(0, 1000) : "";

  if (
    sleep_quality === null &&
    energy_level === null &&
    stress_level === null &&
    activities.length === 0 &&
    !notes
  ) {
    return null;
  }

  return { sleep_quality, energy_level, stress_level, activities, notes };
}

function sanitizeGratitudeInput(raw: any): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item: any) =>
      typeof item === "string"
        ? item.trim()
        : item && typeof item.item_text === "string"
        ? item.item_text.trim()
        : ""
    )
    .filter(Boolean)
    .map((text: string) => text.slice(0, 300))
    .slice(0, 12);
}

async function hydrateJournalRows(rawRows: any[]): Promise<JournalEntry[]> {
  const unpacked = rawRows.map(unpackServerJournalRow);
  if (!pool || unpacked.length === 0) {
    return unpacked;
  }

  const ids = unpacked.map((e) => e.id);
  const [contextRes, promptRes, gratitudeRes] = await Promise.all([
    pool.query(
      `SELECT journal_entry_id, sleep_quality, energy_level, stress_level, activities, notes, created_at, updated_at
       FROM journal_entry_context
       WHERE journal_entry_id = ANY($1::int[])`,
      [ids]
    ),
    pool.query(
      `SELECT jep.journal_entry_id, jp.id, jp.slug, jp.title, jp.prompt_text, jp.category
       FROM journal_entry_prompts jep
       JOIN journal_prompts jp ON jp.id = jep.prompt_id
       WHERE jep.journal_entry_id = ANY($1::int[])`,
      [ids]
    ),
    pool.query(
      `SELECT id, journal_entry_id, item_text, position, created_at
       FROM gratitude_items
       WHERE journal_entry_id = ANY($1::int[])
       ORDER BY position ASC, id ASC`,
      [ids]
    ),
  ]);

  const contextByEntry = new Map<number, JournalEntryContextPayload>();
  for (const r of contextRes.rows) {
    contextByEntry.set(Number(r.journal_entry_id), {
      journal_entry_id: Number(r.journal_entry_id),
      sleep_quality: r.sleep_quality !== null ? Number(r.sleep_quality) : null,
      energy_level: r.energy_level !== null ? Number(r.energy_level) : null,
      stress_level: r.stress_level !== null ? Number(r.stress_level) : null,
      activities: Array.isArray(r.activities) ? r.activities : [],
      notes: r.notes || "",
      created_at: r.created_at,
      updated_at: r.updated_at,
    });
  }

  const promptByEntry = new Map<number, JournalEntry["prompt"]>();
  for (const r of promptRes.rows) {
    promptByEntry.set(Number(r.journal_entry_id), {
      id: Number(r.id),
      slug: r.slug,
      title: r.title,
      prompt_text: r.prompt_text,
      category: r.category,
    });
  }

  const gratitudeByEntry = new Map<number, GratitudeItemPayload[]>();
  for (const r of gratitudeRes.rows) {
    const eid = Number(r.journal_entry_id);
    const list = gratitudeByEntry.get(eid) || [];
    list.push({
      id: Number(r.id),
      journal_entry_id: eid,
      item_text: r.item_text,
      position: Number(r.position),
      created_at: r.created_at,
    });
    gratitudeByEntry.set(eid, list);
  }

  return unpacked.map((entry) => ({
    ...entry,
    context: contextByEntry.get(entry.id) || null,
    prompt: promptByEntry.get(entry.id) || null,
    gratitude_items: gratitudeByEntry.get(entry.id) || [],
  }));
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/^<!--htk:[\s\S]*?-->\s*/i, "")
    .replace(/<img[^>]*>/gi, " [gambar] ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

function computePatternSummaryFromEntries(entries: JournalEntry[]) {
  const bucketMap = (
    getter: (ctx: JournalEntryContextPayload) => number | null,
    labels: { low: string; mid: string; high: string }
  ) => {
    const buckets: Record<string, number[]> = {
      [labels.low]: [],
      [labels.mid]: [],
      [labels.high]: [],
    };
    for (const e of entries) {
      if (!e.context) continue;
      const val = getter(e.context);
      if (val === null || val === undefined) continue;
      if (val <= 2) buckets[labels.low].push(e.mood_score);
      else if (val === 3) buckets[labels.mid].push(e.mood_score);
      else buckets[labels.high].push(e.mood_score);
    }
    return Object.entries(buckets).map(([bucket, scores]) => ({
      bucket,
      count: scores.length,
      avg_mood:
        scores.length > 0
          ? Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(2))
          : 0,
    }));
  };

  const actMap = new Map<string, number[]>();
  let entriesWithContext = 0;
  let gratitudeCount = 0;
  let pinnedCount = 0;

  for (const e of entries) {
    if (e.is_pinned) pinnedCount++;
    if (e.gratitude_items) gratitudeCount += e.gratitude_items.length;
    if (e.context) {
      entriesWithContext++;
      for (const act of e.context.activities || []) {
        const list = actMap.get(act) || [];
        list.push(e.mood_score);
        actMap.set(act, list);
      }
    }
  }

  const by_activity = Array.from(actMap.entries())
    .map(([activity, scores]) => ({
      activity,
      count: scores.length,
      avg_mood: Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(2)),
    }))
    .sort((a, b) => b.count - a.count || b.avg_mood - a.avg_mood)
    .slice(0, 10);

  const overall_avg_mood =
    entries.length > 0
      ? Number(
          (entries.reduce((acc, e) => acc + Number(e.mood_score), 0) / entries.length).toFixed(2)
        )
      : null;

  return {
    total_entries: entries.length,
    entries_with_context: entriesWithContext,
    pinned_count: pinnedCount,
    gratitude_count: gratitudeCount,
    overall_avg_mood,
    by_sleep: bucketMap((c) => c.sleep_quality, {
      low: "Tidur Kurang (1–2)",
      mid: "Tidur Cukup (3)",
      high: "Tidur Nyenyak (4–5)",
    }),
    by_energy: bucketMap((c) => c.energy_level, {
      low: "Energi Rendah (1–2)",
      mid: "Energi Sedang (3)",
      high: "Energi Tinggi (4–5)",
    }),
    by_stress: bucketMap((c) => c.stress_level, {
      low: "Stres Rendah (1–2)",
      mid: "Stres Sedang (3)",
      high: "Stres Tinggi (4–5)",
    }),
    by_activity,
  };
}

// ============================================================================
// PUBLIC / PRE-UNLOCK ROUTES
// ============================================================================

app.get("/api/db/status", async (_req, res) => {
  const sqlCode = `-- Referensi skema Neon PostgreSQL (HATIKITA_DATABASE_DEFINITION.md)
-- Tabel utama: journal_entries (+ is_pinned), journal_prompts,
-- journal_entry_prompts, journal_entry_context, personal_milestones,
-- gratitude_items, ai_insights, app_security_settings`;

  if (pool) {
    try {
      const tables = await inspectPublicSchema();
      return res.json({
        connected: true,
        mode: "postgres",
        restEndpoint: neonRestUrl,
        message: `Terhubung langsung ke Neon PostgreSQL (${tables.length} tabel terverifikasi di schema public).`,
        tablesDetected: tables,
        sqlCode,
      });
    } catch (err: any) {
      return res.json({
        connected: false,
        mode: "memory",
        restEndpoint: neonRestUrl,
        message: `Koneksi DATABASE_URL gagal: ${err.message}. Menggunakan mode lokal sementara.`,
        sqlCode,
      });
    }
  }

  const restCheck = await isNeonRestReady();
  if (restCheck.ready) {
    return res.json({
      connected: true,
      mode: "rest",
      restEndpoint: neonRestUrl,
      message: restCheck.detail,
      sqlCode,
    });
  }

  const needsJwt = restCheck.status === 401;
  return res.json({
    connected: false,
    mode: "memory",
    restEndpoint: neonRestUrl,
    restStatus: restCheck.status,
    message: needsJwt
      ? `Endpoint Neon Data API merespons HTTP 401. Tambahkan DATABASE_URL di Secrets agar seluruh relasi Neon PostgreSQL aktif.`
      : `Neon DB belum terhubung (HTTP ${restCheck.status}). Menggunakan penyimpanan sementara.`,
    sqlCode,
  });
});

app.get("/api/security/status", async (req, res) => {
  try {
    const sec = await getSecurityRow();
    const throttle = getPinThrottleState(getClientThrottleKey(req));
    const token = extractBearerToken(req.headers.authorization);
    const unlocked = !sec.pin_enabled || isValidUnlockToken(token);

    return res.json({
      pin_enabled: sec.pin_enabled,
      unlocked,
      remaining_attempts: throttle.remainingAttempts,
      locked_until_ms: throttle.lockedUntilMs,
      algorithm: sec.pin_algorithm || PIN_ALGORITHM,
    });
  } catch (err: any) {
    console.error("Failed to read security status:", err);
    return res.status(500).json({ error: "Gagal memeriksa status kunci PIN." });
  }
});

app.post("/api/security/verify", async (req, res) => {
  const { pin } = req.body || {};
  if (typeof pin !== "string" || !isValidPinFormat(pin.trim())) {
    return res.status(400).json({ error: "PIN harus berupa 4 hingga 8 digit angka." });
  }

  const clientKey = getClientThrottleKey(req);
  const throttle = getPinThrottleState(clientKey);
  if (!throttle.allowed) {
    return res.status(429).json({
      error: `Terlalu banyak percobaan gagal. Coba lagi dalam ${throttle.retryAfterSec} detik.`,
      locked_until_ms: throttle.lockedUntilMs,
      retry_after_sec: throttle.retryAfterSec,
      remaining_attempts: 0,
    });
  }

  try {
    const sec = await getSecurityRow();
    if (!sec.pin_enabled) {
      return res.json({ unlocked: true, sessionToken: null });
    }

    const ok = verifyPinServer(pin.trim(), sec.pin_hash, sec.pin_salt, sec.pin_algorithm);
    if (!ok) {
      const failState = recordFailedPinAttempt(clientKey);
      const status = failState.lockedUntilMs > 0 ? 429 : 401;
      return res.status(status).json({
        error:
          failState.lockedUntilMs > 0
            ? `PIN salah 5 kali. Terkunci sementara selama ${failState.retryAfterSec} detik.`
            : `PIN tidak cocok. Sisa ${failState.remainingAttempts} percobaan.`,
        remaining_attempts: failState.remainingAttempts,
        locked_until_ms: failState.lockedUntilMs,
        retry_after_sec: failState.retryAfterSec,
      });
    }

    resetPinAttempts(clientKey);
    const sessionToken = issueUnlockToken();
    return res.json({
      unlocked: true,
      sessionToken,
      remaining_attempts: 5,
      locked_until_ms: 0,
    });
  } catch (err: any) {
    console.error("PIN verify error:", err);
    return res.status(500).json({ error: "Gagal memverifikasi PIN di server." });
  }
});

app.post("/api/security/lock", (req, res) => {
  const token = extractBearerToken(req.headers.authorization);
  revokeUnlockToken(token);
  return res.json({ unlocked: false });
});

app.post("/api/security/pin", async (req, res) => {
  const { currentPin, newPin } = req.body || {};
  if (typeof newPin !== "string" || !isValidPinFormat(newPin.trim())) {
    return res.status(400).json({ error: "PIN baru harus terdiri dari 4 hingga 8 digit angka." });
  }

  const clientKey = getClientThrottleKey(req);
  try {
    const sec = await getSecurityRow();
    if (sec.pin_enabled) {
      const throttle = getPinThrottleState(clientKey);
      if (!throttle.allowed) {
        return res.status(429).json({
          error: `Terlalu banyak percobaan gagal. Coba lagi dalam ${throttle.retryAfterSec} detik.`,
          locked_until_ms: throttle.lockedUntilMs,
          remaining_attempts: 0,
        });
      }
      if (typeof currentPin !== "string" || !isValidPinFormat(currentPin.trim())) {
        return res.status(400).json({ error: "Masukkan PIN saat ini yang valid untuk mengganti PIN." });
      }
      const match = verifyPinServer(
        currentPin.trim(),
        sec.pin_hash,
        sec.pin_salt,
        sec.pin_algorithm
      );
      if (!match) {
        const failState = recordFailedPinAttempt(clientKey);
        return res.status(failState.lockedUntilMs > 0 ? 429 : 401).json({
          error:
            failState.lockedUntilMs > 0
              ? `PIN saat ini salah terlalu banyak. Coba lagi dalam ${failState.retryAfterSec} detik.`
              : `PIN saat ini tidak sesuai. Sisa ${failState.remainingAttempts} percobaan.`,
          remaining_attempts: failState.remainingAttempts,
          locked_until_ms: failState.lockedUntilMs,
        });
      }
      resetPinAttempts(clientKey);
    }

    const hashed = hashPinServer(newPin.trim());
    if (pool) {
      await pool.query(
        `INSERT INTO app_security_settings (id, pin_enabled, pin_hash, pin_salt, pin_algorithm, updated_at)
         VALUES (1, true, $1, $2, $3, NOW())
         ON CONFLICT (id) DO UPDATE
         SET pin_enabled = true,
             pin_hash = EXCLUDED.pin_hash,
             pin_salt = EXCLUDED.pin_salt,
             pin_algorithm = EXCLUDED.pin_algorithm,
             updated_at = NOW()`,
        [hashed.hash, hashed.salt, hashed.algorithm]
      );
    } else {
      memorySecurity = {
        pin_enabled: true,
        pin_hash: hashed.hash,
        pin_salt: hashed.salt,
        pin_algorithm: hashed.algorithm,
      };
    }

    const sessionToken = issueUnlockToken();
    return res.json({
      pin_enabled: true,
      unlocked: true,
      sessionToken,
      algorithm: hashed.algorithm,
    });
  } catch (err: any) {
    console.error("Failed to save PIN:", err);
    return res.status(500).json({ error: "Gagal menyimpan pengaturan PIN." });
  }
});

app.delete("/api/security/pin", async (req, res) => {
  const { currentPin } = req.body || {};
  const clientKey = getClientThrottleKey(req);

  try {
    const sec = await getSecurityRow();
    if (!sec.pin_enabled) {
      return res.json({ pin_enabled: false });
    }

    const throttle = getPinThrottleState(clientKey);
    if (!throttle.allowed) {
      return res.status(429).json({
        error: `Terlalu banyak percobaan gagal. Coba lagi dalam ${throttle.retryAfterSec} detik.`,
        locked_until_ms: throttle.lockedUntilMs,
        remaining_attempts: 0,
      });
    }

    if (typeof currentPin !== "string" || !isValidPinFormat(currentPin.trim())) {
      return res.status(400).json({ error: "Masukkan PIN saat ini untuk menonaktifkan gembok." });
    }

    const match = verifyPinServer(
      currentPin.trim(),
      sec.pin_hash,
      sec.pin_salt,
      sec.pin_algorithm
    );
    if (!match) {
      const failState = recordFailedPinAttempt(clientKey);
      return res.status(failState.lockedUntilMs > 0 ? 429 : 401).json({
        error:
          failState.lockedUntilMs > 0
            ? `PIN salah terlalu banyak. Coba lagi dalam ${failState.retryAfterSec} detik.`
            : `PIN tidak cocok. Sisa ${failState.remainingAttempts} percobaan.`,
        remaining_attempts: failState.remainingAttempts,
        locked_until_ms: failState.lockedUntilMs,
      });
    }

    resetPinAttempts(clientKey);
    if (pool) {
      await pool.query(
        `UPDATE app_security_settings
         SET pin_enabled = false, pin_hash = NULL, pin_salt = NULL, updated_at = NOW()
         WHERE id = 1`
      );
    } else {
      memorySecurity = {
        pin_enabled: false,
        pin_hash: null,
        pin_salt: null,
        pin_algorithm: PIN_ALGORITHM,
      };
    }

    return res.json({ pin_enabled: false, unlocked: true });
  } catch (err: any) {
    console.error("Failed to disable PIN:", err);
    return res.status(500).json({ error: "Gagal menonaktifkan PIN." });
  }
});

// ============================================================================
// PROTECTED APPLICATION ROUTES (require unlock when PIN is enabled)
// ============================================================================

app.get("/api/prompts", requireAppUnlocked, async (_req, res) => {
  if (pool) {
    try {
      const result = await pool.query(
        `SELECT id, slug, title, prompt_text, category, is_active, created_at
         FROM journal_prompts
         WHERE is_active = true
         ORDER BY category ASC, title ASC`
      );
      return res.json(
        result.rows.map((r: any) => ({
          id: Number(r.id),
          slug: r.slug,
          title: r.title,
          prompt_text: r.prompt_text,
          category: r.category,
          is_active: Boolean(r.is_active),
          created_at: r.created_at,
        }))
      );
    } catch (err: any) {
      console.error("Error fetching prompts:", err);
      return res.status(500).json({ error: "Gagal memuat daftar pemantik jurnal." });
    }
  }
  return res.json(memoryPrompts);
});

app.get("/api/journals/on-this-day", requireAppUnlocked, async (req, res) => {
  const dateParam =
    typeof req.query.date === "string" && isValidDateString(req.query.date)
      ? req.query.date
      : formatPgDate(new Date());
  const [year, month, day] = dateParam.split("-").map(Number);

  if (pool) {
    try {
      const exactRes = await pool.query(
        `SELECT id, entry_date, journal_content, mood_score, is_pinned, created_at
         FROM journal_entries
         WHERE EXTRACT(MONTH FROM entry_date) = $1
           AND EXTRACT(DAY FROM entry_date) = $2
           AND EXTRACT(YEAR FROM entry_date) < $3
         ORDER BY entry_date DESC, id DESC`,
        [month, day, year]
      );

      const fallbackRes = await pool.query(
        `SELECT id, entry_date, journal_content, mood_score, is_pinned, created_at
         FROM journal_entries
         WHERE EXTRACT(DAY FROM entry_date) = $1
           AND entry_date < $2::date
           AND NOT (EXTRACT(MONTH FROM entry_date) = $3 AND EXTRACT(YEAR FROM entry_date) < $4)
         ORDER BY entry_date DESC, id DESC
         LIMIT 10`,
        [day, dateParam, month, year]
      );

      const [exact_years, same_day_other_months] = await Promise.all([
        hydrateJournalRows(exactRes.rows),
        hydrateJournalRows(fallbackRes.rows),
      ]);

      return res.json({ date: dateParam, exact_years, same_day_other_months });
    } catch (err: any) {
      console.error("Error fetching On This Day entries:", err);
      return res.status(500).json({ error: "Gagal memuat kenangan On This Day." });
    }
  }

  const exact_years = memoryEntries.filter((e) => {
    const [ey, em, ed] = e.entry_date.split("-").map(Number);
    return em === month && ed === day && ey < year;
  });
  const same_day_other_months = memoryEntries.filter((e) => {
    const [ey, em, ed] = e.entry_date.split("-").map(Number);
    return ed === day && e.entry_date < dateParam && !(em === month && ey < year);
  });
  return res.json({ date: dateParam, exact_years, same_day_other_months });
});

app.get("/api/journals", requireAppUnlocked, async (_req, res) => {
  if (pool) {
    try {
      const result = await pool.query(
        `SELECT id, entry_date, journal_content, mood_score, is_pinned, created_at
         FROM journal_entries
         ORDER BY is_pinned DESC, entry_date DESC, id DESC`
      );
      const hydrated = await hydrateJournalRows(result.rows);
      return res.json(hydrated);
    } catch (err: any) {
      console.error("Error fetching journals from Neon DB:", err);
      return res.status(500).json({ error: err.message });
    }
  }

  const formatted = memoryEntries.map((e) => unpackServerJournalRow(e));
  return res.json(
    formatted.sort(
      (a, b) =>
        Number(b.is_pinned) - Number(a.is_pinned) ||
        b.entry_date.localeCompare(a.entry_date) ||
        b.id - a.id
    )
  );
});

app.post("/api/journals", requireAppUnlocked, async (req, res) => {
  const {
    entry_date,
    entry_title,
    journal_content,
    mood_text,
    is_pinned,
    context,
    prompt_id,
    gratitude_items,
  } = req.body || {};

  if (
    typeof entry_date !== "string" ||
    !isValidDateString(entry_date) ||
    typeof journal_content !== "string" ||
    !journal_content.trim() ||
    typeof mood_text !== "string" ||
    !mood_text.trim()
  ) {
    return res.status(400).json({
      error: "Tanggal (YYYY-MM-DD), isi jurnal, dan suasana hati wajib diisi dengan valid.",
    });
  }

  const trimmedTitle = typeof entry_title === "string" ? entry_title.trim().slice(0, 160) : "";
  const trimmedContent = journal_content.trim().slice(0, 500000);
  const pinnedFlag = Boolean(is_pinned);
  const cleanContext = sanitizeContextInput(context);
  const cleanGratitude = sanitizeGratitudeInput(gratitude_items);
  const parsedPromptId =
    prompt_id !== null && prompt_id !== undefined && Number.isInteger(Number(prompt_id)) && Number(prompt_id) > 0
      ? Number(prompt_id)
      : null;

  const analyzed = await analyzeMoodWithAI(mood_text.trim().slice(0, 300));
  const mood_score = analyzed.score;
  const packedContent = packServerJournalContent(trimmedContent, {
    title: trimmedTitle,
    moodLabel: analyzed.label,
    moodEmoji: analyzed.emoji,
  });

  if (pool) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const insertRes = await client.query(
        `INSERT INTO journal_entries (entry_date, journal_content, mood_score, is_pinned)
         VALUES ($1, $2, $3, $4)
         RETURNING id, entry_date, journal_content, mood_score, is_pinned, created_at`,
        [entry_date, packedContent, mood_score, pinnedFlag]
      );
      const row = insertRes.rows[0];
      const entryId = Number(row.id);

      if (parsedPromptId !== null) {
        const promptCheck = await client.query(
          `SELECT id FROM journal_prompts WHERE id = $1`,
          [parsedPromptId]
        );
        if (promptCheck.rows.length > 0) {
          await client.query(
            `INSERT INTO journal_entry_prompts (journal_entry_id, prompt_id)
             VALUES ($1, $2)
             ON CONFLICT (journal_entry_id) DO UPDATE SET prompt_id = EXCLUDED.prompt_id`,
            [entryId, parsedPromptId]
          );
        }
      }

      if (cleanContext) {
        await client.query(
          `INSERT INTO journal_entry_context
           (journal_entry_id, sleep_quality, energy_level, stress_level, activities, notes)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            entryId,
            cleanContext.sleep_quality,
            cleanContext.energy_level,
            cleanContext.stress_level,
            cleanContext.activities,
            cleanContext.notes || null,
          ]
        );
      }

      for (let i = 0; i < cleanGratitude.length; i++) {
        await client.query(
          `INSERT INTO gratitude_items (journal_entry_id, item_text, position)
           VALUES ($1, $2, $3)`,
          [entryId, cleanGratitude[i], i + 1]
        );
      }

      await client.query("COMMIT");
      customEmojiMap.set(entryId, analyzed.emoji);

      const [hydrated] = await hydrateJournalRows([row]);
      return res.status(201).json(hydrated);
    } catch (err: any) {
      await client.query("ROLLBACK");
      console.error("Error inserting journal transactionally:", err);
      return res.status(500).json({ error: err.message || "Gagal menyimpan jurnal ke database." });
    } finally {
      client.release();
    }
  }

  const promptMatch = parsedPromptId
    ? memoryPrompts.find((p) => p.id === parsedPromptId) || null
    : null;
  const newEntry: JournalEntry = {
    id: Date.now(),
    entry_date,
    entry_title: trimmedTitle,
    journal_content: trimmedContent,
    mood_score,
    mood_label: analyzed.label,
    mood_emoji: analyzed.emoji,
    is_pinned: pinnedFlag,
    created_at: new Date().toISOString(),
    context: cleanContext,
    prompt: promptMatch,
    gratitude_items: cleanGratitude.map((t, idx) => ({ item_text: t, position: idx + 1 })),
  };
  memoryEntries.unshift(newEntry);
  return res.status(201).json(newEntry);
});

app.patch("/api/journals/:id/pin", requireAppUnlocked, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "ID jurnal tidak valid." });
  }

  const { is_pinned } = req.body || {};
  if (typeof is_pinned !== "boolean") {
    return res.status(400).json({ error: "Nilai is_pinned (boolean) wajib disertakan." });
  }

  if (pool) {
    try {
      const result = await pool.query(
        `UPDATE journal_entries SET is_pinned = $1 WHERE id = $2 RETURNING id, is_pinned`,
        [is_pinned, id]
      );
      if (result.rowCount === 0) {
        return res.status(404).json({ error: "Catatan tidak ditemukan." });
      }
      return res.json({
        id: Number(result.rows[0].id),
        is_pinned: Boolean(result.rows[0].is_pinned),
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  }

  const idx = memoryEntries.findIndex((e) => e.id === id);
  if (idx === -1) return res.status(404).json({ error: "Catatan tidak ditemukan." });
  memoryEntries[idx].is_pinned = is_pinned;
  return res.json({ id, is_pinned });
});

app.patch("/api/journals/:id", requireAppUnlocked, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "ID jurnal tidak valid." });
  }

  const {
    entry_date,
    entry_title,
    journal_content,
    mood_text,
    existing_mood_label,
    existing_mood_emoji,
    is_pinned,
    context,
    prompt_id,
    gratitude_items,
  } = req.body || {};

  if (
    typeof entry_date !== "string" ||
    !isValidDateString(entry_date) ||
    typeof journal_content !== "string" ||
    !journal_content.trim()
  ) {
    return res.status(400).json({ error: "Tanggal dan isi jurnal wajib diisi." });
  }

  const trimmedTitle = typeof entry_title === "string" ? entry_title.trim().slice(0, 160) : "";
  const trimmedContent = journal_content.trim().slice(0, 500000);
  let analyzed: { score: number; label: string; emoji: string } | null = null;
  if (typeof mood_text === "string" && mood_text.trim()) {
    analyzed = await analyzeMoodWithAI(mood_text.trim().slice(0, 300));
  }

  const packedContent = packServerJournalContent(trimmedContent, {
    title: trimmedTitle,
    moodLabel: analyzed ? analyzed.label : existing_mood_label,
    moodEmoji: analyzed ? analyzed.emoji : existing_mood_emoji,
  });

  if (pool) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const fields: string[] = ["entry_date = $1", "journal_content = $2"];
      const params: any[] = [entry_date, packedContent];
      let paramIdx = 3;

      if (analyzed) {
        fields.push(`mood_score = $${paramIdx++}`);
        params.push(analyzed.score);
      }
      if (typeof is_pinned === "boolean") {
        fields.push(`is_pinned = $${paramIdx++}`);
        params.push(is_pinned);
      }
      params.push(id);

      const updateRes = await client.query(
        `UPDATE journal_entries SET ${fields.join(", ")} WHERE id = $${paramIdx}
         RETURNING id, entry_date, journal_content, mood_score, is_pinned, created_at`,
        params
      );

      if (updateRes.rowCount === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Catatan tidak ditemukan." });
      }
      const row = updateRes.rows[0];

      if (context !== undefined) {
        const cleanContext = sanitizeContextInput(context);
        if (cleanContext) {
          await client.query(
            `INSERT INTO journal_entry_context
             (journal_entry_id, sleep_quality, energy_level, stress_level, activities, notes, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, NOW())
             ON CONFLICT (journal_entry_id) DO UPDATE
             SET sleep_quality = EXCLUDED.sleep_quality,
                 energy_level = EXCLUDED.energy_level,
                 stress_level = EXCLUDED.stress_level,
                 activities = EXCLUDED.activities,
                 notes = EXCLUDED.notes,
                 updated_at = NOW()`,
            [
              id,
              cleanContext.sleep_quality,
              cleanContext.energy_level,
              cleanContext.stress_level,
              cleanContext.activities,
              cleanContext.notes || null,
            ]
          );
        } else {
          await client.query(`DELETE FROM journal_entry_context WHERE journal_entry_id = $1`, [id]);
        }
      }

      if (prompt_id !== undefined) {
        if (prompt_id === null) {
          await client.query(`DELETE FROM journal_entry_prompts WHERE journal_entry_id = $1`, [id]);
        } else if (Number.isInteger(Number(prompt_id)) && Number(prompt_id) > 0) {
          await client.query(
            `INSERT INTO journal_entry_prompts (journal_entry_id, prompt_id)
             VALUES ($1, $2)
             ON CONFLICT (journal_entry_id) DO UPDATE SET prompt_id = EXCLUDED.prompt_id`,
            [id, Number(prompt_id)]
          );
        }
      }

      if (gratitude_items !== undefined) {
        await client.query(`DELETE FROM gratitude_items WHERE journal_entry_id = $1`, [id]);
        const cleanGratitude = sanitizeGratitudeInput(gratitude_items);
        for (let i = 0; i < cleanGratitude.length; i++) {
          await client.query(
            `INSERT INTO gratitude_items (journal_entry_id, item_text, position)
             VALUES ($1, $2, $3)`,
            [id, cleanGratitude[i], i + 1]
          );
        }
      }

      await client.query("COMMIT");
      if (analyzed) customEmojiMap.set(id, analyzed.emoji);
      const [hydrated] = await hydrateJournalRows([row]);
      return res.json(hydrated);
    } catch (err: any) {
      await client.query("ROLLBACK");
      console.error("Error updating journal transactionally:", err);
      return res.status(500).json({ error: err.message });
    } finally {
      client.release();
    }
  }

  const idx = memoryEntries.findIndex((e) => e.id === id);
  if (idx === -1) {
    return res.status(404).json({ error: "Catatan tidak ditemukan." });
  }
  const existing = memoryEntries[idx];
  const updatedEntry: JournalEntry = {
    ...existing,
    entry_date,
    entry_title: trimmedTitle,
    journal_content: trimmedContent,
    mood_score: analyzed ? analyzed.score : existing.mood_score,
    mood_label: analyzed ? analyzed.label : existing.mood_label || scoreToDefaultLabel(existing.mood_score),
    mood_emoji: analyzed ? analyzed.emoji : existing.mood_emoji || scoreToDefaultEmoji(existing.mood_score),
    is_pinned: typeof is_pinned === "boolean" ? is_pinned : existing.is_pinned,
    context: context !== undefined ? sanitizeContextInput(context) : existing.context,
    gratitude_items:
      gratitude_items !== undefined
        ? sanitizeGratitudeInput(gratitude_items).map((t, i) => ({ item_text: t, position: i + 1 }))
        : existing.gratitude_items,
  };
  memoryEntries[idx] = updatedEntry;
  return res.json(updatedEntry);
});

app.delete("/api/journals/:id", requireAppUnlocked, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "ID jurnal tidak valid." });
  }

  if (pool) {
    try {
      await pool.query("DELETE FROM journal_entries WHERE id = $1", [id]);
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  }

  memoryEntries = memoryEntries.filter((e) => e.id !== id);
  return res.json({ success: true });
});

// ============================================================================
// PERSONAL MILESTONES & MEMORY TIMELINE
// ============================================================================

app.get("/api/milestones", requireAppUnlocked, async (_req, res) => {
  if (pool) {
    try {
      const result = await pool.query(
        `SELECT pm.id, pm.title, pm.description, pm.milestone_date, pm.category,
                pm.journal_entry_id, pm.created_at,
                je.entry_date AS linked_entry_date,
                je.journal_content AS linked_entry_content
         FROM personal_milestones pm
         LEFT JOIN journal_entries je ON je.id = pm.journal_entry_id
         ORDER BY pm.milestone_date DESC, pm.id DESC`
      );
      return res.json(
        result.rows.map((r: any) => ({
          id: Number(r.id),
          title: r.title,
          description: r.description || null,
          milestone_date: formatPgDate(r.milestone_date),
          category: r.category || "personal",
          journal_entry_id: r.journal_entry_id !== null ? Number(r.journal_entry_id) : null,
          created_at: r.created_at,
          linked_entry_date: r.linked_entry_date ? formatPgDate(r.linked_entry_date) : null,
          linked_entry_title: r.linked_entry_content
            ? extractTitleFromRawContent(r.linked_entry_content) || null
            : null,
        }))
      );
    } catch (err: any) {
      console.error("Error fetching milestones:", err);
      return res.status(500).json({ error: "Gagal memuat daftar pencapaian." });
    }
  }
  return res.json(memoryMilestones);
});

app.post("/api/milestones", requireAppUnlocked, async (req, res) => {
  const { title, description, milestone_date, category, journal_entry_id } = req.body || {};
  if (
    typeof title !== "string" ||
    !title.trim() ||
    typeof milestone_date !== "string" ||
    !isValidDateString(milestone_date)
  ) {
    return res.status(400).json({ error: "Judul dan tanggal pencapaian (YYYY-MM-DD) wajib diisi." });
  }

  const cleanTitle = title.trim().slice(0, 180);
  const cleanDesc = typeof description === "string" && description.trim() ? description.trim().slice(0, 2000) : null;
  const cleanCat = typeof category === "string" && category.trim() ? category.trim().slice(0, 40) : "personal";
  const linkedId =
    journal_entry_id !== null &&
    journal_entry_id !== undefined &&
    journal_entry_id !== "" &&
    Number.isInteger(Number(journal_entry_id)) &&
    Number(journal_entry_id) > 0
      ? Number(journal_entry_id)
      : null;

  if (pool) {
    try {
      if (linkedId !== null) {
        const check = await pool.query(`SELECT id FROM journal_entries WHERE id = $1`, [linkedId]);
        if (check.rows.length === 0) {
          return res.status(400).json({ error: "Entri jurnal yang ditautkan tidak ditemukan." });
        }
      }

      const result = await pool.query(
        `INSERT INTO personal_milestones (title, description, milestone_date, category, journal_entry_id)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, title, description, milestone_date, category, journal_entry_id, created_at`,
        [cleanTitle, cleanDesc, milestone_date, cleanCat, linkedId]
      );
      const r = result.rows[0];
      return res.status(201).json({
        id: Number(r.id),
        title: r.title,
        description: r.description,
        milestone_date: formatPgDate(r.milestone_date),
        category: r.category,
        journal_entry_id: r.journal_entry_id !== null ? Number(r.journal_entry_id) : null,
        created_at: r.created_at,
      });
    } catch (err: any) {
      console.error("Error creating milestone:", err);
      return res.status(500).json({ error: err.message });
    }
  }

  const m = {
    id: Date.now(),
    title: cleanTitle,
    description: cleanDesc,
    milestone_date,
    category: cleanCat,
    journal_entry_id: linkedId,
    created_at: new Date().toISOString(),
  };
  memoryMilestones.unshift(m);
  return res.status(201).json(m);
});

app.patch("/api/milestones/:id", requireAppUnlocked, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "ID pencapaian tidak valid." });
  }

  const { title, description, milestone_date, category, journal_entry_id } = req.body || {};
  if (
    typeof title !== "string" ||
    !title.trim() ||
    typeof milestone_date !== "string" ||
    !isValidDateString(milestone_date)
  ) {
    return res.status(400).json({ error: "Judul dan tanggal pencapaian wajib diisi." });
  }

  const cleanTitle = title.trim().slice(0, 180);
  const cleanDesc = typeof description === "string" && description.trim() ? description.trim().slice(0, 2000) : null;
  const cleanCat = typeof category === "string" && category.trim() ? category.trim().slice(0, 40) : "personal";
  const linkedId =
    journal_entry_id !== null &&
    journal_entry_id !== undefined &&
    journal_entry_id !== "" &&
    Number.isInteger(Number(journal_entry_id)) &&
    Number(journal_entry_id) > 0
      ? Number(journal_entry_id)
      : null;

  if (pool) {
    try {
      const result = await pool.query(
        `UPDATE personal_milestones
         SET title = $1, description = $2, milestone_date = $3, category = $4, journal_entry_id = $5
         WHERE id = $6
         RETURNING id, title, description, milestone_date, category, journal_entry_id, created_at`,
        [cleanTitle, cleanDesc, milestone_date, cleanCat, linkedId, id]
      );
      if (result.rowCount === 0) {
        return res.status(404).json({ error: "Pencapaian tidak ditemukan." });
      }
      const r = result.rows[0];
      return res.json({
        id: Number(r.id),
        title: r.title,
        description: r.description,
        milestone_date: formatPgDate(r.milestone_date),
        category: r.category,
        journal_entry_id: r.journal_entry_id !== null ? Number(r.journal_entry_id) : null,
        created_at: r.created_at,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  }

  const idx = memoryMilestones.findIndex((m) => m.id === id);
  if (idx === -1) return res.status(404).json({ error: "Pencapaian tidak ditemukan." });
  memoryMilestones[idx] = {
    ...memoryMilestones[idx],
    title: cleanTitle,
    description: cleanDesc,
    milestone_date,
    category: cleanCat,
    journal_entry_id: linkedId,
  };
  return res.json(memoryMilestones[idx]);
});

app.delete("/api/milestones/:id", requireAppUnlocked, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "ID pencapaian tidak valid." });
  }
  if (pool) {
    try {
      await pool.query(`DELETE FROM personal_milestones WHERE id = $1`, [id]);
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  }
  memoryMilestones = memoryMilestones.filter((m) => m.id !== id);
  return res.json({ success: true });
});

app.get("/api/timeline", requireAppUnlocked, async (_req, res) => {
  try {
    let entries: JournalEntry[] = [];
    let milestones: any[] = [];

    if (pool) {
      const [entriesRes, milestonesRes] = await Promise.all([
        pool.query(
          `SELECT id, entry_date, journal_content, mood_score, is_pinned, created_at
           FROM journal_entries
           ORDER BY entry_date DESC, id DESC`
        ),
        pool.query(
          `SELECT pm.id, pm.title, pm.description, pm.milestone_date, pm.category,
                  pm.journal_entry_id, pm.created_at,
                  je.entry_date AS linked_entry_date,
                  je.journal_content AS linked_entry_content
           FROM personal_milestones pm
           LEFT JOIN journal_entries je ON je.id = pm.journal_entry_id
           ORDER BY pm.milestone_date DESC, pm.id DESC`
        ),
      ]);
      entries = await hydrateJournalRows(entriesRes.rows);
      milestones = milestonesRes.rows.map((r: any) => ({
        id: Number(r.id),
        title: r.title,
        description: r.description || null,
        milestone_date: formatPgDate(r.milestone_date),
        category: r.category || "personal",
        journal_entry_id: r.journal_entry_id !== null ? Number(r.journal_entry_id) : null,
        created_at: r.created_at,
        linked_entry_date: r.linked_entry_date ? formatPgDate(r.linked_entry_date) : null,
        linked_entry_title: r.linked_entry_content
          ? extractTitleFromRawContent(r.linked_entry_content) || null
          : null,
      }));
    } else {
      entries = memoryEntries;
      milestones = memoryMilestones;
    }

    const items = [
      ...entries.map((entry) => ({
        uid: `journal-${entry.id}`,
        item_type: "journal" as const,
        date: entry.entry_date,
        entry,
      })),
      ...milestones.map((milestone) => ({
        uid: `milestone-${milestone.id}`,
        item_type: "milestone" as const,
        date: milestone.milestone_date,
        milestone,
      })),
    ].sort((a, b) => b.date.localeCompare(a.date));

    return res.json({
      items,
      total_entries: entries.length,
      total_milestones: milestones.length,
    });
  } catch (err: any) {
    console.error("Error building timeline:", err);
    return res.status(500).json({ error: "Gagal memuat linimasa kenangan." });
  }
});

// ============================================================================
// AI INSIGHTS & MOOD PATTERN ANALYTICS
// ============================================================================

app.get("/api/insights", requireAppUnlocked, async (_req, res) => {
  if (pool) {
    try {
      const result = await pool.query(
        `SELECT ai.id, ai.journal_entry_id, ai.insight_type, ai.period_start, ai.period_end,
                ai.content, ai.model_name, ai.created_at,
                je.entry_date, je.journal_content
         FROM ai_insights ai
         LEFT JOIN journal_entries je ON je.id = ai.journal_entry_id
         ORDER BY ai.created_at DESC, ai.id DESC`
      );
      return res.json(
        result.rows.map((r: any) => ({
          id: Number(r.id),
          journal_entry_id: r.journal_entry_id !== null ? Number(r.journal_entry_id) : null,
          insight_type: r.insight_type,
          period_start: r.period_start ? formatPgDate(r.period_start) : null,
          period_end: r.period_end ? formatPgDate(r.period_end) : null,
          content: r.content,
          model_name: r.model_name || null,
          created_at: r.created_at,
          entry_date: r.entry_date ? formatPgDate(r.entry_date) : null,
          entry_title: r.journal_content
            ? extractTitleFromRawContent(r.journal_content) || null
            : null,
        }))
      );
    } catch (err: any) {
      console.error("Error fetching insights:", err);
      return res.status(500).json({ error: "Gagal memuat daftar insight AI." });
    }
  }
  return res.json(memoryInsights);
});

app.post("/api/insights", requireAppUnlocked, async (req, res) => {
  const { journal_entry_id, insight_type, period_start, period_end, content, model_name } =
    req.body || {};

  if (typeof insight_type !== "string" || !VALID_INSIGHT_TYPES.has(insight_type)) {
    return res.status(400).json({ error: "Tipe insight AI tidak valid." });
  }
  if (typeof content !== "string" || !content.trim()) {
    return res.status(400).json({ error: "Isi insight wajib disertakan." });
  }

  const pStart =
    typeof period_start === "string" && isValidDateString(period_start) ? period_start : null;
  const pEnd =
    typeof period_end === "string" && isValidDateString(period_end) ? period_end : null;
  if (pStart && pEnd && pEnd < pStart) {
    return res.status(400).json({
      error: "Tanggal akhir periode tidak boleh lebih awal dari tanggal mulai.",
    });
  }

  const entryId =
    journal_entry_id !== null &&
    journal_entry_id !== undefined &&
    Number.isInteger(Number(journal_entry_id)) &&
    Number(journal_entry_id) > 0
      ? Number(journal_entry_id)
      : null;

  const cleanContent = content.trim().slice(0, 10000);
  const cleanModel =
    typeof model_name === "string" && model_name.trim() ? model_name.trim().slice(0, 80) : null;

  if (pool) {
    try {
      const result = await pool.query(
        `INSERT INTO ai_insights
         (journal_entry_id, insight_type, period_start, period_end, content, model_name)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, journal_entry_id, insight_type, period_start, period_end, content, model_name, created_at`,
        [entryId, insight_type, pStart, pEnd, cleanContent, cleanModel]
      );
      const r = result.rows[0];
      return res.status(201).json({
        id: Number(r.id),
        journal_entry_id: r.journal_entry_id !== null ? Number(r.journal_entry_id) : null,
        insight_type: r.insight_type,
        period_start: r.period_start ? formatPgDate(r.period_start) : null,
        period_end: r.period_end ? formatPgDate(r.period_end) : null,
        content: r.content,
        model_name: r.model_name,
        created_at: r.created_at,
      });
    } catch (err: any) {
      console.error("Error saving AI insight:", err);
      return res.status(500).json({ error: err.message });
    }
  }

  const saved = {
    id: Date.now(),
    journal_entry_id: entryId,
    insight_type,
    period_start: pStart,
    period_end: pEnd,
    content: cleanContent,
    model_name: cleanModel,
    created_at: new Date().toISOString(),
  };
  memoryInsights.unshift(saved);
  return res.status(201).json(saved);
});

app.delete("/api/insights/:id", requireAppUnlocked, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "ID insight tidak valid." });
  }
  if (pool) {
    try {
      await pool.query(`DELETE FROM ai_insights WHERE id = $1`, [id]);
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  }
  memoryInsights = memoryInsights.filter((i) => i.id !== id);
  return res.json({ success: true });
});

app.get("/api/analytics/mood-patterns", requireAppUnlocked, async (_req, res) => {
  try {
    let entries: JournalEntry[] = memoryEntries;
    if (pool) {
      const result = await pool.query(
        `SELECT id, entry_date, journal_content, mood_score, is_pinned, created_at
         FROM journal_entries
         ORDER BY entry_date DESC, id DESC`
      );
      entries = await hydrateJournalRows(result.rows);
    }
    return res.json(computePatternSummaryFromEntries(entries));
  } catch (err: any) {
    console.error("Error aggregating mood patterns:", err);
    return res.status(500).json({ error: "Gagal menganalisis pola suasana hati." });
  }
});

// ============================================================================
// JOURNAL EXPORT BUNDLE (PDF / JSON / CSV)
// ============================================================================

app.get("/api/export", requireAppUnlocked, async (req, res) => {
  const startDate =
    typeof req.query.startDate === "string" && isValidDateString(req.query.startDate)
      ? req.query.startDate
      : null;
  const endDate =
    typeof req.query.endDate === "string" && isValidDateString(req.query.endDate)
      ? req.query.endDate
      : null;
  const pinnedOnly = req.query.pinnedOnly === "true";
  const includeContext = req.query.includeContext !== "false";
  const includeGratitude = req.query.includeGratitude !== "false";
  const includeMilestones = req.query.includeMilestones === "true";
  const includeInsights = req.query.includeInsights === "true";

  if (startDate && endDate && endDate < startDate) {
    return res.status(400).json({
      error: "Tanggal akhir ekspor tidak boleh lebih awal dari tanggal mulai.",
    });
  }

  try {
    let entries: JournalEntry[] = [];
    let milestones: any[] = [];
    let insights: any[] = [];

    if (pool) {
      const conditions: string[] = [];
      const params: any[] = [];
      let pIdx = 1;
      if (startDate) {
        conditions.push(`entry_date >= $${pIdx++}`);
        params.push(startDate);
      }
      if (endDate) {
        conditions.push(`entry_date <= $${pIdx++}`);
        params.push(endDate);
      }
      if (pinnedOnly) {
        conditions.push(`is_pinned = true`);
      }
      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
      const entriesRes = await pool.query(
        `SELECT id, entry_date, journal_content, mood_score, is_pinned, created_at
         FROM journal_entries
         ${whereClause}
         ORDER BY entry_date DESC, id DESC`,
        params
      );
      entries = await hydrateJournalRows(entriesRes.rows);

      if (includeMilestones) {
        const mCond: string[] = [];
        const mParams: any[] = [];
        let mpIdx = 1;
        if (startDate) {
          mCond.push(`milestone_date >= $${mpIdx++}`);
          mParams.push(startDate);
        }
        if (endDate) {
          mCond.push(`milestone_date <= $${mpIdx++}`);
          mParams.push(endDate);
        }
        const mWhere = mCond.length > 0 ? `WHERE ${mCond.join(" AND ")}` : "";
        const mRes = await pool.query(
          `SELECT id, title, description, milestone_date, category, journal_entry_id, created_at
           FROM personal_milestones ${mWhere}
           ORDER BY milestone_date DESC, id DESC`,
          mParams
        );
        milestones = mRes.rows.map((r: any) => ({
          id: Number(r.id),
          title: r.title,
          description: r.description,
          milestone_date: formatPgDate(r.milestone_date),
          category: r.category,
          journal_entry_id: r.journal_entry_id !== null ? Number(r.journal_entry_id) : null,
          created_at: r.created_at,
        }));
      }

      if (includeInsights) {
        const iRes = await pool.query(
          `SELECT id, journal_entry_id, insight_type, period_start, period_end, content, model_name, created_at
           FROM ai_insights
           ORDER BY created_at DESC, id DESC`
        );
        insights = iRes.rows.map((r: any) => ({
          id: Number(r.id),
          journal_entry_id: r.journal_entry_id !== null ? Number(r.journal_entry_id) : null,
          insight_type: r.insight_type,
          period_start: r.period_start ? formatPgDate(r.period_start) : null,
          period_end: r.period_end ? formatPgDate(r.period_end) : null,
          content: r.content,
          model_name: r.model_name,
          created_at: r.created_at,
        }));
      }
    } else {
      entries = memoryEntries.filter((e) => {
        if (startDate && e.entry_date < startDate) return false;
        if (endDate && e.entry_date > endDate) return false;
        if (pinnedOnly && !e.is_pinned) return false;
        return true;
      });
      milestones = includeMilestones ? memoryMilestones : [];
      insights = includeInsights ? memoryInsights : [];
    }

    const sanitizedEntries = entries.map((e) => ({
      ...e,
      context: includeContext ? e.context || null : undefined,
      gratitude_items: includeGratitude ? e.gratitude_items || [] : undefined,
    }));

    return res.json({
      exported_at: new Date().toISOString(),
      filters: {
        startDate,
        endDate,
        pinnedOnly,
        includeContext,
        includeGratitude,
        includeMilestones,
        includeInsights,
      },
      entries: sanitizedEntries,
      milestones,
      insights,
    });
  } catch (err: any) {
    console.error("Export bundle error:", err);
    return res.status(500).json({ error: "Gagal menyiapkan paket data ekspor." });
  }
});

// ============================================================================
// AI ROUTES
// ============================================================================

app.post("/api/ai/analyze-mood", requireAppUnlocked, async (req, res) => {
  const { mood_text } = req.body || {};
  if (typeof mood_text !== "string" || !mood_text.trim()) {
    return res.status(400).json({ error: "Deskripsi suasana hati wajib diisi." });
  }
  const analyzed = await analyzeMoodWithAI(mood_text.trim().slice(0, 300));
  return res.json(analyzed);
});

app.post("/api/ai/reflect", requireAppUnlocked, async (req, res) => {
  const { entry_title, journal_content, mood_score, mood_label } = req.body || {};
  if (typeof journal_content !== "string" || !journal_content.trim()) {
    return res.status(400).json({ error: "Konten jurnal diperlukan untuk refleksi AI." });
  }

  try {
    const moodText =
      typeof mood_label === "string" && mood_label.trim()
        ? mood_label.trim()
        : scoreToDefaultLabel(Number(mood_score) || 3);
    const titlePrefix =
      typeof entry_title === "string" && entry_title.trim()
        ? `Judul: "${entry_title.trim()}"\n`
        : "";
    const plainContent = stripHtmlTags(journal_content).slice(0, 4000);

    const prompt = `Bertindaklah sebagai teman curhat yang sangat empatik, hangat, penuh pengertian, dan bijaksana. 
Pengguna baru saja menulis curhat / jurnal harian dengan perasaan "${moodText}" (skor ${mood_score}/5):
---
${titlePrefix}"${plainContent}"
---
Berikan tanggapan, validasi perasaan mereka, kata-kata penyemangat yang hangat, dan satu sudut pandang positif atau pertanyaan reflektif yang menenangkan dalam Bahasa Indonesia. Buat nada bahasa yang tulus, natural, tidak menghakimi, dan ringkas (maksimal 3 paragraf pendek). Jangan gunakan diagnosis medis atau psikologis.`;

    const { response, modelName } = await generateTextWithRetry({
      contents: prompt,
      config: {
        systemInstruction:
          "Kamu adalah Teman Curhat AI yang penuh empati, lembut, dan suportif, siap mendengarkan dan memberikan ketenangan batin tanpa pernah mendiagnosis kondisi medis.",
      },
    });

    return res.json({ reflection: response.text, model_name: modelName });
  } catch (err: any) {
    console.error("Gemini API error:", err);
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post("/api/ai/monthly-summary", requireAppUnlocked, async (req, res) => {
  const { entries } = req.body || {};
  if (!Array.isArray(entries) || entries.length === 0) {
    return res.status(400).json({ error: "Minimal diperlukan satu catatan untuk analisis tren." });
  }

  try {
    const dates = entries.map((e: any) => e.entry_date).filter(Boolean).sort();
    const condensed = entries
      .slice(0, 20)
      .map(
        (e: any) =>
          `[${e.entry_date} | ${e.mood_label || scoreToDefaultLabel(Number(e.mood_score))} (${e.mood_score}/5)${e.entry_title ? ` | Judul: ${e.entry_title}` : ""}]: ${stripHtmlTags(String(e.journal_content)).slice(0, 240)}`
      )
      .join("\n");

    const prompt = `Berikut adalah rangkaian catatan jurnal pribadi pengguna dari waktu ke waktu:
${condensed}

Buatlah ringkasan reflektif pola emosi pengguna dalam Bahasa Indonesia yang hangat dan membangun:
1. Pola perubahan suasana hati dari waktu ke waktu (apa yang tampak memicu rasa bahagia atau lelah).
2. Apresiasi atas ketahanan dan refleksi diri pengguna.
3. Satu saran perawatan diri (self-care) yang realistis untuk bulan berikutnya.
Gunakan bahasa yang personal, tenang, dan tertata rapi (bukan diagnosis medis).`;

    const { response, modelName } = await generateTextWithRetry({
      contents: prompt,
      config: {
        systemInstruction:
          "Kamu adalah analis refleksi diri yang hangat, suportif, dan penuh empati (bukan tenaga medis).",
      },
    });

    return res.json({
      summary: response.text,
      model_name: modelName,
      period_start: dates[0] || null,
      period_end: dates[dates.length - 1] || null,
    });
  } catch (err: any) {
    console.error("Gemini API monthly summary error:", err);
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post("/api/ai/pattern-insight", requireAppUnlocked, async (_req, res) => {
  try {
    let entries: JournalEntry[] = memoryEntries;
    if (pool) {
      const result = await pool.query(
        `SELECT id, entry_date, journal_content, mood_score, is_pinned, created_at
         FROM journal_entries
         ORDER BY entry_date DESC, id DESC`
      );
      entries = await hydrateJournalRows(result.rows);
    }

    if (entries.length === 0) {
      return res.status(400).json({ error: "Belum ada catatan untuk dirangkai pola emosinya." });
    }

    const summary = computePatternSummaryFromEntries(entries);
    const dates = entries.map((e) => e.entry_date).filter(Boolean).sort();

    const prompt = `Analisis ringkasan data suasana hati dan konteks keseharian pengguna berikut (bukan untuk diagnosis medis, melainkan refleksi kebiasaan sehari-hari):
- Total catatan: ${summary.total_entries} (dengan konteks harian: ${summary.entries_with_context})
- Rata-rata suasana hati keseluruhan: ${summary.overall_avg_mood ?? "-"} / 5
- Perbandingan Tidur: ${JSON.stringify(summary.by_sleep)}
- Perbandingan Energi: ${JSON.stringify(summary.by_energy)}
- Perbandingan Stres: ${JSON.stringify(summary.by_stress)}
- Aktivitas & rata-rata mood: ${JSON.stringify(summary.by_activity)}

Berikan ringkasan pola yang hangat dalam 2–3 paragraf singkat Bahasa Indonesia:
1. Hubungan positif yang terlihat antara kebiasaan (tidur/energi/stres/aktivitas) dan suasana hati pengguna.
2. Satu langkah kecil sehari-hari yang lembut untuk menjaga keseimbangan diri.`;

    const { response, modelName } = await generateTextWithRetry({
      contents: prompt,
      config: {
        systemInstruction:
          "Kamu adalah pendamping refleksi kebiasaan harian yang hangat dan suportif. Jangan memberikan diagnosis medis atau klinis.",
      },
    });

    return res.json({
      content: response.text,
      model_name: modelName,
      period_start: dates[0] || null,
      period_end: dates[dates.length - 1] || null,
    });
  } catch (err: any) {
    console.error("Gemini API pattern insight error:", err);
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post("/api/ai/transcribe", requireAppUnlocked, async (req, res) => {
  const { audioBase64, mimeType } = req.body || {};
  if (typeof audioBase64 !== "string" || !audioBase64.trim()) {
    return res.status(400).json({ error: "Data rekaman suara diperlukan." });
  }

  const normalizedMime =
    typeof mimeType === "string" && /^audio\/(webm|mp3|mpeg|wav|ogg|mp4|m4a|aac)/i.test(mimeType)
      ? mimeType.split(";")[0]
      : "audio/webm";

  try {
    const audioPart = {
      inlineData: {
        mimeType: normalizedMime,
        data: audioBase64,
      },
    };

    const { response } = await generateTextWithRetry({
      primaryModel: "gemini-3.5-transcribe",
      fallbackModel: "gemini-3.5-transcribe",
      contents: {
        parts: [
          audioPart,
          {
            text: "Transkripsikan rekaman suara curhat pribadi ini ke dalam tulisan Bahasa Indonesia yang rapi, natural, dengan tanda baca yang tepat tanpa mengubah makna atau emosi pembicara.",
          },
        ],
      },
    });

    return res.json({ transcript: (response.text || "").trim() });
  } catch (err: any) {
    console.error("Gemini API transcribe error:", err);
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post("/api/ai/daily-quote", requireAppUnlocked, async (req, res) => {
  const { excludeQuote } = req.body || {};

  try {
    const themes = [
      "ketenangan batin dan berdamai dengan diri sendiri",
      "keberanian melangkah pelan di tengah rasa ragu",
      "mensyukuri hal-hal kecil dalam keseharian",
      "melepaskan beban pikiran sebelum beristirahat",
      "tumbuh dan bertumbuh dari masa-masa sulit",
    ];
    const randomTheme = themes[Math.floor(Math.random() * themes.length)];

    const avoidClause =
      typeof excludeQuote === "string" && excludeQuote.trim()
        ? ` Pastikan kutipan ini berbeda dari: "${excludeQuote.trim().slice(0, 200)}".`
        : "";

    const prompt = `Buatlah satu kutipan reflektif pendek yang hangat, puitis, dan menenangkan hati dalam Bahasa Indonesia untuk halaman pembuka buku harian pribadi. Tema acak hari ini: ${randomTheme}.${avoidClause}
Berikan JSON dengan:
- quote: isi kutipan (1–2 kalimat, maksimal 25 kata, tanpa tanda kutip pembuka/penutup)
- author: sumber atau label reflektif singkat (misal nama tokoh nyata jika kutipan terkenal yang akurat, atau "Catatan Refleksi Harian" jika orisinal).`;

    const { response } = await generateTextWithRetry({
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            quote: { type: Type.STRING, description: "Kutipan harian singkat dalam Bahasa Indonesia" },
            author: { type: Type.STRING, description: "Penulis atau label catatan reflektif" },
          },
          required: ["quote", "author"],
        },
      },
    });

    const data = JSON.parse(response.text || "{}");
    if (!data.quote) {
      throw new Error("Respon kutipan kosong.");
    }
    return res.json({
      quote: String(data.quote).trim(),
      author: String(data.author || "Catatan Harian").trim(),
    });
  } catch (err: any) {
    console.error("Gemini API daily quote error:", err);
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, "dist")));
    app.get("*", (_req, res) => {
      res.sendFile(path.resolve(__dirname, "dist", "index.html"));
    });
  }

  const PORT = 3000;
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
