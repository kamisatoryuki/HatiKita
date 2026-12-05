import React, { useState, useMemo } from "react";
import { History, RefreshCw, Sparkles } from "lucide-react";
import {
  JournalEntry,
  formatDiaryLongDate,
  getMoodCategoryMeta,
} from "../types/journal";
import { extractPlainText } from "../utils/safeDiaryContent";

interface MemoryFlashbackProps {
  entries: JournalEntry[];
  onReflect: (entry: JournalEntry) => void;
}

export const MemoryFlashback: React.FC<MemoryFlashbackProps> = ({ entries, onReflect }) => {
  const [shuffleIndex, setShuffleIndex] = useState(0);

  const today = new Date();
  const todayStr = today.toISOString().split("T")[0];
  const todayDay = today.getDate();

  const pastEntries = useMemo(() => {
    const older = entries.filter((e) => e.entry_date < todayStr);
    if (older.length === 0) return [];

    // Prioritize entries from the same day of month in earlier months/years
    const sameDayMatches = older.filter((e) => {
      const parts = e.entry_date.split("-");
      return parts.length === 3 && Number(parts[2]) === todayDay;
    });

    return sameDayMatches.length > 0 ? sameDayMatches : older;
  }, [entries, todayStr, todayDay]);

  if (pastEntries.length === 0) return null;

  const activeMemory = pastEntries[shuffleIndex % pastEntries.length];
  const meta = getMoodCategoryMeta(activeMemory.mood_label, activeMemory.mood_score);
  const plainSnippet = extractPlainText(activeMemory.journal_content);

  const isExactSameDay = Number(activeMemory.entry_date.split("-")[2]) === todayDay;

  return (
    <div className="mb-5 p-4 rounded-lg bg-[#F6F1E7] dark:bg-[#242026] border border-[#E2D9C8] dark:border-[#362F3B] space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#5C4B3B] dark:text-[#DFCBB3]">
          <History className="w-3.5 h-3.5 text-[#B5483A] dark:text-[#E29B63]" />
          <span>
            {isExactSameDay ? "Kilas Balik · Tanggal Sama di Masa Lalu" : "Kilas Balik Kenangan"}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {pastEntries.length > 1 && (
            <button
              type="button"
              onClick={() => setShuffleIndex((i) => i + 1)}
              title="Lihat kenangan lainnya"
              className="inline-flex items-center gap-1 text-[11px] text-[#6F665A] dark:text-[#9B9082] hover:text-[#24201C] dark:hover:text-[#EFE9DF]"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Lainnya</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onReflect(activeMemory)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1D3557] dark:text-[#8FB3E8] hover:underline"
          >
            <Sparkles className="w-3 h-3 text-[#B5483A] dark:text-[#E29B63]" />
            <span>Refleksi</span>
          </button>
        </div>
      </div>

      <div className="space-y-0.5">
        {activeMemory.entry_title && (
          <div className="font-serif-diary text-sm font-semibold text-[#24201C] dark:text-[#EFE9DF]">
            {activeMemory.entry_title}
          </div>
        )}
        <div className="text-xs text-[#6F665A] dark:text-[#9B9082]">
          <span className="font-serif-diary font-medium text-[#24201C] dark:text-[#DDD4C6]">
            {formatDiaryLongDate(activeMemory.entry_date)}
          </span>{" "}
          · {activeMemory.mood_emoji || meta.emoji} {activeMemory.mood_label || meta.label}
        </div>
      </div>

      <p className="text-xs text-[#4F473E] dark:text-[#C8BEB0] italic leading-relaxed line-clamp-3">
        &ldquo;{plainSnippet || "(Lampiran foto kenangan)"}&rdquo;
      </p>
    </div>
  );
};
