import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import pkg from "pg";
const { Pool } = pkg;
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";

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

// Initialize PostgreSQL (Neon DB) pool if DATABASE_URL is available
let pool: pkg.Pool | null = null;
if (process.env.DATABASE_URL) {
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });
}

interface JournalEntry {
  id: number;
  entry_date: string;
  entry_title?: string;
  journal_content: string;
  mood_score: number;
  mood_label?: string;
  mood_emoji?: string;
  created_at: string;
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
  const resolvedEmoji = moodEmoji || customEmojiMap.get(row.id) || scoreToDefaultEmoji(score);

  return {
    id: row.id,
    entry_date:
      row.entry_date instanceof Date
        ? row.entry_date.toISOString().split("T")[0]
        : String(row.entry_date).split("T")[0],
    entry_title: title || row.entry_title || "",
    journal_content: htmlContent,
    mood_score: score,
    mood_label: resolvedLabel,
    mood_emoji: resolvedEmoji,
    created_at: row.created_at,
  };
}

// Empty initial store (no dummy data) when DB is not yet connected
let memoryEntries: JournalEntry[] = [];

// Keep track of custom analyzed emojis per entry ID during server lifetime
const customEmojiMap = new Map<number, string>();

async function initDb() {
  if (!pool) return;
  try {
    const client = await pool.connect();
    await client.query(`
      CREATE TABLE IF NOT EXISTS journal_entries (
        id SERIAL PRIMARY KEY,
        entry_date DATE NOT NULL,
        journal_content TEXT NOT NULL,
        mood_score INT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    client.release();
    console.log("Neon DB table 'journal_entries' verified/created successfully.");
  } catch (err) {
    console.error("Failed to initialize Neon DB table:", err);
  }
}
initDb();

// Helper to call Neon Data API (PostgREST)
async function neonRestFetch(subPath: string, options: RequestInit = {}) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (neonRestToken) {
    headers["Authorization"] = `Bearer ${neonRestToken}`;
  }
  const response = await fetch(`${neonRestUrl}${subPath}`, {
    ...options,
    headers,
  });
  return response;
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
}) {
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
      return await ai.models.generateContent({
        model,
        contents: params.contents,
        config: params.config,
      });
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

// AI Mood Analysis helper using Gemini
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

    const response = await generateTextWithRetry({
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
  return /^\d{4}-\d{2}-\d{2}$/.test(dateStr);
}

// API Routes
app.get("/api/db/status", async (req, res) => {
  const sqlCode = `-- 1. Buat tabel tunggal jurnal harian & mood tracker
CREATE TABLE IF NOT EXISTS journal_entries (
  id SERIAL PRIMARY KEY,
  entry_date DATE NOT NULL,
  journal_content TEXT NOT NULL,
  mood_score INT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. (Opsional untuk Neon Data API / PostgREST) Beri hak akses role API
-- GRANT SELECT, INSERT, UPDATE, DELETE ON journal_entries TO authenticated;
-- GRANT USAGE, SELECT ON SEQUENCE journal_entries_id_seq TO authenticated;`;

  if (pool) {
    try {
      const client = await pool.connect();
      await client.query("SELECT 1");
      client.release();
      return res.json({
        connected: true,
        mode: "postgres",
        restEndpoint: neonRestUrl,
        message: "Terhubung langsung ke Neon DB PostgreSQL (DATABASE_URL).",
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
      ? `Endpoint Neon Data API merespons HTTP 401 (memerlukan token JWT Bearer). Tambahkan NEON_REST_API_TOKEN atau DATABASE_URL di Secrets agar data tersimpan permanen. Saat ini berjalan dengan penyimpanan lokal sementara.`
      : `Neon Data API belum siap (HTTP ${restCheck.status}). Pastikan tabel journal_entries sudah dibuat dan token dikonfigurasi. Saat ini berjalan dengan penyimpanan lokal sementara.`,
    sqlCode,
  });
});

app.get("/api/journals", async (req, res) => {
  if (pool) {
    try {
      const result = await pool.query(
        "SELECT id, entry_date, journal_content, mood_score, created_at FROM journal_entries ORDER BY entry_date DESC, id DESC"
      );
      return res.json(result.rows.map(unpackServerJournalRow));
    } catch (err: any) {
      console.error("Error fetching journals from Neon DB:", err);
      return res.status(500).json({ error: err.message });
    }
  }

  if (neonRestToken) {
    try {
      const restRes = await neonRestFetch(
        "/journal_entries?select=id,entry_date,journal_content,mood_score,created_at&order=entry_date.desc,id.desc",
        { method: "GET" }
      );
      if (restRes.ok) {
        const rows = (await restRes.json()) as any[];
        return res.json(rows.map(unpackServerJournalRow));
      }
    } catch (err) {
      console.error("Neon REST fetch failed, falling back to memory:", err);
    }
  }

  const formatted = memoryEntries.map((e) => unpackServerJournalRow(e));
  return res.json(
    formatted.sort((a, b) => b.entry_date.localeCompare(a.entry_date) || b.id - a.id)
  );
});

app.post("/api/journals", async (req, res) => {
  const { entry_date, entry_title, journal_content, mood_text } = req.body;
  if (
    typeof entry_date !== "string" ||
    !isValidDateString(entry_date) ||
    typeof journal_content !== "string" ||
    !journal_content.trim() ||
    typeof mood_text !== "string" ||
    !mood_text.trim()
  ) {
    return res.status(400).json({ error: "Tanggal (YYYY-MM-DD), isi jurnal, dan suasana hati wajib diisi dengan valid." });
  }

  const trimmedTitle = typeof entry_title === "string" ? entry_title.trim().slice(0, 160) : "";
  const trimmedContent = journal_content.trim().slice(0, 500000);
  const analyzed = await analyzeMoodWithAI(mood_text.trim().slice(0, 300));
  const mood_score = analyzed.score;

  const packedContent = packServerJournalContent(trimmedContent, {
    title: trimmedTitle,
    moodLabel: analyzed.label,
    moodEmoji: analyzed.emoji,
  });

  if (pool) {
    try {
      const result = await pool.query(
        `INSERT INTO journal_entries (entry_date, journal_content, mood_score)
         VALUES ($1, $2, $3)
         RETURNING id, entry_date, journal_content, mood_score, created_at`,
        [entry_date, packedContent, mood_score]
      );
      const row = result.rows[0];
      customEmojiMap.set(row.id, analyzed.emoji);
      return res.status(201).json(unpackServerJournalRow(row));
    } catch (err: any) {
      console.error("Error inserting journal into Neon DB:", err);
      return res.status(500).json({ error: err.message });
    }
  }

  if (neonRestToken) {
    try {
      const restRes = await neonRestFetch("/journal_entries", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          entry_date,
          journal_content: packedContent,
          mood_score,
        }),
      });
      if (restRes.ok) {
        const created = (await restRes.json()) as any[];
        const row = created[0];
        customEmojiMap.set(row.id, analyzed.emoji);
        return res.status(201).json(unpackServerJournalRow(row));
      }
    } catch (err) {
      console.error("Neon REST insert failed, falling back to memory:", err);
    }
  }

  const newEntry: JournalEntry = {
    id: Date.now(),
    entry_date,
    entry_title: trimmedTitle,
    journal_content: trimmedContent,
    mood_score,
    mood_label: analyzed.label,
    mood_emoji: analyzed.emoji,
    created_at: new Date().toISOString(),
  };
  memoryEntries.unshift(newEntry);
  return res.status(201).json(newEntry);
});

app.patch("/api/journals/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "ID jurnal tidak valid." });
  }

  const { entry_date, entry_title, journal_content, mood_text, existing_mood_label, existing_mood_emoji } = req.body;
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
    try {
      const result = analyzed
        ? await pool.query(
            `UPDATE journal_entries SET entry_date = $1, journal_content = $2, mood_score = $3 WHERE id = $4
             RETURNING id, entry_date, journal_content, mood_score, created_at`,
            [entry_date, packedContent, analyzed.score, id]
          )
        : await pool.query(
            `UPDATE journal_entries SET entry_date = $1, journal_content = $2 WHERE id = $3
             RETURNING id, entry_date, journal_content, mood_score, created_at`,
            [entry_date, packedContent, id]
          );
      if (result.rowCount === 0) {
        return res.status(404).json({ error: "Catatan tidak ditemukan." });
      }
      const row = result.rows[0];
      if (analyzed) customEmojiMap.set(row.id, analyzed.emoji);
      return res.json(unpackServerJournalRow(row));
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  }

  if (neonRestToken) {
    try {
      const payload: Record<string, any> = { entry_date, journal_content: packedContent };
      if (analyzed) payload.mood_score = analyzed.score;
      const restRes = await neonRestFetch(`/journal_entries?id=eq.${id}`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(payload),
      });
      if (restRes.ok) {
        const updated = (await restRes.json()) as any[];
        if (updated.length > 0) {
          const row = updated[0];
          if (analyzed) customEmojiMap.set(row.id, analyzed.emoji);
          return res.json(unpackServerJournalRow(row));
        }
      }
    } catch (err) {
      console.error("Neon REST update failed, falling back to memory:", err);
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
  };
  memoryEntries[idx] = updatedEntry;
  return res.json(updatedEntry);
});

app.delete("/api/journals/:id", async (req, res) => {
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

  if (neonRestToken) {
    try {
      const restRes = await neonRestFetch(`/journal_entries?id=eq.${id}`, {
        method: "DELETE",
      });
      if (restRes.ok) {
        return res.json({ success: true });
      }
    } catch (err) {
      console.error("Neon REST delete failed, falling back to memory:", err);
    }
  }

  memoryEntries = memoryEntries.filter((e) => e.id !== id);
  return res.json({ success: true });
});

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

// Standalone AI Mood Analyzer for localStorage mode
app.post("/api/ai/analyze-mood", async (req, res) => {
  const { mood_text } = req.body;
  if (typeof mood_text !== "string" || !mood_text.trim()) {
    return res.status(400).json({ error: "Deskripsi suasana hati wajib diisi." });
  }
  const analyzed = await analyzeMoodWithAI(mood_text.trim().slice(0, 300));
  return res.json(analyzed);
});

// Gemini AI Curhat Reflection endpoint
app.post("/api/ai/reflect", async (req, res) => {
  const { entry_title, journal_content, mood_score, mood_label } = req.body;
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
Berikan tanggapan, validasi perasaan mereka, kata-kata penyemangat yang hangat, dan satu sudut pandang positif atau pertanyaan reflektif yang menenangkan dalam Bahasa Indonesia. Buat nada bahasa yang tulus, natural, tidak menghakimi, dan ringkas (maksimal 3 paragraf pendek).`;

    const response = await generateTextWithRetry({
      contents: prompt,
      config: {
        systemInstruction:
          "Kamu adalah Teman Curhat AI yang penuh empati, lembut, dan suportif, siap mendengarkan dan memberikan ketenangan batin.",
      },
    });

    return res.json({ reflection: response.text });
  } catch (err: any) {
    console.error("Gemini API error:", err);
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

// Gemini AI Monthly Trend Summary endpoint
app.post("/api/ai/monthly-summary", async (req, res) => {
  const { entries } = req.body;
  if (!Array.isArray(entries) || entries.length === 0) {
    return res.status(400).json({ error: "Minimal diperlukan satu catatan untuk analisis tren." });
  }

  try {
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
Gunakan bahasa yang personal, tenang, dan tertata rapi.`;

    const response = await generateTextWithRetry({
      contents: prompt,
      config: {
        systemInstruction:
          "Kamu adalah analis kesejahteraan emosional yang hangat, suportif, dan penuh empati.",
      },
    });

    return res.json({ summary: response.text });
  } catch (err: any) {
    console.error("Gemini API monthly summary error:", err);
    const formatted = formatGeminiError(err);
    return res.status(formatted.status).json({ error: formatted.message });
  }
});

// Gemini AI Audio Transcription endpoint for Voice Curhat
app.post("/api/ai/transcribe", async (req, res) => {
  const { audioBase64, mimeType } = req.body;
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

    const response = await generateTextWithRetry({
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

// Gemini AI Daily Random Quote endpoint
app.post("/api/ai/daily-quote", async (req, res) => {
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

    const response = await generateTextWithRetry({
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
    app.get("*", (req, res) => {
      res.sendFile(path.resolve(__dirname, "dist", "index.html"));
    });
  }

  const PORT = 3000;
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
