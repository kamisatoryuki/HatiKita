import React, { useState, useEffect, useRef } from "react";
import {
  Sparkles,
  Trash2,
  Pencil,
  Check,
  X,
  Moon,
  Download,
  Search,
  Loader2,
  MessageCircle,
  Feather,
  Maximize2,
  Minimize2,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Volume2,
} from "lucide-react";
import { useThemeMode } from "./context/ThemeContext";
import {
  JournalEntry,
  DbStatus,
  MOOD_CATEGORIES,
  getMoodCategoryMeta,
  fallbackAnalyzeMoodLocal,
  formatDiaryLongDate,
  exportJournalsToCsv,
} from "./types/journal";
import { AnalyticsView } from "./components/AnalyticsView";
import { DatabaseView } from "./components/DatabaseView";
import { DiaryRichEditor } from "./components/DiaryRichEditor";
import {
  DiaryLockScreen,
  PinSettingsModal,
  PIN_STORAGE_KEY,
} from "./components/DiaryLockScreen";
import { AmbientSoundPlayer } from "./components/AmbientSoundPlayer";
import { MemoryFlashback } from "./components/MemoryFlashback";
import { DailyQuoteBanner } from "./components/DailyQuoteBanner";
import { MonthlyCalendar } from "./components/MonthlyCalendar";
import { StatsSummaryBar } from "./components/StatsSummaryBar";
import {
  SafeDiaryRenderer,
  extractPlainText,
  sanitizeDiaryHtml,
} from "./utils/safeDiaryContent";
import { unpackJournalContent } from "./utils/journalFormat";

const JOURNAL_PROMPTS = [
  "Hal kecil apa yang paling aku syukuri hari ini?",
  "Beban pikiran apa yang ingin kulepaskan sebelum tidur?",
  "Pelajaran atau perasaan baru apa yang muncul hari ini?",
];

const LOCAL_STORAGE_KEY = "hatikita_diary_entries_v1";

type NavTab = "journal" | "analytics" | "database";

function readLocalEntries(): JournalEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item: JournalEntry) => {
        const unpacked = unpackJournalContent(item.journal_content || "");
        const cat = getMoodCategoryMeta(
          item.mood_label || unpacked.moodLabel,
          item.mood_score
        );
        return {
          ...item,
          entry_title: item.entry_title || unpacked.title || "",
          journal_content: unpacked.htmlContent,
          mood_label: item.mood_label || unpacked.moodLabel || cat.label,
          mood_emoji: item.mood_emoji || unpacked.moodEmoji || cat.emoji,
        };
      })
      .sort(
        (a: JournalEntry, b: JournalEntry) =>
          b.entry_date.localeCompare(a.entry_date) || b.id - a.id
      );
  } catch {
    return [];
  }
}

function writeLocalEntries(items: JournalEntry[]): void {
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(items));
}

