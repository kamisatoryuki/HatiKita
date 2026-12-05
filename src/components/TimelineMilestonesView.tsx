import React, { useState, useEffect } from "react";
import {
  Flag,
  Plus,
  Trash2,
  Pencil,
  Check,
  X,
  Sparkles,
  Pin,
  BookOpen,
  Calendar,
  Search,
  Loader2,
  HeartHandshake,
} from "lucide-react";
import {
  AiInsight,
  JournalEntry,
  PersonalMilestone,
  TimelineItem,
  formatDiaryLongDate,
  getMoodCategoryMeta,
} from "../types/journal";
import { extractPlainText } from "../utils/safeDiaryContent";
import { apiFetch } from "../utils/apiClient";

const MILESTONE_CATEGORIES = [
  { id: "personal", label: "Pribadi" },
  { id: "karir", label: "Karier & Karya" },
  { id: "kesehatan", label: "Kesehatan" },
  { id: "hubungan", label: "Hubungan" },
  { id: "kreativitas", label: "Kreativitas" },
  { id: "spiritual", label: "Spiritual" },
];

const INSIGHT_TYPE_LABELS: Record<string, string> = {
  reflection: "Refleksi Curhat",
  pattern_insight: "Pola Suasana Hati",
  monthly_summary: "Ringkasan Bulanan",
  weekly_summary: "Ringkasan Mingguan",
  mood_analysis: "Analisis Perasaan",
};

interface TimelineMilestonesViewProps {
  entries: JournalEntry[];
  onOpenEntryInDiary: (dateKey: string) => void;
  onReflectEntry: (entry: JournalEntry) => void;
}

