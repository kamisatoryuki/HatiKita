import React, { useState } from "react";
import {
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Moon,
  Sun,
  Clock,
  Bell,
  BellRing,
  Lock,
} from "lucide-react";
import {
  JournalEntry,
  calculateWritingStreak,
  computeTotalWords,
  computeLastMonthMoodStats,
} from "../types/journal";
import { ThemePreference } from "../context/ThemeContext";
import { AmbientSoundPlayer } from "./AmbientSoundPlayer";

interface StatsSummaryBarProps {
  entries: JournalEntry[];
  themeReasonLabel: string;
  preference: ThemePreference;
  setPreference: (pref: ThemePreference) => void;
  reminderTime: string;
  setReminderTime: (time: string) => void;
  notificationEnabled: boolean;
  onToggleNotification: () => void;
  onTriggerReminderTest: () => void;
  pinHash: string | null;
  onOpenPinModal: () => void;
}

export const StatsSummaryBar: React.FC<StatsSummaryBarProps> = ({
  entries,
  themeReasonLabel,
  preference,
  setPreference,
  reminderTime,
  setReminderTime,
  notificationEnabled,
  onToggleNotification,
  onTriggerReminderTest,
  pinHash,
  onOpenPinModal,
}) => {
  const [showTools, setShowTools] = useState<boolean>(false);

  const totalWords = computeTotalWords(entries);
  const lastMonthStats = computeLastMonthMoodStats(entries);
  const streak = calculateWritingStreak(entries);

  const last7Days = Array.from({ length: 7 }, (_, idx) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - idx));
    const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
      2,
      "0"
    )}-${String(d.getDate()).padStart(2, "0")}`;
    const hasEntry = entries.some((e) => e.entry_date === dateKey);
    const dayLabel = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"][d.getDay()];
    return { dateKey, dayLabel, hasEntry };
  });

  return (
    <section
      aria-label="Ringkasan statistik dan alat meja"
      className="bg-[#FAF7F0] dark:bg-[#1E1A20] border border-[#DDD5C7] dark:border-[#2E2832] rounded-xl px-5 py-4 transition-colors duration-200"
    >
      {/* Priority Row: Statistics Summary + Single Collapsible Tools Trigger */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-0 sm:divide-x divide-[#E6DEC9] dark:divide-[#2E2832] flex-1">
          <div className="sm:pr-6">
            <div className="text-[11px] font-medium text-[#7D7366] dark:text-[#9B9082]">
              Total Kata Ditulis
            </div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="font-serif-diary text-lg sm:text-xl font-semibold text-[#24201C] dark:text-[#EFE9DF] font-mono tabular-nums">
                {totalWords.toLocaleString("id-ID")} kata
              </span>
              <span className="text-xs text-[#7D7366] dark:text-[#9B9082] font-mono tabular-nums">
                · {entries.length} lembar
              </span>
            </div>
          </div>

          <div className="sm:px-6">
            <div className="text-[11px] font-medium text-[#7D7366] dark:text-[#9B9082]">
              Suasana Hati (1 Bulan Terakhir)
            </div>
            <div className="mt-0.5 flex items-baseline gap-2">
              {lastMonthStats.avgScore !== null ? (
                <>
                  <span className="font-serif-diary text-lg sm:text-xl font-semibold text-[#1D3557] dark:text-[#8FB3E8] font-mono tabular-nums">
                    {lastMonthStats.emoji} {lastMonthStats.avgScore.toFixed(2)} / 5
                  </span>
                  <span className="text-xs text-[#6F665A] dark:text-[#9B9082] truncate">
                    · {lastMonthStats.label} ({lastMonthStats.count})
                  </span>
                </>
              ) : (
                <span className="font-serif-diary text-base font-medium text-[#6F665A] dark:text-[#9B9082]">
                  Belum ada catatan 30 hari terakhir
                </span>
              )}
            </div>
          </div>

          <div className="sm:pl-6">
            <div className="text-[11px] font-medium text-[#7D7366] dark:text-[#9B9082]">
              Konsistensi Menulis
            </div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="font-serif-diary text-lg sm:text-xl font-semibold text-[#24201C] dark:text-[#EFE9DF] font-mono tabular-nums">
                {streak} hari
              </span>
              <span className="text-xs text-[#7D7366] dark:text-[#9B9082]">
                rangkaian beruntun
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-[#EAE3D5] dark:border-[#2E2832]">
          <button
            type="button"
            onClick={() => setShowTools((prev) => !prev)}
            aria-expanded={showTools}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#D8D0C0] dark:border-[#3A3340] bg-[#FCFBF7] dark:bg-[#242026] hover:bg-[#EFE9DD] dark:hover:bg-[#2D2832] text-xs font-medium text-[#24201C] dark:text-[#EFE9DF] transition-colors whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#1D3557] dark:text-[#8FB3E8]" />
            <span>Alat &amp; Preferensi</span>
            {showTools ? (
              <ChevronUp className="w-3.5 h-3.5 text-[#7D7366] dark:text-[#9B9082]" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-[#7D7366] dark:text-[#9B9082]" />
            )}
          </button>
        </div>
      </div>

      {/* Collapsible Secondary Desk Tools Drawer (kept mounted with hidden so ambient audio persists) */}
      <div
        className={
          showTools
            ? "mt-4 pt-4 border-t border-[#EAE3D5] dark:border-[#2E2832] grid grid-cols-1 md:grid-cols-2 gap-5 text-xs"
            : "hidden"
        }
      >
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-[#6F665A] dark:text-[#9B9082]">
            Suara Latar Penulisan
          </div>
          <AmbientSoundPlayer />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-[#6F665A] dark:text-[#9B9082]">
              Pencahayaan Layar
            </span>
            <span className="text-[11px] text-[#8E8477] dark:text-[#8A7F90]">
              {themeReasonLabel}
            </span>
          </div>
          <div
            role="group"
            aria-label="Pilih mode pencahayaan"
            className="inline-flex items-center p-0.5 bg-[#E4DCCB] dark:bg-[#242026] border border-[#D4CBBA] dark:border-[#3A3340] rounded-lg"
          >
            {(
              [
                { id: "auto", label: "Otomatis", Icon: Clock },
                { id: "light", label: "Siang", Icon: Sun },
                { id: "dark", label: "Senja", Icon: Moon },
              ] as Array<{
                id: ThemePreference;
                label: string;
                Icon: React.ComponentType<{ className?: string }>;
              }>
            ).map(({ id, label, Icon }) => {
              const active = preference === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPreference(id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? "bg-[#FCFBF7] dark:bg-[#352F3A] text-[#24201C] dark:text-[#EFE9DF] shadow-xs"
                      : "text-[#6F665A] dark:text-[#9B9082] hover:text-[#24201C] dark:hover:text-[#EFE9DF]"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-[#6F665A] dark:text-[#9B9082]">
            Pengingat Menulis Malam
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <label className="inline-flex items-center gap-1.5 text-xs text-[#4F473E] dark:text-[#C8BEB0]">
              <Moon className="w-3.5 h-3.5 text-[#1D3557] dark:text-[#E29B63]" />
              <input
                type="time"
                aria-label="Jam pengingat malam"
                value={reminderTime}
                onChange={(e) => setReminderTime(e.target.value)}
                className="font-mono bg-[#FCFBF7] dark:bg-[#242026] border border-[#D4CBBA] dark:border-[#3A3340] rounded px-2 py-1 text-[#24201C] dark:text-[#EFE9DF]"
              />
            </label>
            <button
              type="button"
              onClick={onToggleNotification}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#1D3557] dark:text-[#8FB3E8] hover:underline whitespace-nowrap shrink-0"
            >
              {notificationEnabled ? (
                <>
                  <BellRing className="w-3.5 h-3.5" />
                  <span>Notifikasi Aktif</span>
                </>
              ) : (
                <>
                  <Bell className="w-3.5 h-3.5" />
                  <span>Aktifkan Notifikasi</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onTriggerReminderTest}
              className="text-xs font-medium text-[#6F665A] dark:text-[#A89D8E] hover:text-[#24201C] dark:hover:text-[#EFE9DF] hover:underline whitespace-nowrap shrink-0"
            >
              Uji Pengingat
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-[#6F665A] dark:text-[#9B9082]">
            Privasi &amp; Pelacak 7 Hari Terakhir
          </div>
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-1.5">
              {last7Days.map((day) => (
                <span
                  key={day.dateKey}
                  title={day.dateKey}
                  className={`w-6 h-6 rounded flex items-center justify-center text-[10px] border font-mono ${
                    day.hasEntry
                      ? "bg-[#1D3557] dark:bg-[#3A5A8C] border-[#1D3557] dark:border-[#3A5A8C] text-[#FCFBF7]"
                      : "bg-[#FCFBF7] dark:bg-[#242026] border-[#D8D0C0] dark:border-[#352E3A] text-[#9E9484] dark:text-[#7D7267]"
                  }`}
                >
                  {day.hasEntry ? "✓" : day.dayLabel[0]}
                </span>
              ))}
            </div>

            <button
              type="button"
              onClick={onOpenPinModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#D4CBBA] dark:border-[#3A3340] bg-[#FCFBF7] dark:bg-[#242026] hover:bg-[#EFE9DD] dark:hover:bg-[#2E2834] text-xs font-medium text-[#5C4B3B] dark:text-[#D5C3AE] transition-colors whitespace-nowrap shrink-0"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{pinHash ? "Gembok Aktif" : "Pasang PIN"}</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