export default function App() {
  const [pinHash, setPinHash] = useState<string | null>(() => {
    return localStorage.getItem(PIN_STORAGE_KEY);
  });
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    return Boolean(localStorage.getItem(PIN_STORAGE_KEY));
  });
  const [showPinModal, setShowPinModal] = useState<boolean>(false);

  const { preference, setPreference, reason } = useThemeMode();

  const [activeTab, setActiveTab] = useState<NavTab>("journal");
  const [isFocusMode, setIsFocusMode] = useState<boolean>(false);
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Composer State
  const [entryDate, setEntryDate] = useState<string>(new Date().toISOString().split("T")[0]);
  const [entryTitle, setEntryTitle] = useState<string>("");
  const [moodText, setMoodText] = useState<string>("");
  const [journalContent, setJournalContent] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formFeedback, setFormFeedback] = useState<string | null>(null);
  const [editorFocusTrigger, setEditorFocusTrigger] = useState<number>(0);

  // Edit Entry State
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDate, setEditDate] = useState<string>("");
  const [editTitle, setEditTitle] = useState<string>("");
  const [editMoodText, setEditMoodText] = useState<string>("");
  const [editContent, setEditContent] = useState<string>("");
  const [savingEdit, setSavingEdit] = useState<boolean>(false);

  // Search, Filter & Calendar Navigation State
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [filterMood, setFilterMood] = useState<string>("all");
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string | null>(null);

  // Collapsible Secondary UI Controls (collapsed by default for clean focus)
  const [showMoodPicker, setShowMoodPicker] = useState<boolean>(false);
  const [showPrompts, setShowPrompts] = useState<boolean>(false);
  const [showCalendar, setShowCalendar] = useState<boolean>(false);
  const [showFocusAudio, setShowFocusAudio] = useState<boolean>(false);

  // AI Reflection Modal State
  const [reflectingEntry, setReflectingEntry] = useState<JournalEntry | null>(null);
  const [aiReflection, setAiReflection] = useState<string>("");
  const [loadingAi, setLoadingAi] = useState<boolean>(false);

  // Database Status State
  const [dbStatus, setDbStatus] = useState<DbStatus | null>(null);

  // Nightly Reminder & Toast State
  const [reminderTime, setReminderTime] = useState<string>(() => {
    return localStorage.getItem("hatikita_reminder_time") || "21:00";
  });
  const [notificationEnabled, setNotificationEnabled] = useState<boolean>(false);
  const [showReminderToast, setShowReminderToast] = useState<boolean>(false);
  const lastNotifiedDateRef = useRef<string>("");

  useEffect(() => {
    initializeStorageAndData();

    if (typeof window !== "undefined" && "Notification" in window) {
      if (Notification.permission === "granted") {
        setNotificationEnabled(true);
      }
    }
  }, []);

  // Allow Esc key to exit Focus Mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isFocusMode) {
        setIsFocusMode(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isFocusMode]);

  useEffect(() => {
    localStorage.setItem("hatikita_reminder_time", reminderTime);
  }, [reminderTime]);

  useEffect(() => {
    const checkReminder = () => {
      const now = new Date();
      const todayKey = now.toISOString().split("T")[0];
      const hasEntryToday = entries.some((e) => e.entry_date === todayKey);
      if (hasEntryToday) return;

      const [remHour, remMin] = reminderTime.split(":").map(Number);
      const currentMinutes = now.getHours() * 60 + now.getMinutes();
      const targetMinutes = (remHour || 21) * 60 + (remMin || 0);

      if (currentMinutes >= targetMinutes && lastNotifiedDateRef.current !== todayKey) {
        lastNotifiedDateRef.current = todayKey;
        setShowReminderToast(true);

        if (
          notificationEnabled &&
          typeof window !== "undefined" &&
          "Notification" in window &&
          Notification.permission === "granted"
        ) {
          new Notification("Waktunya Menulis Buku Harian", {
            body: "Luangkan beberapa menit malam ini untuk menuangkan isi hatimu di HatiKita.",
          });
        }
      }
    };

    checkReminder();
    const interval = setInterval(checkReminder, 30000);
    return () => clearInterval(interval);
  }, [entries, reminderTime, notificationEnabled]);

  const initializeStorageAndData = async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const statusRes = await fetch("/api/db/status");
      const statusData = (await statusRes.json()) as DbStatus;
      setDbStatus(statusData);

      if (statusData.connected) {
        const res = await fetch("/api/journals");
        if (!res.ok) throw new Error("Gagal mengambil data jurnal dari Neon DB.");
        const data = await res.json();
        setEntries(data);
      } else {
        setEntries(readLocalEntries());
      }
    } catch {
      // Fallback cleanly to localStorage if server status check fails
      setEntries(readLocalEntries());
    } finally {
      setLoading(false);
    }
  };

  const fetchDbStatus = async () => {
    try {
      const res = await fetch("/api/db/status");
      const data = (await res.json()) as DbStatus;
      setDbStatus(data);
      if (data.connected) {
        const jRes = await fetch("/api/journals");
        if (jRes.ok) {
          setEntries(await jRes.json());
        }
      } else {
        setEntries(readLocalEntries());
      }
    } catch (err) {
      console.error("Failed to fetch DB status", err);
    }
  };

  const analyzeMood = async (
    text: string
  ): Promise<{ score: number; label: string; emoji: string }> => {
    const exactPreset = MOOD_CATEGORIES.find(
      (c) => c.label.toLowerCase() === text.trim().toLowerCase()
    );
    if (exactPreset) {
      return {
        score: exactPreset.score,
        label: exactPreset.label,
        emoji: exactPreset.emoji,
      };
    }

    try {
      const res = await fetch("/api/ai/analyze-mood", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mood_text: text }),
      });
      if (res.ok) {
        return await res.json();
      }
    } catch {
      // Fallback heuristic if network/API unavailable
    }
    return fallbackAnalyzeMoodLocal(text);
  };

  const handleToggleBrowserNotification = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setShowReminderToast(true);
      return;
    }

    if (Notification.permission === "granted") {
      setNotificationEnabled((prev) => !prev);
      return;
    }

    const permission = await Notification.requestPermission();
    if (permission === "granted") {
      setNotificationEnabled(true);
      new Notification("Pengingat Malam Diaktifkan", {
        body: `HatiKita akan mengingatkanmu setiap malam pukul ${reminderTime}.`,
      });
    } else {
      setShowReminderToast(true);
    }
  };

  const handleTriggerReminderTest = () => {
    setShowReminderToast(true);
    if (
      notificationEnabled &&
      typeof window !== "undefined" &&
      "Notification" in window &&
      Notification.permission === "granted"
    ) {
      new Notification("Pengingat Buku Harian HatiKita", {
        body: "Bagaimana perasaanmu hari ini? Yuk tulis curhat singkat sebelum beristirahat.",
      });
    }
  };

  const handleSubmitJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedHtml = sanitizeDiaryHtml(journalContent);
    const hasImage = /<img\b/i.test(cleanedHtml);
    const plain = extractPlainText(cleanedHtml);

    if (!plain && !hasImage) {
      setFormFeedback("Tuliskan isi ceritamu atau unggah foto terlebih dahulu.");
      return;
    }
    if (!moodText.trim()) return;

    setSubmitting(true);
    setFormFeedback(null);

    try {
      let savedEntry: JournalEntry;

      if (dbStatus?.connected) {
        const res = await fetch("/api/journals", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            entry_date: entryDate,
            entry_title: entryTitle.trim(),
            journal_content: cleanedHtml,
            mood_text: moodText,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Gagal menyimpan curhat.");
        savedEntry = data;
        setEntries((prev) =>
          [savedEntry, ...prev].sort(
            (a, b) => b.entry_date.localeCompare(a.entry_date) || b.id - a.id
          )
        );
      } else {
        const analyzed = await analyzeMood(moodText);
        savedEntry = {
          id: Date.now(),
          entry_date: entryDate,
          entry_title: entryTitle.trim(),
          journal_content: cleanedHtml,
          mood_score: analyzed.score,
          mood_label: analyzed.label,
          mood_emoji: analyzed.emoji,
          created_at: new Date().toISOString(),
        };
        const nextEntries = [savedEntry, ...readLocalEntries()].sort(
          (a, b) => b.entry_date.localeCompare(a.entry_date) || b.id - a.id
        );
        try {
          writeLocalEntries(nextEntries);
        } catch {
          throw new Error(
            "Penyimpanan lokal penuh (kemungkinan karena terlalu banyak foto). Hapus beberapa catatan lama atau kurangi foto."
          );
        }
        setEntries(nextEntries);
      }

      setEntryTitle("");
      setJournalContent("");
      setMoodText("");
      setEntryDate(new Date().toISOString().split("T")[0]);
      setShowReminderToast(false);
      setFormFeedback(
        `Tercatat di buku harian · ${savedEntry.mood_emoji || "😊"} ${
          savedEntry.mood_label || ""
        } (${savedEntry.mood_score}/5)`
      );
      setTimeout(() => setFormFeedback(null), 5000);
    } catch (err: any) {
      setFormFeedback(err.message || "Gagal menyimpan jurnal.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartEdit = (entry: JournalEntry) => {
    setEditingId(entry.id);
    setEditDate(entry.entry_date);
    setEditTitle(entry.entry_title || "");
    setEditMoodText("");
    setEditContent(entry.journal_content);
  };

  const handleSaveEdit = async (entry: JournalEntry) => {
    const cleanedHtml = sanitizeDiaryHtml(editContent);
    const hasImage = /<img\b/i.test(cleanedHtml);
    if (!extractPlainText(cleanedHtml) && !hasImage) return;

    setSavingEdit(true);
    try {
      if (dbStatus?.connected) {
        const res = await fetch(`/api/journals/${entry.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            entry_date: editDate,
            entry_title: editTitle.trim(),
            journal_content: cleanedHtml,
            mood_text: editMoodText.trim() || undefined,
            existing_mood_label: entry.mood_label,
            existing_mood_emoji: entry.mood_emoji,
          }),
        });
        if (!res.ok) throw new Error("Gagal memperbarui halaman.");
        const updated = await res.json();
        setEntries((prev) =>
          prev
            .map((e) => (e.id === entry.id ? updated : e))
            .sort((a, b) => b.entry_date.localeCompare(a.entry_date) || b.id - a.id)
        );
      } else {
        let newMood: { score: number; label: string; emoji: string } | null = null;
        if (editMoodText.trim()) {
          newMood = await analyzeMood(editMoodText.trim());
        }
        const nextEntries = entries
          .map((e) =>
            e.id === entry.id
              ? {
                  ...e,
                  entry_date: editDate,
                  entry_title: editTitle.trim(),
                  journal_content: cleanedHtml,
                  mood_score: newMood ? newMood.score : e.mood_score,
                  mood_label: newMood ? newMood.label : e.mood_label,
                  mood_emoji: newMood ? newMood.emoji : e.mood_emoji,
                }
              : e
          )
          .sort((a, b) => b.entry_date.localeCompare(a.entry_date) || b.id - a.id);
        writeLocalEntries(nextEntries);
        setEntries(nextEntries);
      }
      setEditingId(null);
    } catch (err: any) {
      setFetchError(err.message);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      if (dbStatus?.connected) {
        const res = await fetch(`/api/journals/${id}`, { method: "DELETE" });
        if (!res.ok) throw new Error("Gagal menghapus lembar.");
        setEntries((prev) => prev.filter((e) => e.id !== id));
      } else {
        const nextEntries = entries.filter((e) => e.id !== id);
        writeLocalEntries(nextEntries);
        setEntries(nextEntries);
      }
      if (reflectingEntry?.id === id) {
        setReflectingEntry(null);
      }
    } catch (err: any) {
      setFetchError(err.message);
    }
  };

  const handleGetAiReflection = async (entry: JournalEntry) => {
    setReflectingEntry(entry);
    setAiReflection("");
    setLoadingAi(true);
    try {
      const res = await fetch("/api/ai/reflect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entry_title: entry.entry_title,
          journal_content: entry.journal_content,
          mood_score: entry.mood_score,
          mood_label: entry.mood_label,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal mendapatkan refleksi AI.");
      setAiReflection(data.reflection);
    } catch (err: any) {
      setAiReflection(`Maaf, terjadi kendala saat meminta refleksi AI: ${err.message}`);
    } finally {
      setLoadingAi(false);
    }
  };

  const handleInsertPrompt = (promptText: string) => {
    const safePrompt = `<p><em>${promptText}</em></p><p></p>`;
    setJournalContent((prev) => (prev ? `${prev}${safePrompt}` : safePrompt));
    setEditorFocusTrigger((c) => c + 1);
  };

  const filteredEntries = entries.filter((entry) => {
    const plain = extractPlainText(entry.journal_content).toLowerCase();
    const titleLower = (entry.entry_title || "").toLowerCase();
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      titleLower.includes(q) || plain.includes(q) || entry.entry_date.includes(searchQuery);
    const resolvedCategory = getMoodCategoryMeta(entry.mood_label, entry.mood_score).label;
    const matchesMood = filterMood === "all" || resolvedCategory === filterMood;
    const matchesDate = !selectedCalendarDate || entry.entry_date === selectedCalendarDate;
    return matchesSearch && matchesMood && matchesDate;
  });

  const charCount = extractPlainText(journalContent).length;

  if (isLocked && pinHash) {
    return <DiaryLockScreen storedHash={pinHash} onUnlock={() => setIsLocked(false)} />;
  }

  const themeReasonLabel =
    preference === "auto"
      ? reason === "night"
        ? "Senja otomatis (≥ 19.00)"
        : reason === "system"
        ? "Mengikuti tema sistem"
        : "Siang otomatis (senja 19.00)"
      : preference === "dark"
      ? "Mode senja manual"
      : "Mode siang manual";

  return (
    <div className="min-h-screen bg-[#EDE7DC] dark:bg-[#141215] text-[#24201C] dark:text-[#EFE9DF] flex flex-col transition-colors duration-200">
      {/* Top Bar (Hidden in Focus Mode) */}
      {!isFocusMode && (
        <header className="bg-[#FAF7F0]/90 dark:bg-[#1B181D]/90 backdrop-blur-xs border-b border-[#DDD5C7] dark:border-[#2E2832] sticky top-0 z-20 transition-colors duration-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-6">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                setActiveTab("journal");
              }}
              className="font-serif-diary text-xl font-semibold tracking-tight text-[#24201C] dark:text-[#EFE9DF] whitespace-nowrap shrink-0"
            >
              HatiKita
            </a>

            <nav className="flex items-center gap-5 sm:gap-8 text-xs sm:text-sm font-medium">
              <button
                type="button"
                onClick={() => setActiveTab("journal")}
                className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === "journal"
                    ? "border-[#B5483A] dark:border-[#E29B63] text-[#24201C] dark:text-[#EFE9DF]"
                    : "border-transparent text-[#6F665A] dark:text-[#9B9082] hover:text-[#24201C] dark:hover:text-[#EFE9DF]"
                }`}
              >
                Buku Harian
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("analytics")}
                className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === "analytics"
                    ? "border-[#B5483A] dark:border-[#E29B63] text-[#24201C] dark:text-[#EFE9DF]"
                    : "border-transparent text-[#6F665A] dark:text-[#9B9082] hover:text-[#24201C] dark:hover:text-[#EFE9DF]"
                }`}
              >
                Tren Bulanan
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("database")}
                className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === "database"
                    ? "border-[#B5483A] dark:border-[#E29B63] text-[#24201C] dark:text-[#EFE9DF]"
                    : "border-transparent text-[#6F665A] dark:text-[#9B9082] hover:text-[#24201C] dark:hover:text-[#EFE9DF]"
                }`}
              >
                Penyimpanan
              </button>
            </nav>

            <div className="flex items-center shrink-0">
              <button
                type="button"
                onClick={() => exportJournalsToCsv(entries)}
                disabled={entries.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#D4CBBA] dark:border-[#3A3340] bg-[#FCFBF7] dark:bg-[#242026] hover:bg-[#F3EFE6] dark:hover:bg-[#2D2832] text-[#24201C] dark:text-[#EFE9DF] text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-45"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Ekspor CSV</span>
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Main Desk Surface */}
      <main
        className={`w-full mx-auto px-4 sm:px-8 flex-1 space-y-5 ${
          isFocusMode ? "max-w-4xl py-8 sm:py-12" : "max-w-7xl py-6 sm:py-8"
        }`}
      >
        {/* Priority 1: Statistics Summary + Collapsible Desk Preferences (Hidden in Focus Mode) */}
        {!isFocusMode && (
          <StatsSummaryBar
            entries={entries}
            themeReasonLabel={themeReasonLabel}
            preference={preference}
            setPreference={setPreference}
            reminderTime={reminderTime}
            setReminderTime={setReminderTime}
            notificationEnabled={notificationEnabled}
            onToggleNotification={handleToggleBrowserNotification}
            onTriggerReminderTest={handleTriggerReminderTest}
            pinHash={pinHash}
            onOpenPinModal={() => setShowPinModal(true)}
          />
        )}

        {fetchError && (
          <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-sm text-rose-900 dark:text-rose-200 flex items-center justify-between gap-4">
            <span>{fetchError}</span>
            <button
              type="button"
              onClick={() => setFetchError(null)}
              className="text-xs font-medium underline shrink-0"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Open Diary Book Hardcover & Ivory/Dusk Pages */}
        <div className="bg-[#5C4B3B] dark:bg-[#251E1C] p-1.5 sm:p-2.5 rounded-2xl shadow-[0_20px_50px_-20px_rgba(45,35,24,0.4)] dark:shadow-[0_24px_60px_-15px_rgba(0,0,0,0.75)] transition-colors duration-200">
          <div className="bg-[#FCFBF7] dark:bg-[#1C191E] rounded-xl border border-[#DFD7C8] dark:border-[#322B36] overflow-hidden relative transition-colors duration-200">
            {/* Crimson silk bookmark ribbon (hidden in Focus Mode so top-right exit button stays unobstructed) */}
            {!isFocusMode && (
              <div
                aria-hidden="true"
                className="hidden sm:block absolute top-0 right-5 w-4 h-8 bg-[#B5483A] dark:bg-[#C25949] shadow-xs pointer-events-none"
                style={{ clipPath: "polygon(0 0, 100% 0, 100% 100%, 50% 78%, 0 100%)" }}
              />
            )}

            {activeTab === "analytics" && !isFocusMode && (
              <AnalyticsView entries={entries} onStartWriting={() => setActiveTab("journal")} />
            )}

            {activeTab === "database" && !isFocusMode && (
              <DatabaseView dbStatus={dbStatus} onRefresh={fetchDbStatus} />
            )}

            {(activeTab === "journal" || isFocusMode) && (
              <>
                {!isFocusMode && <DailyQuoteBanner />}
                <div className="flex flex-col lg:flex-row min-h-[640px]">
                {/* LEFT / FOCUS DIARY PAGE: Writing Sheet */}
                <section
                  className={`${
                    isFocusMode ? "w-full max-w-3xl mx-auto" : "lg:w-1/2"
                  } p-6 sm:p-10 flex flex-col justify-between`}
                >
                  <div className="space-y-5">
                    {/* Diary Page Header + Focus Mode Button */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#EAE3D5] dark:border-[#2E2832]">
                      <div>
                        <div className="text-[11px] font-mono text-[#8E8477] dark:text-[#9B9082]">
                          {isFocusMode
                            ? "MODE FOKUS · PENULISAN BEBAS GANGGUAN"
                            : "LEMBAR BARU · CATATAN HARIAN"}
                        </div>
                        <h1 className="font-serif-diary text-2xl text-[#24201C] dark:text-[#EFE9DF] mt-1">
                          {formatDiaryLongDate(entryDate)}
                        </h1>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <input
                          id="entry-date"
                          type="date"
                          aria-label="Pilih tanggal jurnal"
                          value={entryDate}
                          onChange={(e) => setEntryDate(e.target.value)}
                          className="px-2.5 py-1.5 rounded-md border border-[#DED6C6] dark:border-[#3A3340] bg-[#FAF7F0] dark:bg-[#242026] text-xs font-mono text-[#3B342D] dark:text-[#EFE9DF] focus:outline-none focus:border-[#1D3557] dark:focus:border-[#8FB3E8]"
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setIsFocusMode((prev) => !prev)}
                          title={isFocusMode ? "Keluar Mode Fokus (Esc)" : "Masuk Mode Fokus"}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                            isFocusMode
                              ? "bg-[#1D3557] dark:bg-[#3A5A8C] border-[#1D3557] dark:border-[#3A5A8C] text-[#FCFBF7]"
                              : "bg-[#FAF7F0] dark:bg-[#242026] border-[#DED6C6] dark:border-[#3A3340] text-[#3B342D] dark:text-[#DDD4C6] hover:bg-[#EFE9DD] dark:hover:bg-[#2E2932]"
                          }`}
                        >
                          {isFocusMode ? (
                            <>
                              <Minimize2 className="w-3.5 h-3.5" />
                              <span>Keluar Mode Fokus</span>
                            </>
                          ) : (
                            <>
                              <Maximize2 className="w-3.5 h-3.5" />
                              <span>Mode Fokus</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {isFocusMode && (
                      <div className="pb-2 border-b border-[#EAE3D5] dark:border-[#2E2832] space-y-2">
                        <button
                          type="button"
                          onClick={() => setShowFocusAudio((prev) => !prev)}
                          aria-expanded={showFocusAudio}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5E5549] dark:text-[#C8BEB0] hover:text-[#24201C] dark:hover:text-[#EFE9DF]"
                        >
                          <Volume2 className="w-3.5 h-3.5 text-[#1D3557] dark:text-[#8FB3E8]" />
                          <span>Suara Latar</span>
                          {showFocusAudio ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <div className={showFocusAudio ? "block" : "hidden"}>
                          <AmbientSoundPlayer />
                        </div>
                      </div>
                    )}

                    <form onSubmit={handleSubmitJournal} className="space-y-5">
                      {/* Journal Title Input */}
                      <div className="space-y-1">
                        <label
                          htmlFor="entry-title"
                          className="block text-xs font-medium text-[#5E5549] dark:text-[#C8BEB0]"
                        >
                          Judul Catatan (opsional)
                        </label>
                        <input
                          id="entry-title"
                          type="text"
                          value={entryTitle}
                          onChange={(e) => setEntryTitle(e.target.value)}
                          maxLength={160}
                          placeholder="Misal: Sore yang Tenang, Kecewa Tapi Belajar Ikhlas..."
                          className="w-full py-2 bg-transparent border-b border-[#D8D0C0] dark:border-[#3A3340] font-serif-diary text-base text-[#24201C] dark:text-[#EFE9DF] placeholder:font-sans placeholder:text-sm placeholder:text-[#A39A8B] dark:placeholder:text-[#6E6474] focus:outline-none focus:border-[#1D3557] dark:focus:border-[#8FB3E8] transition-colors"
                        />
                      </div>

                      {/* Handwritten Mood Line + Collapsible 12 Emotion Quick Choices */}
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label
                            htmlFor="mood-text"
                            className="text-xs font-medium text-[#5E5549] dark:text-[#C8BEB0]"
                          >
                            Perasaan hari ini
                          </label>
                          <button
                            type="button"
                            onClick={() => setShowMoodPicker((prev) => !prev)}
                            aria-expanded={showMoodPicker}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1D3557] dark:text-[#8FB3E8] hover:underline whitespace-nowrap shrink-0"
                          >
                            <span>Pilih cepat ({MOOD_CATEGORIES.length} perasaan)</span>
                            {showMoodPicker ? (
                              <ChevronUp className="w-3 h-3" />
                            ) : (
                              <ChevronDown className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                        <input
                          id="mood-text"
                          type="text"
                          value={moodText}
                          onChange={(e) => setMoodText(e.target.value)}
                          placeholder="Ketik perasaanmu (misal: kecewa, lelah, bersyukur) atau pilih di atas..."
                          className="w-full py-2 bg-transparent border-b border-[#D8D0C0] dark:border-[#3A3340] text-sm text-[#24201C] dark:text-[#EFE9DF] placeholder:text-[#A39A8B] dark:placeholder:text-[#6E6474] focus:outline-none focus:border-[#1D3557] dark:focus:border-[#8FB3E8] transition-colors"
                          required
                        />

                        {showMoodPicker && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {MOOD_CATEGORIES.map((cat) => {
                              const selected =
                                moodText.trim().toLowerCase() === cat.label.toLowerCase();
                              return (
                                <button
                                  key={cat.label}
                                  type="button"
                                  onClick={() => {
                                    setMoodText(cat.label);
                                    setShowMoodPicker(false);
                                  }}
                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap ${
                                    selected
                                      ? "bg-[#1D3557] dark:bg-[#2E4A73] border-[#1D3557] dark:border-[#2E4A73] text-[#FCFBF7]"
                                      : "bg-[#FAF7F0] dark:bg-[#242026] border-[#DED6C6] dark:border-[#3A3340] text-[#4F473E] dark:text-[#C8BEB0] hover:bg-[#EFE9DD] dark:hover:bg-[#2E2834]"
                                  }`}
                                >
                                  <span>{cat.emoji}</span>
                                  <span>{cat.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Collapsible Guided Writing Prompts */}
                      <div>
                        <button
                          type="button"
                          onClick={() => setShowPrompts((prev) => !prev)}
                          aria-expanded={showPrompts}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7D7366] dark:text-[#9B9082] hover:text-[#1D3557] dark:hover:text-[#8FB3E8] transition-colors"
                        >
                          <span>Pemantik tulisan (opsional)</span>
                          {showPrompts ? (
                            <ChevronUp className="w-3 h-3" />
                          ) : (
                            <ChevronDown className="w-3 h-3" />
                          )}
                        </button>
                        {showPrompts && (
                          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
                            {JOURNAL_PROMPTS.map((promptItem) => (
                              <button
                                key={promptItem}
                                type="button"
                                onClick={() => {
                                  handleInsertPrompt(promptItem);
                                  setShowPrompts(false);
                                }}
                                className="text-[11px] text-left text-[#1D3557] dark:text-[#8FB3E8] hover:underline"
                              >
                                + {promptItem}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Rich Word-Like Lined Diary Editor */}
                      <DiaryRichEditor
                        value={journalContent}
                        onChange={setJournalContent}
                        minRows={isFocusMode ? 12 : 9}
                        focusTrigger={editorFocusTrigger}
                      />

                      {formFeedback && (
                        <div className="p-3 rounded-lg bg-[#F1F5F9] dark:bg-[#242A35] border border-[#CBD5E1] dark:border-[#3A4559] text-xs text-[#1D3557] dark:text-[#A8C5F0] font-medium">
                          {formFeedback}
                        </div>
                      )}

                      <div className="pt-2 flex items-center justify-between gap-4">
                        <span className="text-[11px] text-[#8E8477] dark:text-[#9B9082] font-mono tabular-nums">
                          {charCount} karakter ·{" "}
                          {dbStatus?.connected ? "Neon DB" : "localStorage"}
                        </span>
                        <button
                          type="submit"
                          disabled={submitting}
                          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#1D3557] hover:bg-[#152843] dark:bg-[#2E4A73] dark:hover:bg-[#395A8C] text-[#FCFBF7] text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          {submitting ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>Mencatat...</span>
                            </>
                          ) : (
                            <>
                              <Feather className="w-4 h-4" />
                              <span>Simpan ke Buku Harian</span>
                            </>
                          )}
                        </button>
                      </div>
                    </form>
                  </div>
                </section>

                {/* CENTER BOOK SPINE CREASE (Hidden in Focus Mode) */}
                {!isFocusMode && (
                  <div
                    aria-hidden="true"
                    className="hidden lg:block w-8 shrink-0 diary-book-spine border-x border-[#EAE3D5]/80 dark:border-[#2A242E]"
                  />
                )}

                {/* RIGHT DIARY PAGE: Past Entries Archive (Hidden in Focus Mode) */}
                {!isFocusMode && (
                  <section className="lg:w-1/2 p-6 sm:p-10 border-t lg:border-t-0 border-[#EAE3D5] dark:border-[#2E2832] flex flex-col">
                    <div className="pb-4 border-b border-[#EAE3D5] dark:border-[#2E2832] space-y-4">
                      <div className="flex items-baseline justify-between gap-4">
                        <div>
                          <div className="text-[11px] font-mono text-[#8E8477] dark:text-[#9B9082]">
                            ARSIP LEMBARAN · RIWAYAT
                          </div>
                          <h2 className="font-serif-diary text-2xl text-[#24201C] dark:text-[#EFE9DF] mt-1">
                            Kisah Sebelumnya
                          </h2>
                        </div>
                        <span className="font-mono text-xs tabular-nums text-[#6F665A] dark:text-[#9B9082]">
                          {entries.length} lembar
                        </span>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2.5">
                        <div className="relative flex-1">
                          <Search className="w-3.5 h-3.5 text-[#8E8477] dark:text-[#9B9082] absolute left-3 top-2.5" />
                          <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Cari judul, kata, atau tanggal..."
                            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[#DED6C6] dark:border-[#3A3340] bg-[#FAF7F0] dark:bg-[#242026] text-xs text-[#24201C] dark:text-[#EFE9DF] placeholder:text-[#9E9484] dark:placeholder:text-[#786E7C] focus:outline-none focus:border-[#1D3557] dark:focus:border-[#8FB3E8]"
                          />
                        </div>
                        <select
                          aria-label="Filter suasana hati"
                          value={filterMood}
                          onChange={(e) => setFilterMood(e.target.value)}
                          className="px-3 py-1.5 rounded-lg border border-[#DED6C6] dark:border-[#3A3340] bg-[#FAF7F0] dark:bg-[#242026] text-xs text-[#3B342D] dark:text-[#EFE9DF] focus:outline-none focus:border-[#1D3557] dark:focus:border-[#8FB3E8]"
                        >
                          <option value="all">Semua Suasana Hati</option>
                          {MOOD_CATEGORIES.map((cat) => (
                            <option key={cat.label} value={cat.label}>
                              {cat.emoji} {cat.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => setShowCalendar((prev) => !prev)}
                          aria-expanded={showCalendar}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                            showCalendar || selectedCalendarDate
                              ? "bg-[#1D3557] dark:bg-[#2E4A73] border-[#1D3557] dark:border-[#2E4A73] text-[#FCFBF7]"
                              : "bg-[#FAF7F0] dark:bg-[#242026] border-[#DED6C6] dark:border-[#3A3340] text-[#3B342D] dark:text-[#EFE9DF] hover:bg-[#EFE9DD] dark:hover:bg-[#2D2832]"
                          }`}
                        >
                          <CalendarDays className="w-3.5 h-3.5" />
                          <span>Kalender</span>
                          {showCalendar ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="flex-1 pt-4">
                      {showCalendar ? (
                        <MonthlyCalendar
                          entries={entries}
                          selectedDate={selectedCalendarDate}
                          onSelectDate={setSelectedCalendarDate}
                          onWriteOnDate={(dateKey) => {
                            setEntryDate(dateKey);
                            setActiveTab("journal");
                            setEditorFocusTrigger((c) => c + 1);
                          }}
                        />
                      ) : selectedCalendarDate ? (
                        <div className="mb-4 px-3.5 py-2 rounded-lg bg-[#F7F3EA] dark:bg-[#221E25] border border-[#E2D9C8] dark:border-[#342D39] flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-[#4F473E] dark:text-[#C8BEB0]">
                            Menampilkan catatan tanggal{" "}
                            <strong className="font-medium text-[#24201C] dark:text-[#EFE9DF]">
                              {formatDiaryLongDate(selectedCalendarDate)}
                            </strong>
                          </span>
                          <div className="flex items-center gap-3 shrink-0">
                            <button
                              type="button"
                              onClick={() => setShowCalendar(true)}
                              className="text-[#1D3557] dark:text-[#8FB3E8] hover:underline font-medium"
                            >
                              Buka Kalender
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedCalendarDate(null)}
                              className="text-[#6F665A] dark:text-[#9B9082] hover:text-[#24201C] dark:hover:text-[#EFE9DF]"
                            >
                              Tampilkan semua
                            </button>
                          </div>
                        </div>
                      ) : null}

                      <MemoryFlashback entries={entries} onReflect={handleGetAiReflection} />

                      {loading ? (
                        <div className="space-y-6 py-6">
                          {[1, 2].map((n) => (
                            <div key={n} className="space-y-2 animate-pulse">
                              <div className="h-4 w-44 bg-[#EAE3D5] dark:bg-[#2D2832] rounded" />
                              <div className="h-14 w-full bg-[#F3EFE6] dark:bg-[#242026] rounded" />
                            </div>
                          ))}
                        </div>
                      ) : filteredEntries.length === 0 ? (
                        <div className="py-16 text-center space-y-2">
                          <p className="font-serif-diary text-lg text-[#3B342D] dark:text-[#DDD4C6]">
                            {entries.length === 0
                              ? "Lembaran buku harian masih kosong"
                              : selectedCalendarDate
                              ? `Belum ada catatan pada ${formatDiaryLongDate(selectedCalendarDate)}`
                              : "Tidak ada lembaran yang cocok"}
                          </p>
                          <p className="text-xs text-[#7D7366] dark:text-[#9B9082] max-w-xs mx-auto leading-relaxed">
                            {entries.length === 0
                              ? "Mulailah menuangkan cerita pertamamu di halaman sebelah kiri. Setiap perasaanmu berharga untuk dicatat."
                              : selectedCalendarDate
                              ? "Klik 'Tulis di tanggal ini' di kalender untuk mulai menulis pada tanggal tersebut."
                              : "Coba ubah kata kunci pencarian atau filter suasana hati."}
                          </p>
                        </div>
                      ) : (
                        <div className="divide-y divide-[#EAE3D5] dark:divide-[#2E2832]">
                          {filteredEntries.map((entry) => {
                            const meta = getMoodCategoryMeta(entry.mood_label, entry.mood_score);
                            const isEditing = editingId === entry.id;

                            return (
                              <article key={entry.id} className="py-5 space-y-3">
                                <div className="flex items-start justify-between gap-3">
                                  <div className="min-w-0">
                                    {entry.entry_title ? (
                                      <>
                                        <h3 className="font-serif-diary text-lg font-semibold text-[#24201C] dark:text-[#EFE9DF] leading-snug">
                                          {entry.entry_title}
                                        </h3>
                                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#6F665A] dark:text-[#9B9082] mt-1">
                                          <span>{formatDiaryLongDate(entry.entry_date)}</span>
                                          <span aria-hidden="true">·</span>
                                          <span>{entry.mood_emoji || meta.emoji}</span>
                                          <span className={`font-medium ${meta.textColor}`}>
                                            {entry.mood_label || meta.label}
                                          </span>
                                          <span aria-hidden="true">·</span>
                                          <span className="font-mono tabular-nums">
                                            Skor {entry.mood_score}/5
                                          </span>
                                        </div>
                                      </>
                                    ) : (
                                      <>
                                        <h3 className="font-serif-diary text-base font-semibold text-[#24201C] dark:text-[#EFE9DF]">
                                          {formatDiaryLongDate(entry.entry_date)}
                                        </h3>
                                        <div className="flex items-center gap-1.5 text-xs text-[#6F665A] dark:text-[#9B9082] mt-0.5">
                                          <span>{entry.mood_emoji || meta.emoji}</span>
                                          <span className={`font-medium ${meta.textColor}`}>
                                            {entry.mood_label || meta.label}
                                          </span>
                                          <span aria-hidden="true">·</span>
                                          <span className="font-mono tabular-nums">
                                            Skor {entry.mood_score}/5
                                          </span>
                                        </div>
                                      </>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => handleGetAiReflection(entry)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-[#1D3557] dark:text-[#8FB3E8] hover:bg-[#EFE9DD] dark:hover:bg-[#2A252E] transition-colors whitespace-nowrap shrink-0"
                                    >
                                      <Sparkles className="w-3.5 h-3.5 text-[#B5483A] dark:text-[#E29B63]" />
                                      <span>Refleksi</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        isEditing ? setEditingId(null) : handleStartEdit(entry)
                                      }
                                      aria-label="Edit catatan"
                                      className="p-1.5 rounded-md text-[#8E8477] dark:text-[#9B9082] hover:text-[#24201C] dark:hover:text-[#EFE9DF] hover:bg-[#EFE9DD] dark:hover:bg-[#2A252E] transition-colors"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDelete(entry.id)}
                                      aria-label="Hapus catatan"
                                      className="p-1.5 rounded-md text-[#8E8477] dark:text-[#9B9082] hover:text-[#B5483A] dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>

                                {isEditing ? (
                                  <div className="space-y-3 pt-2">
                                    <input
                                      type="text"
                                      value={editTitle}
                                      onChange={(e) => setEditTitle(e.target.value)}
                                      maxLength={160}
                                      placeholder="Judul catatan (opsional)..."
                                      className="w-full px-2.5 py-1.5 rounded-md border border-[#DED6C6] dark:border-[#3A3340] bg-[#FAF7F0] dark:bg-[#242026] text-xs font-medium text-[#24201C] dark:text-[#EFE9DF] placeholder:text-[#9E9484] dark:placeholder:text-[#786E7C]"
                                    />
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                      <input
                                        type="date"
                                        value={editDate}
                                        onChange={(e) => setEditDate(e.target.value)}
                                        className="px-2.5 py-1.5 rounded-md border border-[#DED6C6] dark:border-[#3A3340] bg-[#FAF7F0] dark:bg-[#242026] text-xs font-mono text-[#24201C] dark:text-[#EFE9DF]"
                                      />
                                      <input
                                        type="text"
                                        value={editMoodText}
                                        onChange={(e) => setEditMoodText(e.target.value)}
                                        placeholder="Ubah perasaan (opsional)..."
                                        className="px-2.5 py-1.5 rounded-md border border-[#DED6C6] dark:border-[#3A3340] bg-[#FAF7F0] dark:bg-[#242026] text-xs text-[#24201C] dark:text-[#EFE9DF] placeholder:text-[#9E9484] dark:placeholder:text-[#786E7C]"
                                      />
                                    </div>
                                    <DiaryRichEditor
                                      value={editContent}
                                      onChange={setEditContent}
                                      minRows={5}
                                    />
                                    <div className="flex items-center justify-end gap-2">
                                      <button
                                        type="button"
                                        onClick={() => setEditingId(null)}
                                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-[#DED6C6] dark:border-[#3A3340] text-xs font-medium text-[#5E5549] dark:text-[#C8BEB0] hover:bg-[#F3EFE6] dark:hover:bg-[#2A252E]"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                        <span>Batal</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleSaveEdit(entry)}
                                        disabled={savingEdit}
                                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#1D3557] hover:bg-[#152843] dark:bg-[#2E4A73] dark:hover:bg-[#395A8C] text-xs font-medium text-[#FCFBF7] disabled:opacity-50"
                                      >
                                        <Check className="w-3.5 h-3.5" />
                                        <span>{savingEdit ? "Menyimpan..." : "Simpan"}</span>
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <SafeDiaryRenderer content={entry.journal_content} />
                                )}
                              </article>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </section>
                )}
              </div>
              </>
            )}
          </div>
        </div>
      </main>

      {/* Nightly Reminder Floating Toast (Hidden in Focus Mode) */}
      {showReminderToast && !isFocusMode && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-40 max-w-sm bg-[#24201C] dark:bg-[#231E26] text-[#FCFBF7] rounded-xl p-4 shadow-xl border border-[#3B342D] dark:border-[#3D3443] space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Moon className="w-4 h-4 text-amber-300 mt-0.5 shrink-0" />
              <div>
                <div className="font-serif-diary text-sm font-semibold">
                  Waktunya Menulis Buku Harian
                </div>
                <p className="text-xs text-[#D5CCC0] mt-1 leading-relaxed">
                  Luangkan beberapa menit malam ini untuk mencatat perasaanmu agar konsistensi tetap terjaga.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowReminderToast(false)}
              aria-label="Tutup pengingat"
              className="text-[#9E9484] hover:text-white text-xs"
            >
              ✕
            </button>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowReminderToast(false)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-[#D5CCC0] hover:text-white"
            >
              Nanti
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("journal");
                setShowReminderToast(false);
                setEditorFocusTrigger((c) => c + 1);
              }}
              className="px-3 py-1.5 rounded-lg bg-[#B5483A] hover:bg-[#9C3B2E] text-white text-xs font-medium transition-colors"
            >
              Tulis Sekarang
            </button>
          </div>
        </div>
      )}

      {/* AI Reflection Modal */}
      {reflectingEntry && (
        <div className="fixed inset-0 bg-[#24201C]/45 dark:bg-black/65 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-[#FCFBF7] dark:bg-[#1E1A20] border border-[#D8D0C0] dark:border-[#3A3340] rounded-xl max-w-lg w-full p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#EAE3D5] dark:border-[#2E2832]">
              <div>
                <h3 className="font-serif-diary text-lg font-semibold text-[#24201C] dark:text-[#EFE9DF] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#B5483A] dark:text-[#E29B63]" />
                  <span>Teman Curhat AI</span>
                </h3>
                <p className="text-xs text-[#6F665A] dark:text-[#9B9082] mt-0.5">
                  Refleksi untuk lembar {formatDiaryLongDate(reflectingEntry.entry_date)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReflectingEntry(null)}
                aria-label="Tutup refleksi"
                className="p-1.5 rounded-lg text-[#8E8477] dark:text-[#9B9082] hover:text-[#24201C] dark:hover:text-[#EFE9DF] hover:bg-[#EFE9DD] dark:hover:bg-[#2A252E]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-lg bg-[#F5F0E6] dark:bg-[#262129] border border-[#E4DCCB] dark:border-[#38313D] space-y-1.5">
              {reflectingEntry.entry_title && (
                <div className="font-serif-diary text-sm font-semibold text-[#24201C] dark:text-[#EFE9DF]">
                  {reflectingEntry.entry_title}
                </div>
              )}
              <div className="text-xs text-[#4F473E] dark:text-[#C8BEB0] italic leading-relaxed">
                &ldquo;{extractPlainText(reflectingEntry.journal_content)}&rdquo;
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#24201C] dark:text-[#EFE9DF] flex items-center gap-1.5">
                <MessageCircle className="w-3.5 h-3.5 text-[#1D3557] dark:text-[#8FB3E8]" />
                <span>Tanggapan &amp; Refleksi</span>
              </div>

              {loadingAi ? (
                <div className="py-10 text-center space-y-2">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#1D3557] dark:text-[#8FB3E8]" />
                  <p className="text-xs text-[#6F665A] dark:text-[#9B9082]">
                    Sedang merangkai tanggapan yang hangat untukmu...
                  </p>
                </div>
              ) : (
                <div className="text-sm text-[#3B342D] dark:text-[#DDD4C6] dark:tracking-[0.005em] leading-relaxed whitespace-pre-wrap">
                  {aiReflection}
                </div>
              )}
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setReflectingEntry(null)}
                className="px-4 py-2 bg-[#1D3557] hover:bg-[#152843] dark:bg-[#2E4A73] dark:hover:bg-[#395A8C] text-[#FCFBF7] text-xs font-medium rounded-lg transition-colors"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {showPinModal && (
        <PinSettingsModal
          hasPin={Boolean(pinHash)}
          storedHash={pinHash}
          onClose={() => setShowPinModal(false)}
          onPinUpdated={(newHash) => setPinHash(newHash)}
          onLockNow={() => setIsLocked(true)}
        />
      )}
    </div>
  );
}
