import React, { useState, useEffect } from "react";
import { Lock, Unlock, KeyRound, X, ShieldCheck, Loader2 } from "lucide-react";
import { setSecuritySessionToken } from "../utils/apiClient";

interface DiaryLockScreenProps {
  initialLockedUntilMs?: number;
  initialRemainingAttempts?: number;
  onUnlocked: () => void;
}

export const DiaryLockScreen: React.FC<DiaryLockScreenProps> = ({
  initialLockedUntilMs = 0,
  initialRemainingAttempts = 5,
  onUnlocked,
}) => {
  const [pinInput, setPinInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [lockedUntilMs, setLockedUntilMs] = useState<number>(initialLockedUntilMs);
  const [remainingAttempts, setRemainingAttempts] = useState<number>(initialRemainingAttempts);
  const [countdownSec, setCountdownSec] = useState<number>(0);

  useEffect(() => {
    const updateTimer = () => {
      if (lockedUntilMs > Date.now()) {
        setCountdownSec(Math.ceil((lockedUntilMs - Date.now()) / 1000));
      } else {
        setCountdownSec(0);
      }
    };
    updateTimer();
    const timer = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(timer);
  }, [lockedUntilMs]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinInput.trim() || countdownSec > 0) return;
    setChecking(true);
    setError(null);
    try {
      const res = await fetch("/api/security/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pinInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (typeof data.locked_until_ms === "number") {
          setLockedUntilMs(data.locked_until_ms);
        }
        if (typeof data.remaining_attempts === "number") {
          setRemainingAttempts(data.remaining_attempts);
        }
        setError(data.error || "PIN tidak cocok. Silakan coba lagi.");
        return;
      }

      if (data.sessionToken) {
        setSecuritySessionToken(data.sessionToken);
      }
      setPinInput("");
      onUnlocked();
    } catch {
      setError("Gagal menghubungi server verifikasi PIN.");
    } finally {
      setChecking(false);
    }
  };

  const isThrottled = countdownSec > 0;

  return (
    <div className="min-h-screen bg-[#EDE7DC] dark:bg-[#141215] flex items-center justify-center p-4 transition-colors duration-200">
      <div className="max-w-md w-full bg-[#5C4B3B] dark:bg-[#251E1C] p-3 rounded-2xl shadow-[0_24px_60px_-15px_rgba(45,35,24,0.45)] dark:shadow-[0_24px_60px_-15px_rgba(0,0,0,0.8)]">
        <div className="bg-[#4B3C2E] dark:bg-[#1C181C] border border-[#6E5B48] dark:border-[#3A3134] rounded-xl p-8 sm:p-10 text-center space-y-6 text-[#FCFBF7]">
          <div className="w-14 h-14 mx-auto rounded-full bg-[#3A2E23] dark:bg-[#282124] border border-[#7D6853] dark:border-[#493D40] flex items-center justify-center text-[#E8D5B7]">
            <Lock className="w-6 h-6" />
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-mono tracking-widest text-[#CBBBA6]">
              BUKU HARIAN TERKUNCI
            </div>
            <h1 className="font-serif-diary text-3xl font-semibold text-[#FCFBF7]">
              HatiKita
            </h1>
            <p className="text-xs text-[#D5C8B8] leading-relaxed">
              Masukkan PIN pribadimu untuk membuka gembok. Verifikasi dilakukan aman di server.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              maxLength={8}
              disabled={isThrottled || checking}
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value.replace(/\D/g, ""));
                setError(null);
              }}
              placeholder="••••"
              aria-label="Masukkan PIN buku harian"
              className="w-full text-center tracking-[0.6em] font-mono text-xl py-3 px-4 rounded-lg bg-[#3A2E23] border border-[#7D6853] text-[#FCFBF7] placeholder:text-[#8E7B67] focus:outline-none focus:border-[#E8D5B7] disabled:opacity-50"
              required
            />

            {isThrottled ? (
              <p className="text-xs text-amber-300 font-mono tabular-nums">
                Terlalu banyak percobaan salah. Tunggu {countdownSec} detik lagi.
              </p>
            ) : error ? (
              <p className="text-xs text-rose-300 font-medium">{error}</p>
            ) : remainingAttempts < 5 ? (
              <p className="text-[11px] text-[#CBBBA6] font-mono tabular-nums">
                Sisa percobaan: {remainingAttempts}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={checking || isThrottled || pinInput.length < 4}
              className="w-full py-2.5 px-4 rounded-lg bg-[#E8D5B7] hover:bg-[#DFC7A3] text-[#2B2219] text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {checking ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Memeriksa PIN...</span>
                </>
              ) : (
                <>
                  <Unlock className="w-4 h-4" />
                  <span>Buka Buku Harian</span>
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

interface PinSettingsModalProps {
  hasPin: boolean;
  onClose: () => void;
  onPinStateChanged: (enabled: boolean) => void;
  onLockNow: () => void;
}

export const PinSettingsModal: React.FC<PinSettingsModalProps> = ({
  hasPin,
  onClose,
  onPinStateChanged,
  onLockNow,
}) => {
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPin.length < 4 || newPin.length > 8) {
      setError("PIN harus terdiri dari 4 hingga 8 digit angka.");
      return;
    }

    if (newPin !== confirmPin) {
      setError("Konfirmasi PIN tidak cocok.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/security/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPin: hasPin ? currentPin.trim() : undefined,
          newPin: newPin.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal menyimpan PIN.");
        return;
      }
      if (data.sessionToken) {
        setSecuritySessionToken(data.sessionToken);
      }
      onPinStateChanged(true);
      onClose();
    } catch {
      setError("Gagal menghubungi server keamanan.");
    } finally {
      setSaving(false);
    }
  };

  const handleRemovePin = async () => {
    setError(null);
    if (currentPin.trim().length < 4) {
      setError("Masukkan PIN saat ini untuk menonaktifkan gembok.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/security/pin", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPin: currentPin.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal menghapus PIN.");
        return;
      }
      setSecuritySessionToken(null);
      onPinStateChanged(false);
      onClose();
    } catch {
      setError("Gagal menghubungi server keamanan.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-[#24201C]/45 dark:bg-black/65 backdrop-blur-xs flex items-center justify-center p-4 z-50">
      <div className="bg-[#FCFBF7] dark:bg-[#1E1A20] border border-[#D8D0C0] dark:border-[#3A3340] rounded-xl max-w-md w-full p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-[#EAE3D5] dark:border-[#2E2832]">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#1D3557] dark:text-[#8FB3E8]" />
            <h3 className="font-serif-diary text-lg font-semibold text-[#24201C] dark:text-[#EFE9DF]">
              Gembok Buku Harian (PIN Server)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan PIN"
            className="p-1.5 rounded-lg text-[#8E8477] dark:text-[#9B9082] hover:text-[#24201C] dark:hover:text-[#EFE9DF] hover:bg-[#EFE9DD] dark:hover:bg-[#2A252E]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 rounded-lg bg-[#F5F0E6] dark:bg-[#262129] border border-[#E4DCCB] dark:border-[#362F3B] flex items-start gap-2.5 text-xs text-[#4F473E] dark:text-[#C8BEB0]">
          <ShieldCheck className="w-4 h-4 text-[#2D6A4F] dark:text-[#74C69D] shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            {hasPin
              ? "PIN tersimpan terenkripsi (PBKDF2-SHA256 + salt acak) di Neon DB dengan pembatasan percobaan gagal."
              : "Pasang PIN 4–8 digit angka. PIN disimpan sebagai hash & salt di database sehingga tidak dapat dibaca sebagai teks biasa."}
          </p>
        </div>

        {hasPin && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onLockNow();
            }}
            className="w-full py-2 px-3 rounded-lg bg-[#5C4B3B] hover:bg-[#4B3C2E] dark:bg-[#3A2F2C] dark:hover:bg-[#4A3C38] text-[#FCFBF7] text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Kunci Buku Harian Sekarang</span>
          </button>
        )}

        <form onSubmit={handleSavePin} className="space-y-3 pt-1">
          {hasPin && (
            <div>
              <label className="block text-xs font-medium text-[#3B342D] dark:text-[#DDD4C6] mb-1">
                PIN Saat Ini
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ""))}
                placeholder="Masukkan PIN lama"
                className="w-full px-3 py-2 rounded-lg border border-[#DED6C6] dark:border-[#3A3340] bg-[#FAF7F0] dark:bg-[#242026] text-sm font-mono text-[#24201C] dark:text-[#EFE9DF] placeholder:text-[#9E9484] dark:placeholder:text-[#786E7C] focus:outline-none focus:border-[#1D3557] dark:focus:border-[#8FB3E8]"
                required
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#3B342D] dark:text-[#DDD4C6] mb-1">
              {hasPin ? "PIN Baru (4–8 digit angka)" : "Buat PIN Baru (4–8 digit angka)"}
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))}
              placeholder="Contoh: 1234"
              className="w-full px-3 py-2 rounded-lg border border-[#DED6C6] dark:border-[#3A3340] bg-[#FAF7F0] dark:bg-[#242026] text-sm font-mono text-[#24201C] dark:text-[#EFE9DF] placeholder:text-[#9E9484] dark:placeholder:text-[#786E7C] focus:outline-none focus:border-[#1D3557] dark:focus:border-[#8FB3E8]"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#3B342D] dark:text-[#DDD4C6] mb-1">
              Ulangi PIN Baru
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ""))}
              placeholder="Ketik ulang PIN"
              className="w-full px-3 py-2 rounded-lg border border-[#DED6C6] dark:border-[#3A3340] bg-[#FAF7F0] dark:bg-[#242026] text-sm font-mono text-[#24201C] dark:text-[#EFE9DF] placeholder:text-[#9E9484] dark:placeholder:text-[#786E7C] focus:outline-none focus:border-[#1D3557] dark:focus:border-[#8FB3E8]"
              required
            />
          </div>

          {error && <p className="text-xs text-rose-700 dark:text-rose-300 font-medium">{error}</p>}

          <div className="flex items-center justify-between gap-2 pt-2">
            {hasPin ? (
              <button
                type="button"
                disabled={saving}
                onClick={handleRemovePin}
                className="px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-medium transition-colors disabled:opacity-50"
              >
                Nonaktifkan PIN
              </button>
            ) : (
              <span />
            )}

            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-[#1D3557] hover:bg-[#152843] dark:bg-[#2E4A73] dark:hover:bg-[#395A8C] text-[#FCFBF7] text-xs font-medium transition-colors disabled:opacity-50"
            >
              {saving ? "Menyimpan..." : hasPin ? "Ganti PIN" : "Aktifkan Gembok"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
