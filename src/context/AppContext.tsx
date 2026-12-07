/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from "react";
import {
  Article,
  Playlist,
  PlaybackProgress,
  UserPreferences,
  PlaybackState,
  UserProfile,
  TombstoneRecord,
  SyncData,
} from "../types";
import { localDB } from "../lib/db";
import { ApiService, ApiHttpError, buildAudioDataUrl } from "../lib/api";

interface AppContextProps {
  articles: Article[];
  playlists: Playlist[];
  progress: PlaybackProgress[];
  preferences: UserPreferences;
  playbackState: PlaybackState;
  userProfile: UserProfile | null;
  isOnline: boolean;
  isLoading: boolean;
  activeTab: string;
  setActiveTab: (tab: string) => void;

  registerUser: (u: string, p: string) => Promise<void>;
  loginUser: (u: string, p: string) => Promise<void>;
  logoutUser: () => Promise<void>;
  changeUserPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  logoutAllSessions: () => Promise<void>;
  deleteAccount: (password: string) => Promise<void>;
  handleUnauthorized: () => void;

  addArticleText: (title: string, text: string) => Promise<void>;
  importArticleUrl: (url: string, allowGrounded?: boolean) => Promise<void>;
  addGroundedArticle: (
    title: string,
    category: string,
    summary: string,
    sourceUrl?: string,
    sources?: readonly { readonly title: string; readonly url: string }[],
  ) => Promise<Article>;
  deleteArticle: (id: string) => Promise<void>;
  downloadArticleAudio: (id: string) => Promise<void>;
  toggleSaveArticle: (id: string) => Promise<void>;

  createPlaylist: (name: string, description?: string) => Promise<void>;
  deletePlaylist: (id: string) => Promise<void>;
  updatePlaylistDetails: (
    playlistId: string,
    name: string,
    description?: string,
  ) => Promise<void>;
  addArticleToPlaylist: (
    playlistId: string,
    articleId: string,
  ) => Promise<void>;
  removeArticleFromPlaylist: (
    playlistId: string,
    articleId: string,
  ) => Promise<void>;
  reorderPlaylist: (
    playlistId: string,
    startIndex: number,
    endIndex: number,
  ) => Promise<void>;

  playArticle: (id: string) => Promise<void>;
  playPlaylist: (articleIds: readonly string[]) => Promise<void>;
  togglePlayPause: () => void;
  playNextInQueue: () => void;
  playPrev: () => void;
  setPlaybackSpeed: (speed: number) => void;
  setVolume: (volume: number) => void;
  setSleepTimer: (minutes: number | null) => void;
  updatePlaybackPosition: (seconds: number) => void;
  addToQueue: (id: string) => void;
  removeFromQueue: (id: string) => void;
  clearQueue: () => void;
  reorderQueue: (startIndex: number, endIndex: number) => void;
  clearPlaybackError: () => void;

  setPreferences: (prefs: Partial<UserPreferences>) => void;
  syncWithServer: () => Promise<boolean>;
  analyticsEvent: (category: string, action: string, label?: string) => void;
  triggerHaptic: (pattern: number | number[]) => void;
}

const AppContext = createContext<AppContextProps | undefined>(undefined);

const audioElementsCache: Record<string, HTMLAudioElement> = {};

function clearAllCachedAudioElements(): void {
  for (const id of Object.keys(audioElementsCache)) {
    audioElementsCache[id].pause();
    audioElementsCache[id].src = "";
    delete audioElementsCache[id];
  }
}

function sanitizeSafeHttpUrl(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? parsed.href
      : undefined;
  } catch {
    return undefined;
  }
}

function pruneTombstones(
  map: Map<string, string>,
): TombstoneRecord[] {
  const cutoffMs = Date.now() - 90 * 24 * 60 * 60 * 1000;
  const entries = Array.from(map.entries())
    .filter(([, deletedAt]) => {
      const ts = new Date(deletedAt).getTime();
      return Number.isFinite(ts) && ts >= cutoffMs;
    })
    .sort((a, b) => new Date(b[1]).getTime() - new Date(a[1]).getTime())
    .slice(0, 1000);
  map.clear();
  for (const [id, deletedAt] of entries) {
    map.set(id, deletedAt);
  }
  return entries.map(([id, deletedAt]) => ({ id, deletedAt }));
}

