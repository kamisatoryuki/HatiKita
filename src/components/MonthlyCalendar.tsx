import React, { useMemo, useState, useEffect } from "react";
import { ChevronLeft, ChevronRight, CalendarDays, Feather, X } from "lucide-react";
import {
  JournalEntry,
  INDONESIAN_MONTHS_LONG,
  formatDiaryLongDate,
  getMoodCategoryMeta,
} from "../types/journal";

interface MonthlyCalendarProps {
  entries: JournalEntry[];
  selectedDate: string | null;
  onSelectDate: (dateKey: string | null) => void;
  onWriteOnDate: (dateKey: string) => void;
}

const WEEKDAY_LABELS = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

function padTwo(n: number): string {
  return String(n).padStart(2, "0");
}

export const MonthlyCalendar: React.FC<MonthlyCalendarProps> = ({
  entries,
  selectedDate,
  onSelectDate,
  onWriteOnDate,
}) => {
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${padTwo(today.getMonth() + 1)}-${padTwo(
    today.getDate()
  )}`;

  const [viewYear, setViewYear] = useState<number>(today.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(today.getMonth()); // 0-indexed

  // Sync calendar month if an entry date is selected externally
  useEffect(() => {
    if (!selectedDate) return;
    const parts = selectedDate.split("-").map(Number);
    if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1])) {
      setViewYear(parts[0]);
      setViewMonth(parts[1] - 1);
    }
  }, [selectedDate]);

  // Group entries by YYYY-MM-DD
  const entriesByDate = useMemo(() => {
    const map = new Map<string, JournalEntry[]>();
    for (const entry of entries) {
      if (!entry.entry_date) continue;
      const list = map.get(entry.entry_date) || [];
      list.push(entry);
      map.set(entry.entry_date, list);
    }
    return map;
  }, [entries]);

  const monthPrefix = `${viewYear}-${padTwo(viewMonth + 1)}-`;
  const daysWrittenThisMonth = useMemo(() => {
    let count = 0;
    for (const key of entriesByDate.keys()) {
      if (key.startsWith(monthPrefix)) count++;
    }
    return count;
  }, [entriesByDate, monthPrefix]);

  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
  const totalDaysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const calendarCells = useMemo(() => {
    const cells: Array<{ day: number | null; dateKey: string | null }> = [];
    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push({ day: null, dateKey: null });
    }
    for (let d = 1; d <= totalDaysInMonth; d++) {
      const dateKey = `${viewYear}-${padTwo(viewMonth + 1)}-${padTwo(d)}`;
      cells.push({ day: d, dateKey });
    }
    return cells;
  }, [firstDayOfWeek, totalDaysInMonth, viewYear, viewMonth]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleGoToday = () => {
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    onSelectDate(todayKey);
  };

  const selectedDayEntries = selectedDate ? entriesByDate.get(selectedDate) || [] : [];

  return (
    <div className="mb-5 p-4 rounded-lg bg-[#F7F3EA] dark:bg-[#221E25] border border-[#E2D9C8] dark:border-[#342D39] space-y-3 transition-colors duration-200">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <CalendarDays className="w-4 h-4 text-[#1D3557] dark:text-[#8FB3E8] shrink-0" />
          <div className="min-w-0">
            <h3 className="font-serif-diary text-sm font-semibold text-[#24201C] dark:text-[#EFE9DF] truncate">
              {INDONESIAN_MONTHS_LONG[viewMonth]} {viewYear}
            </h3>
          </div>
          <span className="text-[11px] text-[#7D7366] dark:text-[#9B9082] font-mono tabular-nums whitespace-nowrap">
            · {daysWrittenThisMonth} hari terisi
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleGoToday}
            className="px-2 py-1 rounded text-[11px] font-medium text-[#1D3557] dark:text-[#8FB3E8] hover:bg-[#EAE2D3] dark:hover:bg-[#2F2935] transition-colors whitespace-nowrap"
          >
            Hari Ini
          </button>
          <button
            type="button"
            onClick={handlePrevMonth}
            aria-label="Bulan sebelumnya"
            className="p-1 rounded text-[#5E5549] dark:text-[#C8BEB0] hover:bg-[#EAE2D3] dark:hover:bg-[#2F2935] transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleNextMonth}
            aria-label="Bulan berikutnya"
            className="p-1 rounded text-[#5E5549] dark:text-[#C8BEB0] hover:bg-[#EAE2D3] dark:hover:bg-[#2F2935] transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Weekday Headings */}
      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAY_LABELS.map((dayName) => (
          <div
            key={dayName}
            className="text-[10px] font-medium text-[#8E8477] dark:text-[#8E8294] py-0.5"
          >
            {dayName}
          </div>
        ))}
      </div>

      {/* Calendar Grid */}
      <div className="grid grid-cols-7 gap-1">
        {calendarCells.map((cell, idx) => {
          if (!cell.day || !cell.dateKey) {
            return <div key={`empty-${idx}`} className="h-10 sm:h-11" />;
          }

          const dayEntries = entriesByDate.get(cell.dateKey) || [];
          const hasEntries = dayEntries.length > 0;
          const isSelected = selectedDate === cell.dateKey;
          const isToday = cell.dateKey === todayKey;

          const latestEntry = dayEntries[0];
          const moodMeta = latestEntry
            ? getMoodCategoryMeta(latestEntry.mood_label, latestEntry.mood_score)
            : null;
          const emojiIndicator = latestEntry?.mood_emoji || moodMeta?.emoji;

          const tooltipText = hasEntries
            ? `${formatDiaryLongDate(cell.dateKey)} · ${dayEntries.length} catatan (${
                latestEntry.mood_label || moodMeta?.label
              })`
            : `${formatDiaryLongDate(cell.dateKey)} · Belum ada catatan`;

          return (
            <button
              key={cell.dateKey}
              type="button"
              title={tooltipText}
              onClick={() => onSelectDate(isSelected ? null : cell.dateKey)}
              className={`h-10 sm:h-11 rounded-md border flex flex-col items-center justify-center transition-colors relative ${
                isSelected
                  ? "bg-[#1D3557] dark:bg-[#2E4A73] border-[#1D3557] dark:border-[#2E4A73] text-[#FCFBF7]"
                  : hasEntries
                  ? "bg-[#FCFBF7] dark:bg-[#2B2531] border-[#D8CEBC] dark:border-[#42384A] text-[#24201C] dark:text-[#EFE9DF] hover:bg-[#EFE9DD] dark:hover:bg-[#352E3C]"
                  : isToday
                  ? "bg-transparent border-[#1D3557]/45 dark:border-[#8FB3E8]/45 text-[#1D3557] dark:text-[#8FB3E8] hover:bg-[#EFE9DD]/70 dark:hover:bg-[#2B2531]/70"
                  : "bg-transparent border-transparent text-[#6F665A] dark:text-[#9B9082] hover:bg-[#EFE9DD]/70 dark:hover:bg-[#2B2531]/60"
              }`}
            >
              <span
                className={`text-[11px] font-mono tabular-nums leading-none ${
                  hasEntries || isToday ? "font-semibold" : "font-normal"
                }`}
              >
                {cell.day}
              </span>

              {hasEntries ? (
                <span className="text-[10px] leading-none mt-1 flex items-center gap-0.5">
                  <span>{emojiIndicator}</span>
                  {dayEntries.length > 1 && (
                    <span
                      className={`text-[9px] font-mono tabular-nums ${
                        isSelected ? "text-[#FCFBF7]/90" : "text-[#7D7366] dark:text-[#A89D8E]"
                      }`}
                    >
                      {dayEntries.length}
                    </span>
                  )}
                </span>
              ) : (
                <span
                  aria-hidden="true"
                  className={`w-1 h-1 rounded-full mt-1.5 ${
                    isToday
                      ? isSelected
                        ? "bg-[#FCFBF7]"
                        : "bg-[#1D3557] dark:bg-[#8FB3E8]"
                      : "bg-transparent"
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Selected Date Contextual Bar */}
      {selectedDate && (
        <div className="pt-2.5 border-t border-[#E2D9C8] dark:border-[#342D39] flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="text-[#4F473E] dark:text-[#C8BEB0]">
            {formatDiaryLongDate(selectedDate)} ·{" "}
            <span className="font-mono tabular-nums font-medium text-[#24201C] dark:text-[#EFE9DF]">
              {selectedDayEntries.length > 0
                ? `${selectedDayEntries.length} catatan`
                : "Belum ada catatan"}
            </span>
          </span>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onWriteOnDate(selectedDate)}
              className="inline-flex items-center gap-1 font-medium text-[#1D3557] dark:text-[#8FB3E8] hover:underline whitespace-nowrap"
            >
              <Feather className="w-3 h-3" />
              <span>Tulis di tanggal ini</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectDate(null)}
              className="inline-flex items-center gap-1 text-[#6F665A] dark:text-[#9B9082] hover:text-[#24201C] dark:hover:text-[#EFE9DF] whitespace-nowrap"
            >
              <X className="w-3 h-3" />
              <span>Semua tanggal</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
