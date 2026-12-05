import React, { createContext, useContext, useEffect, useState } from "react";

export type ThemePreference = "auto" | "light" | "dark";
export type ThemeActiveReason = "night" | "system" | "manual-dark" | "manual-light" | "day";

interface ThemeContextValue {
  preference: ThemePreference;
  setPreference: (pref: ThemePreference) => void;
  isDark: boolean;
  reason: ThemeActiveReason;
  isNightTime: boolean;
  systemPrefersDark: boolean;
}

const THEME_STORAGE_KEY = "hatikita_theme_preference_v1";

function checkIsNightHour(now: Date = new Date()): boolean {
  const hour = now.getHours();
  return hour >= 19 || hour < 6;
}

function getSystemDarkPreference(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

const ThemeContext = createContext<ThemeContextValue>({
  preference: "auto",
  setPreference: () => {},
  isDark: false,
  reason: "day",
  isNightTime: false,
  systemPrefersDark: false,
});

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [preference, setPreferenceState] = useState<ThemePreference>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === "auto" || saved === "light" || saved === "dark") {
        return saved;
      }
    } catch {
      // Ignore storage access errors
    }
    return "auto";
  });

  const [isNightTime, setIsNightTime] = useState<boolean>(() => checkIsNightHour());
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    getSystemDarkPreference()
  );

  // Listen to OS system color-scheme changes
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = (e: MediaQueryListEvent) => {
      setSystemPrefersDark(e.matches);
    };
    setSystemPrefersDark(mediaQuery.matches);
    mediaQuery.addEventListener("change", handleChange);
    return () => mediaQuery.removeEventListener("change", handleChange);
  }, []);

  // Periodically check local clock (auto-switches at >= 19:00 and >= 06:00)
  useEffect(() => {
    const syncClock = () => {
      setIsNightTime(checkIsNightHour());
    };
    syncClock();

    const interval = window.setInterval(syncClock, 30000);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        syncClock();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  const setPreference = (pref: ThemePreference) => {
    setPreferenceState(pref);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, pref);
    } catch {
      // Ignore storage access errors
    }
  };

  let isDark = false;
  let reason: ThemeActiveReason = "day";

  if (preference === "dark") {
    isDark = true;
    reason = "manual-dark";
  } else if (preference === "light") {
    isDark = false;
    reason = "manual-light";
  } else {
    if (isNightTime) {
      isDark = true;
      reason = "night";
    } else if (systemPrefersDark) {
      isDark = true;
      reason = "system";
    } else {
      isDark = false;
      reason = "day";
    }
  }

  // Sync Tailwind .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", isDark);
    root.style.colorScheme = isDark ? "dark" : "light";
  }, [isDark]);

  return (
    <ThemeContext.Provider
      value={{
        preference,
        setPreference,
        isDark,
        reason,
        isNightTime,
        systemPrefersDark,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export function useThemeMode(): ThemeContextValue {
  return useContext(ThemeContext);
}