const DEFAULT_PREFERENCES: UserPreferences = {
  summaryLength: "medium",
  summaryTone: "engaging",
  voiceName: "Zephyr",
  playbackSpeed: 1.0,
  theme: "dark",
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [articles, setArticles] = useState<Article[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [progress, setProgress] = useState<PlaybackProgress[]>([]);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("home");
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [preferences, setLocalPreferences] =
    useState<UserPreferences>(DEFAULT_PREFERENCES);

  const [playbackState, setPlaybackState] = useState<PlaybackState>({
    currentArticleId: null,
    isPlaying: false,
    queue: [],
    speed: 1.0,
    volume: 1.0,
    sleepTimerDuration: null,
    sleepTimerEndTimestamp: null,
    playbackError: null,
  });

  const currentAudioRef = useRef<HTMLAudioElement | null>(null);
  const isSpeechSynthesisActiveRef = useRef(false);
  const currentSpeechUtteranceRef = useRef<SpeechSynthesisUtterance | null>(
    null,
  );
  const activeSpeechArticleRef = useRef<Article | null>(null);
  const speechDurationRef = useRef(120);
  const speechElapsedRef = useRef(0);
  const playArticleRef = useRef<(id: string) => Promise<void>>(async () => {});
  const playNextInQueueRef = useRef<() => void>(() => {});
  const sleepTimerIdRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioProgressIntervalRef = useRef<ReturnType<
    typeof setInterval
  > | null>(null);
  const errorTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const playbackStateRef = useRef(playbackState);
  const articlesRef = useRef(articles);
  const playlistsRef = useRef(playlists);
  const progressRef = useRef(progress);
  const preferencesRef = useRef(preferences);
  const userProfileRef = useRef(userProfile);
  const isOnlineRef = useRef(isOnline);
  const syncInFlightRef = useRef(false);
  const pendingSyncRef = useRef(false);
  const syncRevRef = useRef<number>(0);
  const deletedArticlesRef = useRef<Map<string, string>>(new Map());
  const deletedPlaylistsRef = useRef<Map<string, string>>(new Map());
  const localPrefsDirtyRef = useRef(false);
  const isInitialMount = useRef(true);
  const completedTriggeredRef = useRef<Record<string, boolean>>({});

  useEffect(() => {
    playbackStateRef.current = playbackState;
  }, [playbackState]);

  useEffect(() => {
    articlesRef.current = articles;
  }, [articles]);

  useEffect(() => {
    playlistsRef.current = playlists;
  }, [playlists]);

  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);

  useEffect(() => {
    preferencesRef.current = preferences;
  }, [preferences]);

  useEffect(() => {
    userProfileRef.current = userProfile;
  }, [userProfile]);

  useEffect(() => {
    isOnlineRef.current = isOnline;
  }, [isOnline]);

  const triggerHaptic = useCallback((pattern: number | number[]) => {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      try {
        navigator.vibrate(pattern);
      } catch {
        // ignore
      }
    }
  }, []);

  const analyticsEvent = useCallback(
    (category: string, action: string, label?: string) => {
      console.log(
        `[Analytics] ${category} -> ${action}${label ? ` (${label})` : ""}`,
      );
    },
    [],
  );

  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    triggerHaptic(15);
  }, [activeTab, triggerHaptic]);

  const clearPlaybackErrorLater = useCallback((message: string) => {
    if (errorTimeoutRef.current) clearTimeout(errorTimeoutRef.current);
    errorTimeoutRef.current = setTimeout(() => {
      setPlaybackState((prev) =>
        prev.playbackError === message
          ? { ...prev, playbackError: null }
          : prev,
      );
    }, 6000);
  }, []);

  const persistTombstones = useCallback(async () => {
    const deletedArticles = pruneTombstones(deletedArticlesRef.current);
    const deletedPlaylists = pruneTombstones(deletedPlaylistsRef.current);
    await localDB.saveTombstones({ deletedArticles, deletedPlaylists });
    return { deletedArticles, deletedPlaylists };
  }, []);

  const syncWithServer = useCallback(async (): Promise<boolean> => {
    const profile = userProfileRef.current;
    if (!profile || !isOnlineRef.current) return false;

    if (syncInFlightRef.current) {
      pendingSyncRef.current = true;
      return true;
    }

    syncInFlightRef.current = true;
    let synced = false;
    try {
      const getTimestamp = (item: {
        updatedAt?: string;
        createdAt: string;
      }) => new Date(item.updatedAt || item.createdAt).getTime() || 0;

      const remote = await ApiService.getBackupData(profile.token);
      if (remote.status === "unauthorized") {
        if (userProfileRef.current) {
          userProfileRef.current = null;
          setUserProfile(null);
          localPrefsDirtyRef.current = false;
          analyticsEvent("Auth", "SessionExpired");
        }
        return false;
      }
      if (remote.status === "unavailable") {
        return false;
      }

      let mergedArticles = [...articlesRef.current];
      let mergedPlaylists = [...playlistsRef.current];
      let mergedProgress = [...progressRef.current];
      let mergedPreferences = { ...preferencesRef.current };

      const mergeRemoteSnapshot = async (remoteData: SyncData) => {
        if (Array.isArray(remoteData.deletedArticles)) {
          for (const tomb of remoteData.deletedArticles) {
            const existingDel = deletedArticlesRef.current.get(tomb.id);
            if (
              !existingDel ||
              new Date(tomb.deletedAt).getTime() >
                new Date(existingDel).getTime()
            ) {
              deletedArticlesRef.current.set(tomb.id, tomb.deletedAt);
            }
          }
        }
        if (Array.isArray(remoteData.deletedPlaylists)) {
          for (const tomb of remoteData.deletedPlaylists) {
            const existingDel = deletedPlaylistsRef.current.get(tomb.id);
            if (
              !existingDel ||
              new Date(tomb.deletedAt).getTime() >
                new Date(existingDel).getTime()
            ) {
              deletedPlaylistsRef.current.set(tomb.id, tomb.deletedAt);
            }
          }
        }

        const isDeletedAfter = (
          id: string,
          itemTs: number,
          tombMap: Map<string, string>,
        ) => {
          const delIso = tombMap.get(id);
          if (!delIso) return false;
          const delTs = new Date(delIso).getTime() || 0;
          return delTs >= itemTs;
        };

        const survivingLocalArticles: Article[] = [];
        for (const localArt of mergedArticles) {
          if (
            isDeletedAfter(
              localArt.id,
              getTimestamp(localArt),
              deletedArticlesRef.current,
            )
          ) {
            await localDB.deleteArticle(localArt.id);
            await localDB.deleteProgress(localArt.id);
            if (audioElementsCache[localArt.id]) {
              audioElementsCache[localArt.id].pause();
              audioElementsCache[localArt.id].src = "";
              delete audioElementsCache[localArt.id];
            }
          } else {
            survivingLocalArticles.push(localArt);
          }
        }
        mergedArticles = survivingLocalArticles;

        for (const remoteArt of remoteData.articles) {
          if (
            isDeletedAfter(
              remoteArt.id,
              getTimestamp(remoteArt),
              deletedArticlesRef.current,
            )
          ) {
            continue;
          }
          const index = mergedArticles.findIndex((a) => a.id === remoteArt.id);
          if (index === -1) {
            const hasLocalAudio = Boolean(await localDB.getAudio(remoteArt.id));
            const sanitizedArt = {
              ...remoteArt,
              isDownloaded: hasLocalAudio,
            };
            mergedArticles.push(sanitizedArt);
            await localDB.saveArticle(sanitizedArt);
          } else if (
            getTimestamp(remoteArt) > getTimestamp(mergedArticles[index])
          ) {
            mergedArticles[index] = {
              ...remoteArt,
              isDownloaded: mergedArticles[index].isDownloaded,
            };
            await localDB.saveArticle(mergedArticles[index]);
          }
        }

        const survivingLocalPlaylists: Playlist[] = [];
        for (const localPl of mergedPlaylists) {
          if (
            isDeletedAfter(
              localPl.id,
              getTimestamp(localPl),
              deletedPlaylistsRef.current,
            )
          ) {
            await localDB.deletePlaylist(localPl.id);
          } else {
            survivingLocalPlaylists.push({
              ...localPl,
              articleIds: localPl.articleIds.filter(
                (aid) => !deletedArticlesRef.current.has(aid),
              ),
            });
          }
        }
        mergedPlaylists = survivingLocalPlaylists;

        for (const remotePl of remoteData.playlists) {
          if (
            isDeletedAfter(
              remotePl.id,
              getTimestamp(remotePl),
              deletedPlaylistsRef.current,
            )
          ) {
            continue;
          }
          const cleanPl: Playlist = {
            ...remotePl,
            articleIds: remotePl.articleIds.filter(
              (aid) => !deletedArticlesRef.current.has(aid),
            ),
          };
          const index = mergedPlaylists.findIndex((p) => p.id === cleanPl.id);
          if (index === -1) {
            mergedPlaylists.push(cleanPl);
            await localDB.savePlaylist(cleanPl);
          } else if (
            getTimestamp(cleanPl) > getTimestamp(mergedPlaylists[index])
          ) {
            mergedPlaylists[index] = cleanPl;
            await localDB.savePlaylist(cleanPl);
          }
        }

        mergedProgress = mergedProgress.filter(
          (p) => !deletedArticlesRef.current.has(p.articleId),
        );
        if (Array.isArray(remoteData.progress)) {
          for (const remoteProg of remoteData.progress) {
            if (deletedArticlesRef.current.has(remoteProg.articleId)) continue;
            const index = mergedProgress.findIndex(
              (p) => p.articleId === remoteProg.articleId,
            );
            if (index === -1) {
              mergedProgress.push(remoteProg);
              await localDB.saveProgress(remoteProg);
            } else if (
              new Date(remoteProg.lastPlayed).getTime() >
              new Date(mergedProgress[index].lastPlayed).getTime()
            ) {
              mergedProgress[index] = remoteProg;
              await localDB.saveProgress(remoteProg);
            }
          }
        }

        if (remoteData.preferences && !localPrefsDirtyRef.current) {
          mergedPreferences = {
            ...mergedPreferences,
            ...remoteData.preferences,
          };
          preferencesRef.current = mergedPreferences;
          setLocalPreferences(mergedPreferences);
          await localDB.savePreferences(mergedPreferences);
        }

        articlesRef.current = mergedArticles;
        playlistsRef.current = mergedPlaylists;
        progressRef.current = mergedProgress;
        setArticles(mergedArticles);
        setPlaylists(mergedPlaylists);
        setProgress(mergedProgress);

        const activeId = playbackStateRef.current.currentArticleId;
        const activeDeleted = Boolean(
          activeId && !mergedArticles.some((a) => a.id === activeId),
        );
        if (activeDeleted) {
          if (currentAudioRef.current) {
            currentAudioRef.current.pause();
            currentAudioRef.current = null;
          }
          if (currentSpeechUtteranceRef.current) {
            currentSpeechUtteranceRef.current.onend = null;
            currentSpeechUtteranceRef.current.onerror = null;
            currentSpeechUtteranceRef.current = null;
          }
          activeSpeechArticleRef.current = null;
          if (typeof window !== "undefined" && "speechSynthesis" in window) {
            window.speechSynthesis.cancel();
          }
          isSpeechSynthesisActiveRef.current = false;
          if (audioProgressIntervalRef.current) {
            clearInterval(audioProgressIntervalRef.current);
            audioProgressIntervalRef.current = null;
          }
        }
        const survivingIds = new Set(mergedArticles.map((a) => a.id));
        const nextQueue = playbackStateRef.current.queue.filter(
          (id) => !deletedArticlesRef.current.has(id) && survivingIds.has(id),
        );
        if (
          activeDeleted ||
          nextQueue.length !== playbackStateRef.current.queue.length
        ) {
          const nextPlaybackState: PlaybackState = {
            ...playbackStateRef.current,
            queue: nextQueue,
            currentArticleId: activeDeleted
              ? null
              : playbackStateRef.current.currentArticleId,
            isPlaying: activeDeleted ? false : playbackStateRef.current.isPlaying,
          };
          playbackStateRef.current = nextPlaybackState;
          setPlaybackState(nextPlaybackState);
          void localDB.saveQueue(nextQueue);
        }
      };

      if (remote.status === "ok") {
        await mergeRemoteSnapshot(remote.data);
      }

      const buildSyncPayload = async (): Promise<SyncData> => {
        const { deletedArticles, deletedPlaylists } = await persistTombstones();
        return {
          articles: mergedArticles,
          playlists: mergedPlaylists,
          progress: mergedProgress,
          preferences: mergedPreferences,
          queue: playbackStateRef.current.queue.filter(
            (id) => !deletedArticlesRef.current.has(id),
          ),
          deletedArticles,
          deletedPlaylists,
        };
      };

      const persistedSyncRev = await localDB.getSyncRev();
      syncRevRef.current = persistedSyncRev;
      let baseRev = remote.status === "ok" ? remote.rev : 0;
      const initialPayload = await buildSyncPayload();
      let saved;
      try {
        saved = await ApiService.backupData(
          profile.token,
          baseRev,
          initialPayload,
        );
      } catch (err) {
        if (err instanceof ApiHttpError && err.status === 409) {
          const conflictBody = err.body;
          if (conflictBody?.snapshot) {
            await mergeRemoteSnapshot(conflictBody.snapshot);
          }
          if (
            typeof conflictBody?.serverRev === "number" &&
            Number.isInteger(conflictBody.serverRev)
          ) {
            baseRev = conflictBody.serverRev;
            const retryPayload = await buildSyncPayload();
            saved = await ApiService.backupData(
              profile.token,
              baseRev,
              retryPayload,
            );
          } else {
            throw err;
          }
        } else {
          throw err;
        }
      }

      syncRevRef.current = saved.rev;
      await localDB.saveSyncRev(saved.rev);
      localPrefsDirtyRef.current = false;
      synced = true;
    } catch (err) {
      if (err instanceof ApiHttpError && err.status === 401) {
        if (userProfileRef.current) {
          userProfileRef.current = null;
          setUserProfile(null);
          localPrefsDirtyRef.current = false;
          analyticsEvent("Auth", "SessionExpired");
        }
      }
      console.warn("Sync failed:", err);
      synced = false;
    } finally {
      syncInFlightRef.current = false;
      if (pendingSyncRef.current) {
        pendingSyncRef.current = false;
        void syncWithServer();
      }
    }
    return synced;
  }, [analyticsEvent, persistTombstones]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      analyticsEvent("System", "Network", "Online");
      void syncWithServer();
    };
    const handleOffline = () => {
      setIsOnline(false);
      analyticsEvent("System", "Network", "Offline");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [analyticsEvent, syncWithServer]);

  useEffect(() => {
    const initializeData = async () => {
      try {
        setIsLoading(true);

        // Clean up any legacy token persistence from older sessions
        if (typeof localStorage !== "undefined") {
          localStorage.removeItem("user_profile");
        }

        const savedPrefs = await localDB.getPreferences();
        if (savedPrefs) {
          setLocalPreferences(savedPrefs);
          setPlaybackState((prev) => ({
            ...prev,
            speed: savedPrefs.playbackSpeed,
          }));
        }

        const [
          dbArticles,
          dbPlaylists,
          dbProgress,
          dbQueue,
          dbTombstones,
          dbSyncRev,
        ] = await Promise.all([
          localDB.getArticles(),
          localDB.getPlaylists(),
          localDB.getProgress(),
          localDB.getQueue(),
          localDB.getTombstones(),
          localDB.getSyncRev(),
        ]);
        syncRevRef.current = dbSyncRev;

        deletedArticlesRef.current = new Map(
          dbTombstones.deletedArticles.map((t) => [t.id, t.deletedAt]),
        );
        deletedPlaylistsRef.current = new Map(
          dbTombstones.deletedPlaylists.map((t) => [t.id, t.deletedAt]),
        );

        if (dbArticles.length === 0) {
          const seedArticles: Article[] = [
            {
              id: "seed-1",
              title: "The AI Revolution in Daily Commutes",
              author: "Elena Vance",
              summary:
                "Artificial intelligence is reshaping morning commutes through smart navigation, adaptive speed limits, and traffic prediction engines.",
              category: "Technology",
              tags: ["AI", "Commuting", "Smart Cities"],
              voiceName: "Zephyr",
              isDownloaded: false,
              isSaved: true,
              createdAt: new Date(Date.now() - 3600000).toISOString(),
              playCount: 0,
            },
            {
              id: "seed-2",
              title: "Five Mindful Habits for a Calmer Morning",
              author: "Dr. Julian Thorne",
              summary:
                "Mornings set the tone for your day. A calm routine can help reduce stress and keep your commute focused.",
              category: "Health & Wellness",
              tags: ["Mindfulness", "Lifestyle", "Habits"],
              voiceName: "Kore",
              isDownloaded: false,
              isSaved: false,
              createdAt: new Date(Date.now() - 7200000).toISOString(),
              playCount: 0,
            },
            {
              id: "seed-3",
              title: "Solar Transportation Gains Momentum in Urban Transit",
              author: "Marcus Lin",
              summary:
                "Cities are experimenting with solar-powered transit infrastructure to cut emissions and reduce operating costs.",
              category: "Science & Environment",
              tags: ["Solar", "Green Transit", "Sustainability"],
              voiceName: "Charon",
              isDownloaded: false,
              isSaved: true,
              createdAt: new Date(Date.now() - 14400000).toISOString(),
              playCount: 0,
            },
          ];

          await Promise.all(
            seedArticles.map((art) => localDB.saveArticle(art)),
          );
          setArticles(seedArticles);

          const seedPlaylists: Playlist[] = [
            {
              id: "play-1",
              name: "My Morning Commute",
              description:
                "A balanced mix of technology, sustainability, and wellness.",
              articleIds: ["seed-1", "seed-3", "seed-2"],
              tags: ["Daily", "Commute"],
              createdAt: new Date().toISOString(),
            },
          ];

          await Promise.all(
            seedPlaylists.map((pl) => localDB.savePlaylist(pl)),
          );
          setPlaylists(seedPlaylists);
        } else {
          setArticles(dbArticles);
          setPlaylists(dbPlaylists);
        }

        setPlaybackState((prev) => ({ ...prev, queue: dbQueue }));
        setProgress(dbProgress);
      } catch (err) {
        console.error("Failed to restore local data", err);
      } finally {
        setIsLoading(false);
      }
    };

    void initializeData();
  }, []);

  useEffect(() => {
    if (!isLoading) {
      void localDB.saveQueue(playbackState.queue);
    }
  }, [playbackState.queue, isLoading]);

  useEffect(() => {
    return () => {
      if (sleepTimerIdRef.current) clearInterval(sleepTimerIdRef.current);
      if (audioProgressIntervalRef.current)
        clearInterval(audioProgressIntervalRef.current);
      if (errorTimeoutRef.current) clearTimeout(errorTimeoutRef.current);
      currentAudioRef.current?.pause();
      if (currentSpeechUtteranceRef.current) {
        currentSpeechUtteranceRef.current.onend = null;
        currentSpeechUtteranceRef.current.onerror = null;
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      clearAllCachedAudioElements();
    };
  }, []);

  const scheduleSync = useCallback(() => {
    if (isOnlineRef.current) void syncWithServer();
  }, [syncWithServer]);

  const prepareAccountStore = useCallback(async (username: string) => {
    const previousOwner = await localDB.getAccountOwner();
    if (previousOwner && previousOwner !== username) {
      clearAllCachedAudioElements();
      deletedArticlesRef.current.clear();
      deletedPlaylistsRef.current.clear();
      localPrefsDirtyRef.current = false;
      syncRevRef.current = 0;
      articlesRef.current = [];
      playlistsRef.current = [];
      progressRef.current = [];
      setArticles([]);
      setPlaylists([]);
      setProgress([]);
      setPlaybackState((prev) => ({
        ...prev,
        queue: [],
        currentArticleId: null,
        isPlaying: false,
      }));
      await localDB.clearLibraryData();
    }
    await localDB.setAccountOwner(username);
  }, []);

  const registerUser = useCallback(
    async (u: string, p: string) => {
      const profile = await ApiService.register(u, p);
      await prepareAccountStore(profile.username);
      userProfileRef.current = profile;
      setUserProfile(profile);
      analyticsEvent("Auth", "Register", u);
      scheduleSync();
    },
    [analyticsEvent, prepareAccountStore, scheduleSync],
  );

  const loginUser = useCallback(
    async (u: string, p: string) => {
      const profile = await ApiService.login(u, p);
      await prepareAccountStore(profile.username);
      userProfileRef.current = profile;
      setUserProfile(profile);
      analyticsEvent("Auth", "Login", u);
      scheduleSync();
    },
    [analyticsEvent, prepareAccountStore, scheduleSync],
  );

  const logoutUser = useCallback(async () => {
    currentAudioRef.current?.pause();
    currentAudioRef.current = null;
    if (currentSpeechUtteranceRef.current) {
      currentSpeechUtteranceRef.current.onend = null;
      currentSpeechUtteranceRef.current.onerror = null;
      currentSpeechUtteranceRef.current = null;
    }
    activeSpeechArticleRef.current = null;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    isSpeechSynthesisActiveRef.current = false;
    if (audioProgressIntervalRef.current) {
      clearInterval(audioProgressIntervalRef.current);
      audioProgressIntervalRef.current = null;
    }
    if (sleepTimerIdRef.current) {
      clearInterval(sleepTimerIdRef.current);
      sleepTimerIdRef.current = null;
    }
    clearAllCachedAudioElements();
    localPrefsDirtyRef.current = false;
    userProfileRef.current = null;
    setPlaybackState((prev) => ({
      ...prev,
      isPlaying: false,
      currentArticleId: null,
      sleepTimerDuration: null,
      sleepTimerEndTimestamp: null,
    }));
    setUserProfile(null);
    analyticsEvent("Auth", "Logout");
  }, [analyticsEvent]);

  const handleUnauthorized = useCallback(() => {
    if (userProfileRef.current) {
      userProfileRef.current = null;
      setUserProfile(null);
      localPrefsDirtyRef.current = false;
      analyticsEvent("Auth", "SessionExpired");
    }
  }, [analyticsEvent]);

  const changeUserPassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      const profile = userProfileRef.current;
      if (!profile) {
        throw new Error("Please sign in to change your password.");
      }
      try {
        const res = await ApiService.changePassword(
          profile.token,
          currentPassword,
          newPassword,
        );
        const updatedProfile: UserProfile = {
          username: res.username,
          token: res.token,
        };
        userProfileRef.current = updatedProfile;
        setUserProfile(updatedProfile);
        analyticsEvent("Auth", "ChangePassword");
      } catch (err) {
        if (err instanceof ApiHttpError && err.status === 401) {
          if (err.code === "INVALID_TOKEN" || err.code === "TOKEN_REVOKED") {
            handleUnauthorized();
          }
        }
        throw err;
      }
    },
    [analyticsEvent, handleUnauthorized],
  );

  const logoutAllSessions = useCallback(async () => {
    const profile = userProfileRef.current;
    if (!profile) return;
    try {
      await ApiService.logoutAll(profile.token);
    } catch (err) {
      if (!(err instanceof ApiHttpError && err.status === 401)) {
        throw err;
      }
    }
    await logoutUser();
    analyticsEvent("Auth", "LogoutAll");
  }, [analyticsEvent, logoutUser]);

  const deleteAccount = useCallback(
    async (password: string) => {
      const profile = userProfileRef.current;
      if (!profile) {
        throw new Error("Please sign in to delete your account.");
      }
      await ApiService.deleteAccount(profile.token, password);
      await logoutUser();
      deletedArticlesRef.current.clear();
      deletedPlaylistsRef.current.clear();
      syncRevRef.current = 0;
      articlesRef.current = [];
      playlistsRef.current = [];
      progressRef.current = [];
      setArticles([]);
      setPlaylists([]);
      setProgress([]);
      setPlaybackState((prev) => ({
        ...prev,
        queue: [],
        currentArticleId: null,
        isPlaying: false,
      }));
      await localDB.clearAll();
      analyticsEvent("Auth", "DeleteAccount");
    },
    [analyticsEvent, logoutUser],
  );

  const addArticleText = useCallback(
    async (title: string, text: string) => {
      setIsLoading(true);
      try {
        const summaryResult = await ApiService.summarizeText(
          text,
          title,
          preferencesRef.current,
          userProfileRef.current?.token,
        );
        const nowIso = new Date().toISOString();
        const newArticle: Article = {
          id: `art-${crypto.randomUUID()}`,
          title: summaryResult.title || title || "Direct paste summary",
          originalText: text,
          summary: summaryResult.summary,
          category: "Personal Feed",
          tags: ["Pasted"],
          voiceName: preferencesRef.current.voiceName,
          isDownloaded: false,
          isSaved: true,
          createdAt: nowIso,
          updatedAt: nowIso,
          playCount: 0,
        };

        await localDB.saveArticle(newArticle);
        articlesRef.current = [newArticle, ...articlesRef.current];
        setArticles(articlesRef.current);
        analyticsEvent("Article", "AddText", newArticle.title);
        scheduleSync();
      } catch (err) {
        if (err instanceof ApiHttpError && err.status === 401) {
          handleUnauthorized();
        }
        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    [analyticsEvent, handleUnauthorized, scheduleSync],
  );

  const importArticleUrl = useCallback(
    async (url: string, allowGrounded = false) => {
      setIsLoading(true);
      try {
        const extractResult = await ApiService.extractUrl(
          url,
          preferencesRef.current,
          userProfileRef.current?.token,
          allowGrounded,
        );
        const nowIso = new Date().toISOString();
        const isGrounded = extractResult.source === "grounded";
        const newArticle: Article = {
          id: `art-${crypto.randomUUID()}`,
          title: extractResult.title || "Extracted Article",
          author: extractResult.author,
          summary: extractResult.summary,
          url,
          source: extractResult.source ?? "fetched",
          sources: extractResult.sources,
          category: "Imported Feed",
          tags: isGrounded ? ["URL Import", "Search Grounding"] : ["URL Import"],
          voiceName: preferencesRef.current.voiceName,
          isDownloaded: false,
          isSaved: true,
          createdAt: nowIso,
          updatedAt: nowIso,
          playCount: 0,
        };

        await localDB.saveArticle(newArticle);
        articlesRef.current = [newArticle, ...articlesRef.current];
        setArticles(articlesRef.current);
        analyticsEvent("Article", "ImportURL", newArticle.title);
        scheduleSync();
      } catch (err) {
        if (err instanceof ApiHttpError && err.status === 401) {
          handleUnauthorized();
        }
        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    [analyticsEvent, handleUnauthorized, scheduleSync],
  );

  const addGroundedArticle = useCallback(
    async (
      title: string,
      category: string,
      summary: string,
      sourceUrl?: string,
      sources?: readonly { readonly title: string; readonly url: string }[],
    ): Promise<Article> => {
      setIsLoading(true);
      try {
        const nowIso = new Date().toISOString();
        const safeSources = (sources ?? [])
          .map((src) => {
            const safeSrcUrl = sanitizeSafeHttpUrl(src.url);
            return safeSrcUrl
              ? { title: src.title || safeSrcUrl, url: safeSrcUrl }
              : null;
          })
          .filter(
            (src): src is { title: string; url: string } => src !== null,
          );
        const safePrimaryUrl =
          sanitizeSafeHttpUrl(sourceUrl) ?? safeSources[0]?.url;

        const newArticle: Article = {
          id: `art-${crypto.randomUUID()}`,
          title: title || "Grounded News Brief",
          summary,
          category: category || "News Search",
          tags: ["Search Grounding", "Live News"],
          url: safePrimaryUrl,
          source: "grounded",
          sources: safeSources.length > 0 ? safeSources : undefined,
          voiceName: preferencesRef.current.voiceName,
          isDownloaded: false,
          isSaved: true,
          createdAt: nowIso,
          updatedAt: nowIso,
          playCount: 0,
        };

        await localDB.saveArticle(newArticle);
        articlesRef.current = [newArticle, ...articlesRef.current];
        setArticles(articlesRef.current);
        analyticsEvent("Article", "AddGrounded", newArticle.title);
        scheduleSync();
        return newArticle;
      } finally {
        setIsLoading(false);
      }
    },
    [analyticsEvent, scheduleSync],
  );

  const deleteArticle = useCallback(
    async (id: string) => {
      if (audioElementsCache[id]) {
        audioElementsCache[id].pause();
        audioElementsCache[id].src = "";
        delete audioElementsCache[id];
      }
      if (playbackStateRef.current.currentArticleId === id) {
        if (currentAudioRef.current) {
          currentAudioRef.current.pause();
          currentAudioRef.current = null;
        }
        if (currentSpeechUtteranceRef.current) {
          currentSpeechUtteranceRef.current.onend = null;
          currentSpeechUtteranceRef.current.onerror = null;
          currentSpeechUtteranceRef.current = null;
        }
        activeSpeechArticleRef.current = null;
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          window.speechSynthesis.cancel();
        }
        isSpeechSynthesisActiveRef.current = false;
        if (audioProgressIntervalRef.current) {
          clearInterval(audioProgressIntervalRef.current);
          audioProgressIntervalRef.current = null;
        }
      }
      deletedArticlesRef.current.set(id, new Date().toISOString());
      await persistTombstones();
      await localDB.deleteArticle(id);
      await localDB.deleteProgress(id);

      const nextArticles = articlesRef.current.filter((a) => a.id !== id);
      articlesRef.current = nextArticles;
      setArticles(nextArticles);

      const nextProgress = progressRef.current.filter(
        (p) => p.articleId !== id,
      );
      progressRef.current = nextProgress;
      setProgress(nextProgress);

      const nextPlaylists = playlistsRef.current.map((pl) => {
        if (pl.articleIds.includes(id)) {
          const updated = {
            ...pl,
            articleIds: pl.articleIds.filter((aid) => aid !== id),
            updatedAt: new Date().toISOString(),
          };
          void localDB.savePlaylist(updated);
          return updated;
        }
        return pl;
      });
      playlistsRef.current = nextPlaylists;
      setPlaylists(nextPlaylists);

      setPlaybackState((prev) => ({
        ...prev,
        queue: prev.queue.filter((qid) => qid !== id),
        currentArticleId:
          prev.currentArticleId === id ? null : prev.currentArticleId,
        isPlaying: prev.currentArticleId === id ? false : prev.isPlaying,
      }));
      analyticsEvent("Article", "Delete", id);
      scheduleSync();
    },
    [analyticsEvent, persistTombstones, scheduleSync],
  );

  const toggleSaveArticle = useCallback(
    async (id: string) => {
      const updatedArticle = articlesRef.current.find((a) => a.id === id);
      if (!updatedArticle) return;
      const next: Article = {
        ...updatedArticle,
        isSaved: !updatedArticle.isSaved,
        updatedAt: new Date().toISOString(),
      };
      await localDB.saveArticle(next);
      const nextArticles = articlesRef.current.map((a) =>
        a.id === id ? next : a,
      );
      articlesRef.current = nextArticles;
      setArticles(nextArticles);
      analyticsEvent("Article", "ToggleSave", id);
      scheduleSync();
    },
    [analyticsEvent, scheduleSync],
  );

  const downloadArticleAudio = useCallback(
    async (id: string) => {
      const article = articlesRef.current.find((a) => a.id === id);
      if (!article) return;

      const cached = await localDB.getAudio(id);
      if (cached) {
        if (!article.isDownloaded) {
          const updated: Article = {
            ...article,
            isDownloaded: true,
            updatedAt: new Date().toISOString(),
          };
          await localDB.saveArticle(updated);
          const nextArticles = articlesRef.current.map((art) =>
            art.id === id ? updated : art,
          );
          articlesRef.current = nextArticles;
          setArticles(nextArticles);
          scheduleSync();
        }
        return;
      }

      try {
        analyticsEvent("Audio", "DownloadStart", article.title);
        const { audioBase64 } = await ApiService.generateTTS(
          article.summary,
          article.voiceName,
          1.0,
          userProfileRef.current?.token,
        );
        await localDB.saveAudio(id, audioBase64);
        if (audioElementsCache[id]) {
          audioElementsCache[id].pause();
          audioElementsCache[id].src = "";
          delete audioElementsCache[id];
        }

        const updated: Article = {
          ...article,
          isDownloaded: true,
          updatedAt: new Date().toISOString(),
        };
        await localDB.saveArticle(updated);
        const nextArticles = articlesRef.current.map((art) =>
          art.id === id ? updated : art,
        );
        articlesRef.current = nextArticles;
        setArticles(nextArticles);

        analyticsEvent("Audio", "DownloadSuccess", article.title);
        scheduleSync();
      } catch (err) {
        console.error("Audio download failed", err);
        if (err instanceof ApiHttpError && err.status === 401) {
          handleUnauthorized();
        }
        const message =
          err instanceof ApiHttpError && err.status === 401
            ? "Sign in on the Profile tab to download AI voice audio."
            : "Could not download audio. Check internet connection.";
        setPlaybackState((prev) => ({ ...prev, playbackError: message }));
        clearPlaybackErrorLater(message);
        throw new Error(message);
      }
    },
    [
      analyticsEvent,
      clearPlaybackErrorLater,
      handleUnauthorized,
      scheduleSync,
    ],
  );

  const createPlaylist = useCallback(
    async (name: string, description?: string) => {
      const nowIso = new Date().toISOString();
      const newPlaylist: Playlist = {
        id: `play-${crypto.randomUUID()}`,
        name,
        description,
        articleIds: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await localDB.savePlaylist(newPlaylist);
      playlistsRef.current = [...playlistsRef.current, newPlaylist];
      setPlaylists(playlistsRef.current);
      analyticsEvent("Playlist", "Create", name);
      scheduleSync();
    },
    [analyticsEvent, scheduleSync],
  );

  const deletePlaylist = useCallback(
    async (id: string) => {
      deletedPlaylistsRef.current.set(id, new Date().toISOString());
      await persistTombstones();
      await localDB.deletePlaylist(id);
      const nextPlaylists = playlistsRef.current.filter((p) => p.id !== id);
      playlistsRef.current = nextPlaylists;
      setPlaylists(nextPlaylists);
      analyticsEvent("Playlist", "Delete", id);
      scheduleSync();
    },
    [analyticsEvent, persistTombstones, scheduleSync],
  );

  const updatePlaylistDetails = useCallback(
    async (playlistId: string, name: string, description?: string) => {
      const playlist = playlistsRef.current.find((p) => p.id === playlistId);
      if (!playlist) return;
      const updatedPl: Playlist = {
        ...playlist,
        name,
        description,
        updatedAt: new Date().toISOString(),
      };
      await localDB.savePlaylist(updatedPl);
      const nextPlaylists = playlistsRef.current.map((p) =>
        p.id === playlistId ? updatedPl : p,
      );
      playlistsRef.current = nextPlaylists;
      setPlaylists(nextPlaylists);
      analyticsEvent("Playlist", "UpdateDetails", playlistId);
      scheduleSync();
    },
    [analyticsEvent, scheduleSync],
  );

  const addArticleToPlaylist = useCallback(
    async (playlistId: string, articleId: string) => {
      const playlist = playlistsRef.current.find((pl) => pl.id === playlistId);
      if (!playlist || playlist.articleIds.includes(articleId)) return;
      const updatedPl: Playlist = {
        ...playlist,
        articleIds: [...playlist.articleIds, articleId],
        updatedAt: new Date().toISOString(),
      };
      await localDB.savePlaylist(updatedPl);
      const nextPlaylists = playlistsRef.current.map((pl) =>
        pl.id === playlistId ? updatedPl : pl,
      );
      playlistsRef.current = nextPlaylists;
      setPlaylists(nextPlaylists);
      analyticsEvent("Playlist", "AddArticle", articleId);
      scheduleSync();
    },
    [analyticsEvent, scheduleSync],
  );

  const removeArticleFromPlaylist = useCallback(
    async (playlistId: string, articleId: string) => {
      const playlist = playlistsRef.current.find((pl) => pl.id === playlistId);
      if (!playlist) return;
      const updatedPl: Playlist = {
        ...playlist,
        articleIds: playlist.articleIds.filter((id) => id !== articleId),
        updatedAt: new Date().toISOString(),
      };
      await localDB.savePlaylist(updatedPl);
      const nextPlaylists = playlistsRef.current.map((pl) =>
        pl.id === playlistId ? updatedPl : pl,
      );
      playlistsRef.current = nextPlaylists;
      setPlaylists(nextPlaylists);
      analyticsEvent("Playlist", "RemoveArticle", articleId);
      scheduleSync();
    },
    [analyticsEvent, scheduleSync],
  );

  const reorderPlaylist = useCallback(
    async (playlistId: string, startIndex: number, endIndex: number) => {
      const playlist = playlistsRef.current.find((p) => p.id === playlistId);
      if (!playlist) return;
      const newIds = [...playlist.articleIds];
      const [removed] = newIds.splice(startIndex, 1);
      if (removed === undefined) return;
      newIds.splice(endIndex, 0, removed);
      const updatedPl: Playlist = {
        ...playlist,
        articleIds: newIds,
        updatedAt: new Date().toISOString(),
      };
      await localDB.savePlaylist(updatedPl);
      const nextPlaylists = playlistsRef.current.map((p) =>
        p.id === playlistId ? updatedPl : p,
      );
      playlistsRef.current = nextPlaylists;
      setPlaylists(nextPlaylists);
      analyticsEvent("Playlist", "Reorder", playlistId);
      scheduleSync();
    },
    [analyticsEvent, scheduleSync],
  );

  const startTrackingProgress = useCallback(
    (id: string) => {
      if (audioProgressIntervalRef.current)
        clearInterval(audioProgressIntervalRef.current);

      audioProgressIntervalRef.current = setInterval(() => {
        const audio = currentAudioRef.current;
        if (!audio || audio.paused) return;

        const pos = audio.currentTime || 0;
        const dur =
          Number.isFinite(audio.duration) && audio.duration > 0
            ? audio.duration
            : 60;
        const completed = pos >= dur - 2;

        if (completed && !completedTriggeredRef.current[id]) {
          completedTriggeredRef.current[id] = true;
          triggerHaptic([40, 80, 40]);
        }

        const newProg: PlaybackProgress = {
          articleId: id,
          position: pos,
          duration: dur,
          completed,
          lastPlayed: new Date().toISOString(),
        };

        setProgress((prev) => {
          const filtered = prev.filter((p) => p.articleId !== id);
          const nextProgress = [...filtered, newProg];
          progressRef.current = nextProgress;
          return nextProgress;
        });

        void localDB.saveProgress(newProg);
      }, 1000);
    },
    [triggerHaptic],
  );

  const startSpeechUtterance = useCallback(
    (article: Article, startSeconds: number, rate: number) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        return false;
      }

      if (currentSpeechUtteranceRef.current) {
        currentSpeechUtteranceRef.current.onend = null;
        currentSpeechUtteranceRef.current.onerror = null;
      }
      window.speechSynthesis.cancel();

      const words = article.summary.trim().split(/\s+/).filter(Boolean);
      const estimatedDuration = Math.max(
        15,
        Math.round((Math.max(1, words.length) / 150) * 60),
      );
      const clampedStart = Math.max(
        0,
        Math.min(startSeconds, estimatedDuration - 1),
      );
      const startWordIndex = Math.min(
        Math.max(0, words.length - 1),
        Math.floor((clampedStart / estimatedDuration) * words.length),
      );
      const spokenText =
        words.slice(startWordIndex).join(" ") || article.summary;

      const utterance = new SpeechSynthesisUtterance(spokenText);
      utterance.rate = rate || 1.0;
      utterance.volume = playbackStateRef.current.volume;

      activeSpeechArticleRef.current = article;
      speechDurationRef.current = estimatedDuration;
      speechElapsedRef.current = clampedStart;

      if (audioProgressIntervalRef.current) {
        clearInterval(audioProgressIntervalRef.current);
      }

      audioProgressIntervalRef.current = setInterval(() => {
        if (
          window.speechSynthesis.speaking &&
          !window.speechSynthesis.paused
        ) {
          speechElapsedRef.current = Math.min(
            estimatedDuration,
            speechElapsedRef.current + 1,
          );
          const pos = speechElapsedRef.current;
          const dur = estimatedDuration;
          const completed = pos >= dur - 2;

          if (completed && !completedTriggeredRef.current[article.id]) {
            completedTriggeredRef.current[article.id] = true;
            triggerHaptic([40, 80, 40]);
          }

          const newProg: PlaybackProgress = {
            articleId: article.id,
            position: pos,
            duration: dur,
            completed,
            lastPlayed: new Date().toISOString(),
          };

          setProgress((prev) => {
            const filtered = prev.filter((p) => p.articleId !== article.id);
            const nextProgress = [...filtered, newProg];
            progressRef.current = nextProgress;
            return nextProgress;
          });
          void localDB.saveProgress(newProg);
        }
      }, 1000);

      utterance.onend = () => {
        if (audioProgressIntervalRef.current) {
          clearInterval(audioProgressIntervalRef.current);
          audioProgressIntervalRef.current = null;
        }
        isSpeechSynthesisActiveRef.current = false;
        activeSpeechArticleRef.current = null;
        currentSpeechUtteranceRef.current = null;
        playNextInQueueRef.current();
      };

      utterance.onerror = () => {
        if (audioProgressIntervalRef.current) {
          clearInterval(audioProgressIntervalRef.current);
          audioProgressIntervalRef.current = null;
        }
        isSpeechSynthesisActiveRef.current = false;
        activeSpeechArticleRef.current = null;
        currentSpeechUtteranceRef.current = null;
        setPlaybackState((prev) => ({ ...prev, isPlaying: false }));
      };

      isSpeechSynthesisActiveRef.current = true;
      currentSpeechUtteranceRef.current = utterance;
      window.speechSynthesis.speak(utterance);
      return true;
    },
    [triggerHaptic],
  );

  const playWithSpeechSynthesis = useCallback(
    (article: Article) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        setPlaybackState((prev) => ({
          ...prev,
          isPlaying: false,
          playbackError: "Audio playback unavailable.",
        }));
        clearPlaybackErrorLater("Audio playback unavailable.");
        return;
      }

      try {
        const words = article.summary.trim().split(/\s+/).filter(Boolean);
        const estimatedDuration = Math.max(
          15,
          Math.round((Math.max(1, words.length) / 150) * 60),
        );
        const existingProg = progressRef.current.find(
          (p) => p.articleId === article.id,
        );
        const startPos =
          existingProg && !existingProg.completed && existingProg.position > 0
            ? Math.min(existingProg.position, estimatedDuration - 1)
            : 0;

        startSpeechUtterance(
          article,
          startPos,
          playbackStateRef.current.speed || 1.0,
        );

        setPlaybackState((prev) => ({
          ...prev,
          currentArticleId: article.id,
          isPlaying: true,
          playbackError: null,
        }));
        triggerHaptic(30);
      } catch {
        setPlaybackState((prev) => ({
          ...prev,
          isPlaying: false,
          playbackError: "Audio speech synthesis failed.",
        }));
        clearPlaybackErrorLater("Audio speech synthesis failed.");
      }
    },
    [clearPlaybackErrorLater, startSpeechUtterance, triggerHaptic],
  );

  const togglePlayPause = useCallback(() => {
    if (
      isSpeechSynthesisActiveRef.current &&
      typeof window !== "undefined" &&
      "speechSynthesis" in window
    ) {
      triggerHaptic(20);
      if (playbackStateRef.current.isPlaying) {
        window.speechSynthesis.pause();
        setPlaybackState((prev) => ({ ...prev, isPlaying: false }));
        analyticsEvent("Player", "Pause");
      } else {
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
          setPlaybackState((prev) => ({ ...prev, isPlaying: true }));
        } else {
          const currentId = playbackStateRef.current.currentArticleId;
          if (currentId) {
            const article = articlesRef.current.find((a) => a.id === currentId);
            if (article) playWithSpeechSynthesis(article);
          }
        }
        analyticsEvent("Player", "Resume");
      }
      return;
    }

    const audio = currentAudioRef.current;
    if (!audio) {
      if (articlesRef.current.length > 0) {
        const article = articlesRef.current[0];
        if (article) {
          void playArticleRef.current(article.id);
        }
      }
      return;
    }

    triggerHaptic(20);
    if (playbackStateRef.current.isPlaying) {
      audio.pause();
      setPlaybackState((prev) => ({ ...prev, isPlaying: false }));
      analyticsEvent("Player", "Pause");
    } else {
      audio.playbackRate = playbackStateRef.current.speed;
      audio.volume = playbackStateRef.current.volume;
      void audio
        .play()
        .then(() => {
          setPlaybackState((prev) => ({ ...prev, isPlaying: true }));
          const currentId = playbackStateRef.current.currentArticleId;
          if (currentId) startTrackingProgress(currentId);
        })
        .catch(() => {
          const currentId = playbackStateRef.current.currentArticleId;
          if (currentId) {
            const article = articlesRef.current.find((a) => a.id === currentId);
            if (article) playWithSpeechSynthesis(article);
          }
        });
      analyticsEvent("Player", "Resume");
    }
  }, [
    analyticsEvent,
    playWithSpeechSynthesis,
    startTrackingProgress,
    triggerHaptic,
  ]);

  const playArticle = useCallback(
    async (id: string) => {
      const article = articlesRef.current.find((a) => a.id === id);
      if (!article) return;

      if (playbackStateRef.current.currentArticleId === id) {
        togglePlayPause();
        return;
      }

      if (audioProgressIntervalRef.current) {
        clearInterval(audioProgressIntervalRef.current);
        audioProgressIntervalRef.current = null;
      }

      if (currentAudioRef.current) {
        currentAudioRef.current.pause();
        currentAudioRef.current = null;
      }

      if (currentSpeechUtteranceRef.current) {
        currentSpeechUtteranceRef.current.onend = null;
        currentSpeechUtteranceRef.current.onerror = null;
        currentSpeechUtteranceRef.current = null;
      }
      activeSpeechArticleRef.current = null;
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      isSpeechSynthesisActiveRef.current = false;

      try {
        completedTriggeredRef.current[id] = false;
        triggerHaptic(30);
        setPlaybackState((prev) => ({
          ...prev,
          currentArticleId: id,
          isPlaying: true,
          playbackError: null,
        }));
        analyticsEvent("Player", "PlayTrack", article.title);

        let audioObj = audioElementsCache[id];
        if (!audioObj) {
          const cachedBase64 = await localDB.getAudio(id);
          let audioSrc: string | null = null;

          if (cachedBase64) {
            audioSrc = buildAudioDataUrl(cachedBase64);
          } else {
            if (!isOnlineRef.current) {
              playWithSpeechSynthesis(article);
              return;
            }
            try {
              const { audioBase64, mimeType } = await ApiService.generateTTS(
                article.summary,
                article.voiceName,
                1.0,
                userProfileRef.current?.token,
              );
              audioSrc = buildAudioDataUrl(audioBase64, mimeType);
            } catch (err) {
              if (err instanceof ApiHttpError && err.status === 401) {
                handleUnauthorized();
              }
              playWithSpeechSynthesis(article);
              return;
            }
          }

          audioObj = new Audio(audioSrc);
          audioElementsCache[id] = audioObj;
        }

        audioObj.onended = () => playNextInQueueRef.current();
        audioObj.onerror = () => {
          delete audioElementsCache[id];
        };
        currentAudioRef.current = audioObj;
        audioObj.playbackRate = playbackStateRef.current.speed;
        audioObj.volume = playbackStateRef.current.volume;

        const prog = progressRef.current.find((p) => p.articleId === id);
        if (prog && !prog.completed && prog.position > 0) {
          audioObj.currentTime = prog.position;
        } else {
          audioObj.currentTime = 0;
        }

        await audioObj.play();

        const latestArticle =
          articlesRef.current.find((a) => a.id === id) || article;
        const incremented: Article = {
          ...latestArticle,
          playCount: latestArticle.playCount + 1,
          updatedAt: new Date().toISOString(),
        };
        const nextArticles = articlesRef.current.map((a) =>
          a.id === id ? incremented : a,
        );
        articlesRef.current = nextArticles;
        setArticles(nextArticles);
        await localDB.saveArticle(incremented);

        startTrackingProgress(id);
      } catch {
        delete audioElementsCache[id];
        playWithSpeechSynthesis(article);
      }
    },
    [
      analyticsEvent,
      handleUnauthorized,
      playWithSpeechSynthesis,
      startTrackingProgress,
      togglePlayPause,
      triggerHaptic,
    ],
  );

  playArticleRef.current = playArticle;

  const playPlaylist = useCallback(
    async (articleIds: readonly string[]) => {
      const validIds = articleIds.filter((id) =>
        articlesRef.current.some((a) => a.id === id),
      );
      if (validIds.length === 0) return;

      currentAudioRef.current?.pause();
      currentAudioRef.current = null;
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      isSpeechSynthesisActiveRef.current = false;

      const nextState: PlaybackState = {
        ...playbackStateRef.current,
        queue: validIds,
        currentArticleId: null,
        isPlaying: false,
      };
      playbackStateRef.current = nextState;
      setPlaybackState(nextState);
      void localDB.saveQueue(validIds);
      analyticsEvent("Playlist", "PlayAll", `${validIds.length} tracks`);
      await playArticle(validIds[0]);
    },
    [analyticsEvent, playArticle],
  );

  const playNextInQueue = useCallback(() => {
    const { queue, currentArticleId } = playbackStateRef.current;
    if (queue.length === 0) return;

    let nextId: string | null = null;
    if (!currentArticleId) nextId = queue[0];
    else {
      const idx = queue.indexOf(currentArticleId);
      if (idx !== -1 && idx < queue.length - 1) nextId = queue[idx + 1];
    }

    if (nextId) {
      triggerHaptic(25);
      void playArticle(nextId);
      return;
    }

    currentAudioRef.current?.pause();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    isSpeechSynthesisActiveRef.current = false;
    setPlaybackState((prev) => ({
      ...prev,
      isPlaying: false,
      currentArticleId: null,
    }));
    analyticsEvent("Player", "QueueCompleted");
  }, [analyticsEvent, playArticle, triggerHaptic]);

  playNextInQueueRef.current = playNextInQueue;

  const playPrev = useCallback(() => {
    const { queue, currentArticleId } = playbackStateRef.current;
    if (queue.length === 0 || !currentArticleId) return;

    const idx = queue.indexOf(currentArticleId);
    if (idx > 0) {
      triggerHaptic(25);
      void playArticle(queue[idx - 1]);
    } else {
      if (currentAudioRef.current) {
        currentAudioRef.current.currentTime = 0;
      } else if (isSpeechSynthesisActiveRef.current) {
        const article = articlesRef.current.find(
          (a) => a.id === currentArticleId,
        );
        if (article) playWithSpeechSynthesis(article);
      }
    }
  }, [playArticle, playWithSpeechSynthesis, triggerHaptic]);

  const setPlaybackSpeed = useCallback(
    (speed: number) => {
      triggerHaptic(15);
      setPlaybackState((prev) => ({ ...prev, speed }));
      setLocalPreferences((prev) => {
        const updated = { ...prev, playbackSpeed: speed };
        preferencesRef.current = updated;
        localPrefsDirtyRef.current = true;
        void localDB.savePreferences(updated);
        return updated;
      });
      if (currentAudioRef.current) {
        currentAudioRef.current.playbackRate = speed;
      } else if (
        isSpeechSynthesisActiveRef.current &&
        playbackStateRef.current.isPlaying &&
        activeSpeechArticleRef.current
      ) {
        startSpeechUtterance(
          activeSpeechArticleRef.current,
          speechElapsedRef.current,
          speed,
        );
      }
      analyticsEvent("Player", "SetSpeed", `${speed}x`);
    },
    [analyticsEvent, startSpeechUtterance, triggerHaptic],
  );

  const setVolume = useCallback(
    (vol: number) => {
      const clamped = Math.max(0, Math.min(1, vol));
      playbackStateRef.current = {
        ...playbackStateRef.current,
        volume: clamped,
      };
      setPlaybackState((prev) => ({ ...prev, volume: clamped }));
      if (currentAudioRef.current) currentAudioRef.current.volume = clamped;
      if (currentSpeechUtteranceRef.current) {
        currentSpeechUtteranceRef.current.volume = clamped;
      }
      analyticsEvent("Player", "SetVolume", `${Math.round(clamped * 100)}%`);
    },
    [analyticsEvent],
  );

  const setSleepTimer = useCallback(
    (minutes: number | null) => {
      if (sleepTimerIdRef.current) {
        clearInterval(sleepTimerIdRef.current);
        sleepTimerIdRef.current = null;
      }

      if (minutes === null) {
        setPlaybackState((prev) => ({
          ...prev,
          sleepTimerDuration: null,
          sleepTimerEndTimestamp: null,
        }));
        analyticsEvent("Player", "SleepTimerCancelled");
        return;
      }

      const endMs = Date.now() + minutes * 60 * 1000;
      setPlaybackState((prev) => ({
        ...prev,
        sleepTimerDuration: minutes,
        sleepTimerEndTimestamp: endMs,
      }));

      analyticsEvent("Player", "SleepTimerStarted", `${minutes}m`);

      sleepTimerIdRef.current = setInterval(() => {
        const remainingMs = endMs - Date.now();
        if (remainingMs <= 0) {
          currentAudioRef.current?.pause();
          if (typeof window !== "undefined" && "speechSynthesis" in window) {
            window.speechSynthesis.cancel();
          }
          isSpeechSynthesisActiveRef.current = false;
          if (audioProgressIntervalRef.current) {
            clearInterval(audioProgressIntervalRef.current);
            audioProgressIntervalRef.current = null;
          }
          setPlaybackState((prev) => ({
            ...prev,
            isPlaying: false,
            sleepTimerDuration: null,
            sleepTimerEndTimestamp: null,
          }));
          if (sleepTimerIdRef.current) clearInterval(sleepTimerIdRef.current);
          sleepTimerIdRef.current = null;
          analyticsEvent("Player", "SleepTimerTriggered");
          return;
        }

        setPlaybackState((prev) => ({
          ...prev,
          sleepTimerDuration: Math.ceil(remainingMs / 60000),
        }));
      }, 10000);
    },
    [analyticsEvent],
  );

  const updatePlaybackPosition = useCallback(
    (seconds: number) => {
      const currentId = playbackStateRef.current.currentArticleId;
      if (currentAudioRef.current) {
        currentAudioRef.current.currentTime = seconds;
        triggerHaptic(15);
      } else if (isSpeechSynthesisActiveRef.current) {
        speechElapsedRef.current = seconds;
        if (
          playbackStateRef.current.isPlaying &&
          activeSpeechArticleRef.current
        ) {
          startSpeechUtterance(
            activeSpeechArticleRef.current,
            seconds,
            playbackStateRef.current.speed || 1.0,
          );
        }
        triggerHaptic(15);
      }

      if (!currentId) return;

      setProgress((prev) => {
        const existing = prev.find((p) => p.articleId === currentId);
        const newProg: PlaybackProgress = {
          articleId: currentId,
          position: seconds,
          duration: existing?.duration || speechDurationRef.current || 60,
          completed: existing ? seconds >= existing.duration - 2 : false,
          lastPlayed: new Date().toISOString(),
        };
        const filtered = prev.filter((p) => p.articleId !== currentId);
        const nextProgress = [...filtered, newProg];
        progressRef.current = nextProgress;
        void localDB.saveProgress(newProg);
        return nextProgress;
      });
    },
    [startSpeechUtterance, triggerHaptic],
  );

  const addToQueue = useCallback(
    (id: string) => {
      setPlaybackState((prev) => {
        if (prev.queue.includes(id)) return prev;
        const queue = [...prev.queue, id];
        void localDB.saveQueue(queue);
        return { ...prev, queue };
      });
      analyticsEvent("Queue", "Add", id);
    },
    [analyticsEvent],
  );

  const removeFromQueue = useCallback(
    (id: string) => {
      setPlaybackState((prev) => {
        const queue = prev.queue.filter((qid) => qid !== id);
        const isCurrentActive = prev.currentArticleId === id;
        if (isCurrentActive) {
          currentAudioRef.current?.pause();
          currentAudioRef.current = null;
          if (currentSpeechUtteranceRef.current) {
            currentSpeechUtteranceRef.current.onend = null;
            currentSpeechUtteranceRef.current.onerror = null;
            currentSpeechUtteranceRef.current = null;
          }
          activeSpeechArticleRef.current = null;
          if (typeof window !== "undefined" && "speechSynthesis" in window) {
            window.speechSynthesis.cancel();
          }
          isSpeechSynthesisActiveRef.current = false;
          if (audioProgressIntervalRef.current) {
            clearInterval(audioProgressIntervalRef.current);
            audioProgressIntervalRef.current = null;
          }
        }
        void localDB.saveQueue(queue);
        return {
          ...prev,
          queue,
          currentArticleId: isCurrentActive ? null : prev.currentArticleId,
          isPlaying: isCurrentActive ? false : prev.isPlaying,
        };
      });
      analyticsEvent("Queue", "Remove", id);
    },
    [analyticsEvent],
  );

  const clearQueue = useCallback(() => {
    currentAudioRef.current?.pause();
    currentAudioRef.current = null;
    if (currentSpeechUtteranceRef.current) {
      currentSpeechUtteranceRef.current.onend = null;
      currentSpeechUtteranceRef.current.onerror = null;
      currentSpeechUtteranceRef.current = null;
    }
    activeSpeechArticleRef.current = null;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    isSpeechSynthesisActiveRef.current = false;
    if (audioProgressIntervalRef.current) {
      clearInterval(audioProgressIntervalRef.current);
      audioProgressIntervalRef.current = null;
    }
    setPlaybackState((prev) => ({
      ...prev,
      queue: [],
      currentArticleId: null,
      isPlaying: false,
    }));
    void localDB.saveQueue([]);
    analyticsEvent("Queue", "Clear");
  }, [analyticsEvent]);

  const reorderQueue = useCallback(
    (startIndex: number, endIndex: number) => {
      setPlaybackState((prev) => {
        const queue = [...prev.queue];
        const [removed] = queue.splice(startIndex, 1);
        if (removed === undefined) return prev;
        queue.splice(endIndex, 0, removed);
        void localDB.saveQueue(queue);
        return { ...prev, queue };
      });
      analyticsEvent("Queue", "Reorder");
    },
    [analyticsEvent],
  );

  const clearPlaybackError = useCallback(() => {
    setPlaybackState((prev) => ({ ...prev, playbackError: null }));
  }, []);

  const setPreferences = useCallback(
    (newPrefs: Partial<UserPreferences>) => {
      const updated = { ...preferencesRef.current, ...newPrefs };
      preferencesRef.current = updated;
      localPrefsDirtyRef.current = true;
      setLocalPreferences(updated);
      void localDB.savePreferences(updated);
      analyticsEvent("Preferences", "Update", JSON.stringify(newPrefs));
      scheduleSync();
    },
    [analyticsEvent, scheduleSync],
  );

  const value = useMemo<AppContextProps>(
    () => ({
      articles,
      playlists,
      progress,
      preferences,
      playbackState,
      userProfile,
      isOnline,
      isLoading,
      activeTab,
      setActiveTab,
      registerUser,
      loginUser,
      logoutUser,
      changeUserPassword,
      logoutAllSessions,
      deleteAccount,
      handleUnauthorized,
      addArticleText,
      importArticleUrl,
      addGroundedArticle,
      deleteArticle,
      downloadArticleAudio,
      toggleSaveArticle,
      createPlaylist,
      deletePlaylist,
      updatePlaylistDetails,
      addArticleToPlaylist,
      removeArticleFromPlaylist,
      reorderPlaylist,
      playArticle,
      playPlaylist,
      togglePlayPause,
      playNextInQueue,
      playPrev,
      setPlaybackSpeed,
      setVolume,
      setSleepTimer,
      updatePlaybackPosition,
      addToQueue,
      removeFromQueue,
      clearQueue,
      reorderQueue,
      clearPlaybackError,
      setPreferences,
      syncWithServer,
      analyticsEvent,
      triggerHaptic,
    }),
    [
      articles,
      playlists,
      progress,
      preferences,
      playbackState,
      userProfile,
      isOnline,
      isLoading,
      activeTab,
      registerUser,
      loginUser,
      logoutUser,
      changeUserPassword,
      logoutAllSessions,
      deleteAccount,
      handleUnauthorized,
      addArticleText,
      importArticleUrl,
      addGroundedArticle,
      deleteArticle,
      downloadArticleAudio,
      toggleSaveArticle,
      createPlaylist,
      deletePlaylist,
      updatePlaylistDetails,
      addArticleToPlaylist,
      removeArticleFromPlaylist,
      reorderPlaylist,
      playArticle,
      playPlaylist,
      togglePlayPause,
      playNextInQueue,
      playPrev,
      setPlaybackSpeed,
      setVolume,
      setSleepTimer,
      updatePlaybackPosition,
      addToQueue,
      removeFromQueue,
      clearQueue,
      reorderQueue,
      clearPlaybackError,
      setPreferences,
      syncWithServer,
      analyticsEvent,
      triggerHaptic,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useApp must be used within an AppProvider");
  }
  return context;
};
