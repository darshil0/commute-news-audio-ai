/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * @file src/App.tsx
 * @description Main application shell component for CommuteBrief.
 *
 * Provides the top-level layout, primary navigation (sidebar on desktop, bottom navigation
 * bar on mobile), touch gesture navigation (swipe left/right between views), dark/light theme
 * toggling, and mounts the persistent audio player overlay {@link PodcastPlayer}.
 *
 * ## Navigation Views
 * | Tab Key      | Label            | Component          | Description                           |
 * |--------------|------------------|--------------------|---------------------------------------|
 * | `home`       | Commuter Feed    | `HomeDashboard`    | Briefs feed, tokenized search, filter |
 * | `intake`     | New Audio Intake | `IntakePanel`      | URL intake, text summarization, search|
 * | `playlists`  | Playlists        | `PlaylistPanel`    | Custom playlists, drag-and-drop sort  |
 * | `queue`      | Up Next Queue    | `QueuePanel`       | Active playback queue sequence        |
 * | `profile`    | Sync Account     | `ProfilePanel`     | Voice audition, auth & cloud sync     |
 */

import React, { useMemo, useRef, useCallback, useState } from "react";
import { AppProvider, useApp } from "./context/AppContext";
import { HomeDashboard } from "./components/HomeDashboard";
import { IntakePanel } from "./components/IntakePanel";
import { PlaylistPanel } from "./components/PlaylistPanel";
import { ProfilePanel } from "./components/ProfilePanel";
import { QueuePanel } from "./components/QueuePanel";
import { PodcastPlayer } from "./components/PodcastPlayer";
import {
  useKeyboardShortcuts,
  getNextTabKey,
  GLOBAL_KEYBINDINGS,
} from "./hooks/useKeyboardShortcuts";
import {
  Headphones,
  Sparkles,
  ListMusic,
  User,
  PlayCircle,
  Sun,
  Moon,
  Keyboard,
  X,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

const TABS = ["home", "intake", "playlists", "queue", "profile"] as const;
type TabKey = (typeof TABS)[number];

function CommuteAppContent() {
  const {
    activeTab,
    setActiveTab,
    preferences,
    setPreferences,
    togglePlayPause,
    playNextInQueue,
    playPrev,
  } = useApp();
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);

  const isDark = preferences.theme === "dark";

  React.useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  }, [isDark]);

  const toggleTheme = useCallback(() => {
    setPreferences({ theme: isDark ? "light" : "dark" });
  }, [isDark, setPreferences]);

  const switchTabBy = useCallback(
    (direction: 1 | -1) => {
      const nextTab = getNextTabKey(TABS, activeTab as TabKey, direction);
      if (nextTab !== activeTab) {
        setActiveTab(nextTab);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    },
    [activeTab, setActiveTab],
  );

  const handleNextTab = useCallback(() => switchTabBy(1), [switchTabBy]);
  const handlePrevTab = useCallback(() => switchTabBy(-1), [switchTabBy]);
  const handleToggleHelp = useCallback(
    () => setShowShortcutsModal((prev) => !prev),
    [],
  );
  const handleCloseHelp = useCallback(() => setShowShortcutsModal(false), []);

  useKeyboardShortcuts({
    onTogglePlayPause: togglePlayPause,
    onNextTrack: playNextInQueue,
    onPrevTrack: playPrev,
    onNextTab: handleNextTab,
    onPrevTab: handlePrevTab,
    onToggleHelp: handleToggleHelp,
    onCloseHelp: handleCloseHelp,
  });

  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const touchStartTime = useRef<number>(0);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    const firstTouch = e.touches[0];
    touchStartX.current = firstTouch.clientX;
    touchStartY.current = firstTouch.clientY;
    touchStartTime.current = Date.now();
  }, []);

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      if (touchStartX.current === null || touchStartY.current === null) return;

      const firstTouch = e.changedTouches[0];
      const diffX = firstTouch.clientX - touchStartX.current;
      const diffY = firstTouch.clientY - touchStartY.current;
      const duration = Date.now() - touchStartTime.current;

      touchStartX.current = null;
      touchStartY.current = null;

      if (
        duration >= 450 ||
        Math.abs(diffX) <= 60 ||
        Math.abs(diffX) <= Math.abs(diffY) * 1.5
      ) {
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        target?.closest("input") ||
        target?.closest("textarea") ||
        target?.closest("button") ||
        target?.closest("select") ||
        target?.closest('[role="slider"]') ||
        target?.closest(".no-swipe")
      ) {
        return;
      }

      const currentIndex = TABS.indexOf(activeTab as TabKey);
      if (currentIndex === -1) return;

      if (diffX < 0 && currentIndex < TABS.length - 1) {
        setActiveTab(TABS[currentIndex + 1]);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }

      if (diffX > 0 && currentIndex > 0) {
        setActiveTab(TABS[currentIndex - 1]);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    },
    [activeTab, setActiveTab],
  );

  const navItems = useMemo(
    () => [
      { id: "home", label: "Commuter Feed", icon: Headphones },
      { id: "intake", label: "New Audio Intake", icon: Sparkles },
      { id: "playlists", label: "Playlists", icon: ListMusic },
      { id: "queue", label: "Up Next Queue", icon: PlayCircle },
      { id: "profile", label: "Sync Account", icon: User },
    ],
    [],
  );

  return (
    <div
      className={`min-h-screen font-sans flex flex-col transition-colors duration-300 ${
        isDark ? "bg-zinc-950 text-white" : "bg-orange-50/30 text-zinc-900"
      }`}
    >
      <header
        className={`px-4 py-4 border-b flex items-center justify-between backdrop-blur-md sticky top-0 z-30 transition-colors ${
          isDark
            ? "bg-zinc-950/80 border-zinc-900"
            : "bg-white/80 border-zinc-100"
        }`}
      >
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 bg-emerald-500 rounded-xl flex items-center justify-center text-black shadow-md font-bold">
            <Headphones className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight font-sans flex items-center gap-1.5">
              <span>CommuteBrief</span>
              <span className="text-[10px] font-mono bg-emerald-500/10 text-emerald-500 px-1.5 py-0.5 rounded font-medium">
                AUDIO AI
              </span>
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            id="shortcuts-help-btn"
            onClick={handleToggleHelp}
            aria-label="Keyboard shortcuts"
            aria-haspopup="dialog"
            aria-expanded={showShortcutsModal}
            title="Keyboard shortcuts (?)"
            className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-medium transition-all cursor-pointer ${
              isDark
                ? "border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white"
                : "border-zinc-200 bg-white text-zinc-600 hover:text-zinc-900"
            }`}
          >
            <Keyboard className="w-4 h-4" />
            <kbd
              className={`px-1.5 py-0.5 text-[10px] font-mono rounded border ${
                isDark
                  ? "bg-zinc-950 border-zinc-700 text-zinc-300"
                  : "bg-zinc-100 border-zinc-200 text-zinc-700"
              }`}
            >
              ?
            </kbd>
          </button>

          <button
            type="button"
            id="theme-toggle-btn"
            onClick={toggleTheme}
            aria-pressed={isDark}
            aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
            className={`p-2 rounded-xl border transition-all cursor-pointer ${
              isDark
                ? "border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white"
                : "border-zinc-200 bg-white text-zinc-600 hover:text-zinc-900"
            }`}
            title={isDark ? "Switch to light theme" : "Switch to dark theme"}
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto flex flex-col md:flex-row relative">
        <aside
          className={`hidden md:flex flex-col gap-1.5 w-60 p-4 border-r transition-colors ${
            isDark
              ? "border-zinc-900 bg-zinc-950/30"
              : "border-zinc-200/80 bg-orange-50/10"
          }`}
          aria-label="Primary navigation"
        >
          {navItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              id={`aside-nav-${id}`}
              onClick={() => setActiveTab(id)}
              aria-current={activeTab === id ? "page" : undefined}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                activeTab === id
                  ? "bg-emerald-500 text-black shadow-lg"
                  : "text-zinc-600 hover:text-zinc-900 hover:bg-zinc-200/60 dark:text-zinc-400 dark:hover:text-zinc-200 dark:hover:bg-zinc-900/40"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{label}</span>
            </button>
          ))}
        </aside>

        <section
          className="flex-1 min-w-0"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.15, ease: "easeOut" }}
              className="h-full flex flex-col"
            >
              {activeTab === "home" && <HomeDashboard />}
              {activeTab === "intake" && <IntakePanel />}
              {activeTab === "playlists" && <PlaylistPanel />}
              {activeTab === "queue" && <QueuePanel />}
              {activeTab === "profile" && <ProfilePanel />}
            </motion.div>
          </AnimatePresence>
        </section>
      </main>

      <PodcastPlayer />

      <nav
        className={`md:hidden fixed bottom-0 left-0 right-0 z-40 border-t flex items-center justify-around py-2.5 px-2 backdrop-blur-md transition-colors ${
          isDark
            ? "bg-zinc-950/95 border-zinc-900 text-white"
            : "bg-white/95 border-zinc-200 text-zinc-900 shadow-lg"
        }`}
        aria-label="Mobile navigation"
      >
        {navItems.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            id={`mobile-nav-${id}`}
            onClick={() => setActiveTab(id)}
            aria-current={activeTab === id ? "page" : undefined}
            aria-label={label}
            className={`flex flex-col items-center gap-1 cursor-pointer ${
              activeTab === id
                ? "text-emerald-600 dark:text-emerald-400 font-bold"
                : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
          >
            <Icon className="w-5 h-5" />
            <span className="text-[10px]">{label.split(" ")[0]}</span>
          </button>
        ))}
      </nav>
      <AnimatePresence>
        {showShortcutsModal && (
          <motion.div
            id="shortcuts-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="shortcuts-dialog-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={handleCloseHelp}
            className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.15 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-2xl overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                    <Keyboard className="w-4 h-4" />
                  </div>
                  <h2
                    id="shortcuts-dialog-title"
                    className="text-base font-bold tracking-tight"
                  >
                    Keyboard Shortcuts
                  </h2>
                </div>
                <button
                  type="button"
                  id="shortcuts-close-btn"
                  autoFocus
                  onClick={handleCloseHelp}
                  aria-label="Close keyboard shortcuts"
                  className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 flex flex-col gap-3">
                {GLOBAL_KEYBINDINGS.map((binding) => (
                  <div
                    key={binding.label}
                    className="flex items-center justify-between gap-4 py-1.5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        {binding.label}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {binding.description}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      {binding.keys.map((keyLabel) => (
                        <kbd
                          key={keyLabel}
                          className="min-w-[28px] text-center px-2 py-1 text-xs font-mono font-semibold rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800 text-emerald-700 dark:text-emerald-400 shadow-xs"
                        >
                          {keyLabel}
                        </kbd>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="px-5 py-3 bg-zinc-50 dark:bg-zinc-950/60 border-t border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                Shortcuts pause automatically when typing in form fields or
                focused on interactive buttons.
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <CommuteAppContent />
    </AppProvider>
  );
}
