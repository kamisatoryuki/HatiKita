export interface MoodCategoryMeta {
  label: string;
  emoji: string;
  score: number;
  textColor: string;
  barColor: string;
}

// 12 rich emotion options mapped to underlying 1-5 trend scores
export const MOOD_CATEGORIES: MoodCategoryMeta[] = [
  {
    label: "Sangat Bahagia",
    emoji: "🥰",
    score: 5,
    textColor: "text-emerald-800 dark:text-emerald-300",
    barColor: "bg-emerald-700 dark:bg-emerald-500",
  },
  {
    label: "Bersemangat",
    emoji: "🤩",
    score: 5,
    textColor: "text-teal-800 dark:text-teal-300",
    barColor: "bg-teal-700 dark:bg-teal-500",
  },
  {
    label: "Bersyukur",
    emoji: "🙏",
    score: 5,
    textColor: "text-emerald-800 dark:text-emerald-300",
    barColor: "bg-emerald-600 dark:bg-emerald-400",
  },
  {
    label: "Bahagia",
    emoji: "😊",
    score: 4,
    textColor: "text-[#1D3557] dark:text-[#8FB3E8]",
    barColor: "bg-[#1D3557] dark:bg-[#6E9CE0]",
  },
  {
    label: "Tenang",
    emoji: "😌",
    score: 4,
    textColor: "text-sky-800 dark:text-sky-300",
    barColor: "bg-sky-700 dark:bg-sky-500",
  },
  {
    label: "Netral",
    emoji: "😐",
    score: 3,
    textColor: "text-amber-800 dark:text-amber-300",
    barColor: "bg-amber-600 dark:bg-amber-500",
  },
  {
    label: "Lelah",
    emoji: "😮‍💨",
    score: 2,
    textColor: "text-stone-700 dark:text-stone-300",
    barColor: "bg-stone-600 dark:bg-stone-400",
  },
  {
    label: "Cemas",
    emoji: "😰",
    score: 2,
    textColor: "text-amber-900 dark:text-amber-300",
    barColor: "bg-amber-700 dark:bg-amber-500",
  },
  {
    label: "Kecewa",
    emoji: "😞",
    score: 2,
    textColor: "text-orange-800 dark:text-orange-300",
    barColor: "bg-orange-600 dark:bg-orange-500",
  },
  {
    label: "Sedih",
    emoji: "😔",
    score: 2,
    textColor: "text-indigo-800 dark:text-indigo-300",
    barColor: "bg-indigo-600 dark:bg-indigo-400",
  },
  {
    label: "Kesal",
    emoji: "😤",
    score: 1,
    textColor: "text-rose-800 dark:text-rose-300",
    barColor: "bg-rose-600 dark:bg-rose-500",
  },
  {
    label: "Terpuruk",
    emoji: "😭",
    score: 1,
    textColor: "text-rose-900 dark:text-rose-300",
    barColor: "bg-rose-800 dark:bg-rose-600",
  },
];

export const MOOD_META: Record<
  number,
  { label: string; emoji: string; textColor: string; barColor: string }
> = {
  5: {
    label: "Sangat Bahagia",
    emoji: "🥰",
    textColor: "text-emerald-800 dark:text-emerald-300",
    barColor: "bg-emerald-700 dark:bg-emerald-500",
  },
  4: {
    label: "Bahagia",
    emoji: "😊",
    textColor: "text-[#1D3557] dark:text-[#8FB3E8]",
    barColor: "bg-[#1D3557] dark:bg-[#6E9CE0]",
  },
  3: {
    label: "Netral",
    emoji: "😐",
    textColor: "text-amber-800 dark:text-amber-300",
    barColor: "bg-amber-600 dark:bg-amber-500",
  },
  2: {
    label: "Sedih",
    emoji: "😔",
    textColor: "text-orange-800 dark:text-orange-300",
    barColor: "bg-orange-600 dark:bg-orange-500",
  },
  1: {
    label: "Terpuruk",
    emoji: "😭",
    textColor: "text-rose-800 dark:text-rose-300",
    barColor: "bg-rose-700 dark:bg-rose-500",
  },
};