export const TimelineMilestonesView: React.FC<TimelineMilestonesViewProps> = ({
  entries,
  onOpenEntryInDiary,
  onReflectEntry,
}) => {
  const [timelineItems, setTimelineItems] = useState<TimelineItem[]>([]);
  const [milestones, setMilestones] = useState<PersonalMilestone[]>([]);
  const [insights, setInsights] = useState<AiInsight[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Timeline filters
  const [timelineFilter, setTimelineFilter] = useState<"all" | "journal" | "milestone" | "pinned">(
    "all"
  );
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Milestone form state
  const [showMilestoneForm, setShowMilestoneForm] = useState<boolean>(false);
  const [editingMilestoneId, setEditingMilestoneId] = useState<number | null>(null);
  const [mTitle, setMTitle] = useState<string>("");
  const [mDate, setMDate] = useState<string>(new Date().toISOString().split("T")[0]);
  const [mCategory, setMCategory] = useState<string>("personal");
  const [mDescription, setMDescription] = useState<string>("");
  const [mLinkedEntryId, setMLinkedEntryId] = useState<string>("");
  const [savingMilestone, setSavingMilestone] = useState<boolean>(false);

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [tlRes, msRes, insRes] = await Promise.all([
        apiFetch("/api/timeline"),
        apiFetch("/api/milestones"),
        apiFetch("/api/insights"),
      ]);
      if (!tlRes.ok || !msRes.ok || !insRes.ok) {
        throw new Error("Gagal memuat data linimasa, pencapaian, atau insight AI.");
      }
      const [tlData, msData, insData] = await Promise.all([
        tlRes.json(),
        msRes.json(),
        insRes.json(),
      ]);
      setTimelineItems(Array.isArray(tlData.items) ? tlData.items : []);
      setMilestones(Array.isArray(msData) ? msData : []);
      setInsights(Array.isArray(insData) ? insData : []);
    } catch (err: any) {
      setError(err.message || "Terjadi kendala saat memuat Linimasa & Momen.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [entries.length]);

  const resetForm = () => {
    setEditingMilestoneId(null);
    setMTitle("");
    setMDate(new Date().toISOString().split("T")[0]);
    setMCategory("personal");
    setMDescription("");
    setMLinkedEntryId("");
    setShowMilestoneForm(false);
  };

  const startEditMilestone = (m: PersonalMilestone) => {
    setEditingMilestoneId(m.id);
    setMTitle(m.title);
    setMDate(m.milestone_date);
    setMCategory(m.category || "personal");
    setMDescription(m.description || "");
    setMLinkedEntryId(m.journal_entry_id ? String(m.journal_entry_id) : "");
    setShowMilestoneForm(true);
  };

  const handleSaveMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mTitle.trim() || !mDate) return;
    setSavingMilestone(true);
    setError(null);

    try {
      const payload = {
        title: mTitle.trim(),
        milestone_date: mDate,
        category: mCategory,
        description: mDescription.trim() || null,
        journal_entry_id: mLinkedEntryId ? Number(mLinkedEntryId) : null,
      };
      const url = editingMilestoneId ? `/api/milestones/${editingMilestoneId}` : "/api/milestones";
      const method = editingMilestoneId ? "PATCH" : "POST";

      const res = await apiFetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan pencapaian.");

      resetForm();
      await loadAll();
    } catch (err: any) {
      setError(err.message || "Gagal menyimpan pencapaian pribadi.");
    } finally {
      setSavingMilestone(false);
    }
  };

  const handleDeleteMilestone = async (id: number) => {
    setError(null);
    try {
      const res = await apiFetch(`/api/milestones/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Gagal menghapus pencapaian.");
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDeleteInsight = async (id: number) => {
    setError(null);
    try {
      const res = await apiFetch(`/api/insights/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Gagal menghapus insight.");
      setInsights((prev) => prev.filter((i) => i.id !== id));
    } catch (err: any) {
      setError(err.message);
    }
  };

  const filteredTimeline = timelineItems.filter((item) => {
    if (timelineFilter === "journal" && item.item_type !== "journal") return false;
    if (timelineFilter === "milestone" && item.item_type !== "milestone") return false;
    if (timelineFilter === "pinned" && (!item.entry || !item.entry.is_pinned)) return false;

    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    if (item.item_type === "journal" && item.entry) {
      const plain = extractPlainText(item.entry.journal_content).toLowerCase();
      return (
        (item.entry.entry_title || "").toLowerCase().includes(q) ||
        plain.includes(q) ||
        item.entry.entry_date.includes(q)
      );
    }
    if (item.item_type === "milestone" && item.milestone) {
      return (
        item.milestone.title.toLowerCase().includes(q) ||
        (item.milestone.description || "").toLowerCase().includes(q) ||
        item.milestone.milestone_date.includes(q)
      );
    }
    return true;
  });

  return (
    <div className="p-6 sm:p-10 space-y-8">
      {error && (
        <div className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-900 dark:text-rose-200 flex items-center justify-between gap-4">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="underline shrink-0">
            Tutup
          </button>
        </div>
      )}

      {/* Two-column editorial layout: Timeline (Left) | Milestones + Saved Insights (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* LEFT COLUMN: MEMORY TIMELINE */}
        <section className="lg:col-span-7 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-[#EAE3D5] dark:border-[#2E2832]">
            <div>
              <div className="text-[11px] font-mono text-[#8E8477] dark:text-[#9B9082]">
                LINIMASA KENANGAN · JURNAL &amp; PENCAPAIAN
              </div>
              <h2 className="font-serif-diary text-2xl text-[#24201C] dark:text-[#EFE9DF] mt-1">
                Memory Timeline
              </h2>
            </div>

            <span className="text-xs font-mono tabular-nums text-[#6F665A] dark:text-[#9B9082]">
              {filteredTimeline.length} momen ditampilkan
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#8E8477] dark:text-[#9B9082] absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari momen, judul, atau tanggal..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[#DED6C6] dark:border-[#3A3340] bg-[#FAF7F0] dark:bg-[#242026] text-xs text-[#24201C] dark:text-[#EFE9DF] placeholder:text-[#9E9484] dark:placeholder:text-[#786E7C] focus:outline-none focus:border-[#1D3557] dark:focus:border-[#8FB3E8]"
              />
            </div>

            <div className="inline-flex items-center p-0.5 bg-[#EFE9DD] dark:bg-[#242026] rounded-lg self-start">
              {(
                [
                  { id: "all", label: "Semua" },
                  { id: "journal", label: "Jurnal" },
                  { id: "milestone", label: "Momen" },
                  { id: "pinned", label: "Disematkan" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTimelineFilter(tab.id)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    timelineFilter === tab.id
                      ? "bg-[#FCFBF7] dark:bg-[#352F3A] text-[#24201C] dark:text-[#EFE9DF] shadow-xs"
                      : "text-[#6F665A] dark:text-[#9B9082] hover:text-[#24201C] dark:hover:text-[#EFE9DF]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="py-12 text-center space-y-2">
              <Loader2 className="w-5 h-5 animate-spin mx-auto text-[#1D3557] dark:text-[#8FB3E8]" />
              <p className="text-xs text-[#6F665A] dark:text-[#9B9082]">
                Menyusun linimasa kenanganmu...
              </p>
            </div>
          ) : filteredTimeline.length === 0 ? (
            <div className="py-14 text-center border border-dashed border-[#D8D0C0] dark:border-[#3A3340] rounded-lg bg-[#F7F3EA]/60 dark:bg-[#242026]/60 space-y-2">
              <p className="font-serif-diary text-base text-[#3B342D] dark:text-[#DDD4C6]">
                Belum ada momen pada filter ini
              </p>
              <p className="text-xs text-[#6F665A] dark:text-[#9B9082] max-w-xs mx-auto leading-relaxed">
                Tulis catatan harian atau tambahkan pencapaian pentingmu di sebelah kanan untuk melihat jejak perjalananmu di sini.
              </p>
            </div>
          ) : (
            <div className="relative pl-6 space-y-6 before:content-[''] before:absolute before:left-2 before:top-2 before:bottom-2 before:w-px before:bg-[#DED6C6] dark:before:bg-[#342D39]">
              {filteredTimeline.map((item) => {
                if (item.item_type === "milestone" && item.milestone) {
                  const m = item.milestone;
                  return (
                    <article key={item.uid} className="relative pb-4 border-b border-[#EAE3D5] dark:border-[#2E2832]">
                      <span
                        aria-hidden="true"
                        className="absolute -left-[22px] top-1.5 w-3 h-3 rounded-full bg-[#B5483A] dark:bg-[#E29B63] ring-4 ring-[#FCFBF7] dark:ring-[#1C191E]"
                      />
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#7D7366] dark:text-[#9B9082]">
                            <span className="font-medium text-[#B5483A] dark:text-[#E29B63] inline-flex items-center gap-1">
                              <Flag className="w-3 h-3" />
                              <span>Pencapaian</span>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{formatDiaryLongDate(m.milestone_date)}</span>
                            <span aria-hidden="true">·</span>
                            <span className="capitalize">{m.category}</span>
                          </div>
                          <h3 className="font-serif-diary text-base font-semibold text-[#24201C] dark:text-[#EFE9DF]">
                            {m.title}
                          </h3>
                          {m.description && (
                            <p className="text-xs text-[#4F473E] dark:text-[#C8BEB0] leading-relaxed">
                              {m.description}
                            </p>
                          )}
                          {m.linked_entry_date && (
                            <button
                              type="button"
                              onClick={() => onOpenEntryInDiary(m.linked_entry_date!)}
                              className="inline-flex items-center gap-1 text-[11px] text-[#1D3557] dark:text-[#8FB3E8] hover:underline pt-1"
                            >
                              <BookOpen className="w-3 h-3" />
                              <span>
                                Terkait jurnal {formatDiaryLongDate(m.linked_entry_date)}
                                {m.linked_entry_title ? ` (${m.linked_entry_title})` : ""}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                }

                if (item.item_type === "journal" && item.entry) {
                  const e = item.entry;
                  const meta = getMoodCategoryMeta(e.mood_label, e.mood_score);
                  const plain = extractPlainText(e.journal_content);

                  return (
                    <article key={item.uid} className="relative pb-4 border-b border-[#EAE3D5] dark:border-[#2E2832]">
                      <span
                        aria-hidden="true"
                        className="absolute -left-[22px] top-1.5 w-3 h-3 rounded-full bg-[#1D3557] dark:bg-[#8FB3E8] ring-4 ring-[#FCFBF7] dark:ring-[#1C191E]"
                      />
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#7D7366] dark:text-[#9B9082]">
                            {e.is_pinned && (
                              <>
                                <span className="inline-flex items-center gap-0.5 text-[#B5483A] dark:text-[#E29B63] font-medium">
                                  <Pin className="w-3 h-3" />
                                  <span>Disematkan</span>
                                </span>
                                <span aria-hidden="true">·</span>
                              </>
                            )}
                            <span className="font-mono tabular-nums">{formatDiaryLongDate(e.entry_date)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{e.mood_emoji || meta.emoji}</span>
                            <span className={`font-medium ${meta.textColor}`}>
                              {e.mood_label || meta.label}
                            </span>
                          </div>

                          <h3 className="font-serif-diary text-base font-semibold text-[#24201C] dark:text-[#EFE9DF]">
                            {e.entry_title || "Catatan Harian"}
                          </h3>

                          <p className="text-xs text-[#4F473E] dark:text-[#C8BEB0] leading-relaxed line-clamp-3">
                            {plain || "(Lampiran foto kenangan)"}
                          </p>

                          {e.gratitude_items && e.gratitude_items.length > 0 && (
                            <div className="pt-1 text-[11px] text-[#2D6A4F] dark:text-[#74C69D] flex items-center gap-1.5">
                              <HeartHandshake className="w-3 h-3 shrink-0" />
                              <span className="truncate">
                                Bersyukur: {e.gratitude_items.map((g) => g.item_text).join(" · ")}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => onReflectEntry(e)}
                            className="text-[11px] font-medium text-[#1D3557] dark:text-[#8FB3E8] hover:underline whitespace-nowrap"
                          >
                            Refleksi
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenEntryInDiary(e.entry_date)}
                            className="text-[11px] text-[#6F665A] dark:text-[#9B9082] hover:text-[#24201C] dark:hover:text-[#EFE9DF] hover:underline whitespace-nowrap"
                          >
                            Buka
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                }

                return null;
              })}
            </div>
          )}
        </section>

        {/* RIGHT COLUMN: PERSONAL MILESTONES + SAVED AI INSIGHTS */}
        <aside className="lg:col-span-5 space-y-8 lg:pl-6 lg:border-l lg:border-[#EAE3D5] dark:lg:border-[#2E2832]">
          {/* Personal Milestones Section */}
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-serif-diary text-lg font-semibold text-[#24201C] dark:text-[#EFE9DF] flex items-center gap-2">
                  <Flag className="w-4 h-4 text-[#B5483A] dark:text-[#E29B63]" />
                  <span>Personal Milestones</span>
                </h3>
                <p className="text-xs text-[#6F665A] dark:text-[#9B9082] mt-0.5">
                  Catat momen bersejarah dan pencapaian berharga dalam hidupmu.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (showMilestoneForm) resetForm();
                  else setShowMilestoneForm(true);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1D3557] hover:bg-[#152843] dark:bg-[#2E4A73] dark:hover:bg-[#395A8C] text-[#FCFBF7] text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              >
                {showMilestoneForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                <span>{showMilestoneForm ? "Tutup" : "Tambah"}</span>
              </button>
            </div>

            {showMilestoneForm && (
              <form
                onSubmit={handleSaveMilestone}
                className="p-4 rounded-lg bg-[#FAF7F0] dark:bg-[#242026] border border-[#DED6C6] dark:border-[#3A3340] space-y-3"
              >
                <div>
                  <label className="block text-[11px] font-medium text-[#5E5549] dark:text-[#C8BEB0] mb-1">
                    Judul Pencapaian *
                  </label>
                  <input
                    type="text"
                    value={mTitle}
                    onChange={(e) => setMTitle(e.target.value)}
                    placeholder="Misal: Menyelesaikan proyek pertama, Lari 5km..."
                    className="w-full px-3 py-1.5 rounded-md border border-[#DED6C6] dark:border-[#3A3340] bg-white dark:bg-[#1C191E] text-xs text-[#24201C] dark:text-[#EFE9DF] focus:outline-none focus:border-[#1D3557] dark:focus:border-[#8FB3E8]"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-[#5E5549] dark:text-[#C8BEB0] mb-1">
                      Tanggal *
                    </label>
                    <input
                      type="date"
                      value={mDate}
                      onChange={(e) => setMDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-md border border-[#DED6C6] dark:border-[#3A3340] bg-white dark:bg-[#1C191E] text-xs font-mono text-[#24201C] dark:text-[#EFE9DF]"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#5E5549] dark:text-[#C8BEB0] mb-1">
                      Kategori
                    </label>
                    <select
                      value={mCategory}
                      onChange={(e) => setMCategory(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-md border border-[#DED6C6] dark:border-[#3A3340] bg-white dark:bg-[#1C191E] text-xs text-[#24201C] dark:text-[#EFE9DF]"
                    >
                      {MILESTONE_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#5E5549] dark:text-[#C8BEB0] mb-1">
                    Cerita Singkat (opsional)
                  </label>
                  <textarea
                    rows={2}
                    value={mDescription}
                    onChange={(e) => setMDescription(e.target.value)}
                    placeholder="Apa makna momen ini bagimu?"
                    className="w-full px-3 py-1.5 rounded-md border border-[#DED6C6] dark:border-[#3A3340] bg-white dark:bg-[#1C191E] text-xs text-[#24201C] dark:text-[#EFE9DF] focus:outline-none focus:border-[#1D3557] dark:focus:border-[#8FB3E8]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#5E5549] dark:text-[#C8BEB0] mb-1">
                    Tautkan ke Catatan Jurnal (opsional)
                  </label>
                  <select
                    value={mLinkedEntryId}
                    onChange={(e) => setMLinkedEntryId(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-[#DED6C6] dark:border-[#3A3340] bg-white dark:bg-[#1C191E] text-xs text-[#24201C] dark:text-[#EFE9DF]"
                  >
                    <option value="">Tidak ditautkan</option>
                    {entries.slice(0, 40).map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.entry_date} — {e.entry_title || extractPlainText(e.journal_content).slice(0, 40) || "Catatan"}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={resetForm}
                    className="px-3 py-1.5 rounded-md border border-[#DED6C6] dark:border-[#3A3340] text-xs text-[#5E5549] dark:text-[#C8BEB0]"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={savingMilestone}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#1D3557] hover:bg-[#152843] dark:bg-[#2E4A73] text-[#FCFBF7] text-xs font-medium disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{savingMilestone ? "Menyimpan..." : editingMilestoneId ? "Perbarui" : "Simpan"}</span>
                  </button>
                </div>
              </form>
            )}

            {milestones.length === 0 ? (
              <div className="py-8 text-center border border-dashed border-[#D8D0C0] dark:border-[#3A3340] rounded-lg bg-[#F7F3EA]/50 dark:bg-[#242026]/50">
                <p className="text-xs text-[#6F665A] dark:text-[#9B9082]">
                  Belum ada pencapaian tercatat. Klik &ldquo;Tambah&rdquo; untuk mengabadikan momen pentingmu.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#EAE3D5] dark:divide-[#2E2832] border-y border-[#EAE3D5] dark:border-[#2E2832]">
                {milestones.map((m) => (
                  <div key={m.id} className="py-3.5 flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="text-[11px] font-mono tabular-nums text-[#7D7366] dark:text-[#9B9082] flex items-center gap-1.5">
                        <Calendar className="w-3 h-3" />
                        <span>{formatDiaryLongDate(m.milestone_date)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize font-sans">{m.category}</span>
                      </div>
                      <div className="font-serif-diary text-sm font-semibold text-[#24201C] dark:text-[#EFE9DF]">
                        {m.title}
                      </div>
                      {m.description && (
                        <p className="text-xs text-[#5E5549] dark:text-[#C8BEB0] leading-relaxed">
                          {m.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditMilestone(m)}
                        aria-label="Edit pencapaian"
                        className="p-1.5 rounded text-[#8E8477] hover:text-[#24201C] dark:hover:text-[#EFE9DF] hover:bg-[#EFE9DD] dark:hover:bg-[#2A252E]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteMilestone(m.id)}
                        aria-label="Hapus pencapaian"
                        className="p-1.5 rounded text-[#8E8477] hover:text-[#B5483A] dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Saved AI Insights Archive */}
          <section className="space-y-4 pt-6 border-t border-[#EAE3D5] dark:border-[#2E2832]">
            <div>
              <h3 className="font-serif-diary text-lg font-semibold text-[#24201C] dark:text-[#EFE9DF] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#B5483A] dark:text-[#E29B63]" />
                <span>Insight AI Tersimpan</span>
              </h3>
              <p className="text-xs text-[#6F665A] dark:text-[#9B9082] mt-0.5">
                Kumpulan refleksi dan rangkuman pola yang kamu pilih untuk disimpan.
              </p>
            </div>

            {insights.length === 0 ? (
              <div className="py-8 text-center border border-dashed border-[#D8D0C0] dark:border-[#3A3340] rounded-lg bg-[#F7F3EA]/50 dark:bg-[#242026]/50">
                <p className="text-xs text-[#6F665A] dark:text-[#9B9082] px-4 leading-relaxed">
                  Belum ada insight tersimpan. Buka &ldquo;Refleksi&rdquo; pada catatan jurnal atau buat insight pola di tab Tren Bulanan lalu klik &ldquo;Simpan Insight&rdquo;.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {insights.map((ins) => (
                  <div
                    key={ins.id}
                    className="p-4 rounded-lg bg-[#FAF7F0] dark:bg-[#242026] border border-[#E2D9C8] dark:border-[#342D39] space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-[11px] text-[#7D7366] dark:text-[#9B9082]">
                        <span className="font-semibold text-[#1D3557] dark:text-[#8FB3E8]">
                          {INSIGHT_TYPE_LABELS[ins.insight_type] || ins.insight_type}
                        </span>
                        {ins.entry_date && (
                          <>
                            <span className="mx-1.5">·</span>
                            <span className="font-mono tabular-nums">
                              {formatDiaryLongDate(ins.entry_date)}
                            </span>
                          </>
                        )}
                        {!ins.entry_date && ins.period_start && ins.period_end && (
                          <>
                            <span className="mx-1.5">·</span>
                            <span className="font-mono tabular-nums">
                              {ins.period_start} s.d. {ins.period_end}
                            </span>
                          </>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteInsight(ins.id)}
                        aria-label="Hapus insight tersimpan"
                        className="p-1 rounded text-[#8E8477] hover:text-[#B5483A] dark:hover:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-xs text-[#3B342D] dark:text-[#DDD4C6] leading-relaxed whitespace-pre-wrap">
                      {ins.content}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
};