export interface JournalPrompt {
  id: number;
  slug: string;
  title: string;
  prompt_text: string;
  category: string;
  is_active: boolean;
  created_at?: string;
}

export interface JournalEntryContext {
  journal_entry_id?: number;
  sleep_quality: number | null;
  energy_level: number | null;
  stress_level: number | null;
  activities: string[];
  notes: string;
  created_at?: string;
  updated_at?: string;
}

export interface GratitudeItem {
  id?: number;
  journal_entry_id?: number;
  item_text: string;
  position: number;
  created_at?: string;
}

export type AiInsightType =
  | "mood_analysis"
  | "reflection"
  | "pattern_insight"
  | "weekly_summary"
  | "monthly_summary";

export interface AiInsight {
  id: number;
  journal_entry_id: number | null;
  insight_type: AiInsightType;
  period_start: string | null;
  period_end: string | null;
  content: string;
  model_name: string | null;
  created_at: string;
  entry_date?: string | null;
  entry_title?: string | null;
}

export interface PersonalMilestone {
  id: number;
  title: string;
  description: string | null;
  milestone_date: string;
  category: string;
  journal_entry_id: number | null;
  created_at?: string;
  linked_entry_date?: string | null;
  linked_entry_title?: string | null;
}

export interface JournalEntry {
  id: number;
  entry_date: string;
  entry_title?: string;
  journal_content: string;
  mood_score: number;
  mood_label?: string;
  mood_emoji?: string;
  is_pinned?: boolean;
  created_at?: string;
  context?: JournalEntryContext | null;
  prompt?: {
    id: number;
    slug?: string;
    title: string;
    prompt_text: string;
    category?: string;
  } | null;
  gratitude_items?: GratitudeItem[];
}

export interface SecurityStatus {
  pin_enabled: boolean;
  unlocked: boolean;
  remaining_attempts: number;
  locked_until_ms: number;
  algorithm: string;
}

export interface PatternBucket {
  bucket: string;
  avg_mood: number;
  count: number;
}

export interface ActivityMoodStat {
  activity: string;
  avg_mood: number;
  count: number;
}

export interface MoodPatternSummary {
  total_entries: number;
  entries_with_context: number;
  pinned_count: number;
  gratitude_count: number;
  overall_avg_mood: number | null;
  by_sleep: PatternBucket[];
  by_energy: PatternBucket[];
  by_stress: PatternBucket[];
  by_activity: ActivityMoodStat[];
}

export interface TimelineItem {
  uid: string;
  item_type: "journal" | "milestone";
  date: string;
  entry?: JournalEntry;
  milestone?: PersonalMilestone;
}

export interface DbStatus {
  connected: boolean;
  mode: "postgres" | "rest" | "memory";
  restEndpoint?: string;
  restStatus?: number;
  message: string;
  sqlCode: string;
  tablesDetected?: string[];
}

export interface MonthlyTrendPoint {
  monthKey: string;
  monthLabel: string;
  avgScore: number;
  entryCount: number;
  minScore: number;
  maxScore: number;
}

export interface DailyTrendPoint {
  dateKey: string;
  dateLabel: string;
  score: number;
  emoji: string;
  label: string;
}

export function getMoodCategoryMeta(moodLabel?: string, score?: number): MoodCategoryMeta {
  if (moodLabel) {
    const normalized = moodLabel.trim().toLowerCase();
    const found = MOOD_CATEGORIES.find((m) => m.label.toLowerCase() === normalized);
    if (found) return found;
  }
  const fallback = MOOD_META[score || 3] || MOOD_META[3];
  return {
    label: moodLabel || fallback.label,
    emoji: fallback.emoji,
    score: score || 3,
    textColor: fallback.textColor,
    barColor: fallback.barColor,
  };
}

export function fallbackAnalyzeMoodLocal(moodText: string): {
  score: number;
  label: string;
  emoji: string;
} {
  const lower = moodText.toLowerCase();
  if (/(syukur|bersyukur|alhamdulillah|grateful|blessed|terima kasih)/.test(lower)) {
    return { score: 5, label: "Bersyukur", emoji: "🙏" };
  }
  if (/(semangat|antusias|excited|gas|hype|motivasi|membara)/.test(lower)) {
    return { score: 5, label: "Bersemangat", emoji: "🤩" };
  }
  if (/(sangat senang|sangat bahagia|happy bgt|seneng bgt|gembira bgt|bahagia sekali|seru bgt)/.test(lower)) {
    return { score: 5, label: "Sangat Bahagia", emoji: "🥰" };
  }
  if (/(tenang|damai|lega|adem|nyaman|rileks|kalem|calm)/.test(lower)) {
    return { score: 4, label: "Tenang", emoji: "😌" };
  }
  if (/(senang|seneng|bahagia|seru|mantap|happy|gembira|baik|lumayan|ok)/.test(lower)) {
    return { score: 4, label: "Bahagia", emoji: "😊" };
  }
  if (/(kecewa|kcewa|nyesel|menyesal|patah hati|dikhianati|gak sesuai|gagal|hopeless)/.test(lower)) {
    return { score: 2, label: "Kecewa", emoji: "😞" };
  }
  if (/(cemas|gelisah|khawatir|takut|overthinking|deg-degan|panik|gugup|bingung)/.test(lower)) {
    return { score: 2, label: "Cemas", emoji: "😰" };
  }
  if (/(lelah|capek|cape|kcapek|penat|ngantuk|burnout|letih|lesu)/.test(lower)) {
    return { score: 2, label: "Lelah", emoji: "😮‍💨" };
  }
  if (/(kesal|marah|jengkel|sebal|sebel|emosi|dongkol|benci|muak)/.test(lower)) {
    return { score: 1, label: "Kesal", emoji: "😤" };
  }
  if (/(suram|depresi|menangis|nangis|hancur|parah|terpuruk|putus asa|down bgt)/.test(lower)) {
    return { score: 1, label: "Terpuruk", emoji: "😭" };
  }
  if (/(sedih|galau|badmood|murung|sepi|kesepian|rindu|kangen)/.test(lower)) {
    return { score: 2, label: "Sedih", emoji: "😔" };
  }
  return { score: 3, label: "Netral", emoji: "😐" };
}

const INDONESIAN_MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

export const INDONESIAN_MONTHS_LONG = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const INDONESIAN_DAYS_LONG = [
  "Minggu",
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
];

export function formatIndonesianDate(dateStr: string): string {
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  const year = parts[0];
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const monthName = INDONESIAN_MONTHS_SHORT[monthIdx] || parts[1];
  return `${day} ${monthName} ${year}`;
}

export function formatDiaryLongDate(dateStr: string): string {
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  const d = new Date(`${dateStr}T00:00:00`);
  if (isNaN(d.getTime())) return dateStr;
  const dayName = INDONESIAN_DAYS_LONG[d.getDay()];
  const monthName = INDONESIAN_MONTHS_LONG[d.getMonth()];
  return `${dayName}, ${d.getDate()} ${monthName} ${d.getFullYear()}`;
}

export function formatMonthLabel(monthKey: string): string {
  const parts = monthKey.split("-");
  if (parts.length !== 2) return monthKey;
  const year = parts[0];
  const monthIdx = Number(parts[1]) - 1;
  const monthName = INDONESIAN_MONTHS_SHORT[monthIdx] || parts[1];
  return `${monthName} ${year}`;
}

export function computeMonthlyTrend(entries: JournalEntry[]): MonthlyTrendPoint[] {
  const grouped = new Map<string, number[]>();

  for (const entry of entries) {
    if (!entry.entry_date || entry.entry_date.length < 7) continue;
    const monthKey = entry.entry_date.slice(0, 7);
    const list = grouped.get(monthKey) || [];
    list.push(Number(entry.mood_score));
    grouped.set(monthKey, list);
  }

  return Array.from(grouped.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monthKey, scores]) => {
      const sum = scores.reduce((acc, s) => acc + s, 0);
      const avg = Number((sum / scores.length).toFixed(2));
      return {
        monthKey,
        monthLabel: formatMonthLabel(monthKey),
        avgScore: avg,
        entryCount: scores.length,
        minScore: Math.min(...scores),
        maxScore: Math.max(...scores),
      };
    });
}

export function computeDailyTrend(entries: JournalEntry[]): DailyTrendPoint[] {
  const sorted = [...entries].sort((a, b) => a.entry_date.localeCompare(b.entry_date));
  return sorted.slice(-15).map((entry) => {
    const cat = getMoodCategoryMeta(entry.mood_label, entry.mood_score);
    return {
      dateKey: entry.entry_date,
      dateLabel: formatIndonesianDate(entry.entry_date).replace(/\s\d{4}$/, ""),
      score: Number(entry.mood_score),
      emoji: entry.mood_emoji || cat.emoji,
      label: entry.mood_label || cat.label,
    };
  });
}

export function calculateWritingStreak(entries: JournalEntry[]): number {
  if (entries.length === 0) return 0;
  const uniqueDates = Array.from(new Set(entries.map((e) => e.entry_date))).sort((a, b) =>
    b.localeCompare(a)
  );
  if (uniqueDates.length === 0) return 0;

  let streak = 1;
  for (let i = 0; i < uniqueDates.length - 1; i++) {
    const current = new Date(uniqueDates[i] + "T00:00:00");
    const next = new Date(uniqueDates[i + 1] + "T00:00:00");
    const diffDays = Math.round((current.getTime() - next.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays === 1) {
      streak++;
    } else {
      break;
    }
  }
  return streak;
}

export function countWordsFromHtml(html: string): number {
  if (!html) return 0;
  const plain = html
    .replace(/<!--htk:[\s\S]*?-->/g, "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;|&lt;|&gt;|&quot;|&#39;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!plain) return 0;
  return plain.split(" ").filter(Boolean).length;
}

export function computeTotalWords(entries: JournalEntry[]): number {
  return entries.reduce((sum, entry) => {
    const titleWords = entry.entry_title
      ? entry.entry_title.trim().split(/\s+/).filter(Boolean).length
      : 0;
    return sum + titleWords + countWordsFromHtml(entry.journal_content || "");
  }, 0);
}

export interface LastMonthMoodStats {
  avgScore: number | null;
  count: number;
  label: string;
  emoji: string;
}

export function computeLastMonthMoodStats(entries: JournalEntry[]): LastMonthMoodStats {
  const start = new Date();
  start.setDate(start.getDate() - 30);
  const startKey = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(start.getDate()).padStart(2, "0")}`;

  const recentEntries = entries.filter(
    (entry) => entry.entry_date && entry.entry_date >= startKey
  );

  if (recentEntries.length === 0) {
    return {
      avgScore: null,
      count: 0,
      label: "Belum ada catatan",
      emoji: "—",
    };
  }

  const totalScore = recentEntries.reduce((acc, e) => acc + Number(e.mood_score || 0), 0);
  const avgScore = Number((totalScore / recentEntries.length).toFixed(2));
  const rounded = Math.max(1, Math.min(5, Math.round(avgScore)));
  const meta = MOOD_META[rounded] || MOOD_META[3];

  return {
    avgScore,
    count: recentEntries.length,
    label: meta.label,
    emoji: meta.emoji,
  };
}

export function exportJournalsToCsv(entries: JournalEntry[]): void {
  const header = ["Tanggal", "Judul", "Skor Mood", "Perasaan", "Isi Jurnal"];
  const rows = entries.map((e) => {
    const label = getMoodCategoryMeta(e.mood_label, e.mood_score).label;
    const title = `"${(e.entry_title || "").replace(/"/g, '""')}"`;
    const plain = e.journal_content
      .replace(/<!--htk:[\s\S]*?-->/g, "")
      .replace(/<img[^>]*>/gi, " [gambar] ")
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const escaped = `"${plain.replace(/"/g, '""')}"`;
    return [e.entry_date, title, String(e.mood_score), label, escaped].join(",");
  });
  const csvContent = "\uFEFF" + [header.join(","), ...rows].join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `hatikita-diary-${new Date().toISOString().split("T")[0]}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
