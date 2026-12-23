"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  ShieldAlert,
  Subtitles,
  Volume2,
  VolumeX,
} from "lucide-react";
import adminStyles from "../../../../app/admin/Admin.module.css";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { learningApi } from "../../../../lib/services/learningApi";
import {
  findActiveSubtitleText,
  parseSubtitleCues,
} from "../../../../lib/subtitles";
import {
  parseVideoPlayerMessage,
  SAFE_VIDEO_IFRAME_SANDBOX,
} from "../../../../lib/videoEmbed";
import styles from "./SecureVideoPlayer.module.css";

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2];
const WATERMARK_POSITIONS = [
  styles.wmTopLeft,
  styles.wmTopRight,
  styles.wmBottomRight,
  styles.wmBottomLeft,
];

function formatSeconds(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const total = Math.floor(sec);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${minutes}:${pad(seconds)}`;
}

export default function SecureVideoPlayer({
  lessonId,
  videoId,
  title,
  isStudent,
  isStaff,
  subtitleRefreshNonce = 0,
  onPlaybackStarted,
  onPlaybackEnded,
}) {
  const { tr } = useLanguage();
  const containerRef = useRef(null);
  const iframeRef = useRef(null);
  const hideControlsTimerRef = useRef(null);
  const startedRef = useRef(false);
  const endedRef = useRef(false);

  const [playbackState, setPlaybackState] = useState({
    key: "",
    session: null,
    error: null,
  });
  const [reloadNonce, setReloadNonce] = useState(0);

  // Custom player control state (used for YouTube privacy-hardened controls=0 mode)
  const [playerState, setPlayerState] = useState(-1); // -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(100);
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [watermarkSlot, setWatermarkSlot] = useState(0);

  // Subtitle state (switching languages never reloads the video iframe)
  const [availableSubtitles, setAvailableSubtitles] = useState([]);
  const [subtitlesEnabled, setSubtitlesEnabled] = useState(false);
  const [selectedSubtitleId, setSelectedSubtitleId] = useState(null);
  const [ccMenuOpen, setCcMenuOpen] = useState(false);
  const [subtitleCuesById, setSubtitleCuesById] = useState({});
  const subtitleCacheRef = useRef({});

  const requestKey = lessonId
    ? `${lessonId}:${videoId || "default"}:${reloadNonce}`
    : "";
  const loading = Boolean(requestKey) && playbackState.key !== requestKey;
  const session = playbackState.key === requestKey ? playbackState.session : null;
  const errorState = playbackState.key === requestKey ? playbackState.error : null;

  // Request a short-lived playback session ONCE when switching lesson/video part.
  // Never polls the backend during playback and never persists tokens/URLs to storage.
  useEffect(() => {
    if (!lessonId || !requestKey) {
      return undefined;
    }

    let active = true;
    startedRef.current = false;
    endedRef.current = false;

    async function authorize() {
      try {
        const payload = videoId ? { videoId } : {};
        const data = await learningApi.requestPlayback(lessonId, payload);
        if (!active) return;
        setPlayerState(-1);
        setCurrentTime(0);
        setDuration(0);
        setPlaybackRate(1);
        setControlsVisible(true);
        setCcMenuOpen(false);
        const tracks = Array.isArray(data?.subtitles) ? data.subtitles : [];
        setAvailableSubtitles(tracks);
        const defaultTrack = tracks.find((t) => t.isDefault) || tracks[0] || null;
        setSelectedSubtitleId(defaultTrack?.id || null);
        setSubtitlesEnabled(Boolean(tracks.find((t) => t.isDefault)));
        setPlaybackState({ key: requestKey, session: data, error: null });
      } catch (err) {
        if (!active) return;
        setPlaybackState({
          key: requestKey,
          session: null,
          error: {
            status: err?.status,
            message:
              err?.message ||
              tr(
                "Unable to authorize video playback right now.",
                "Не удалось авторизовать воспроизведение видео.",
              ),
          },
        });
      }
    }

    void authorize();
    return () => {
      active = false;
    };
  }, [lessonId, requestKey, tr, videoId]);

  // Refresh subtitle track metadata when staff edits subtitles without restarting video
  useEffect(() => {
    if (!lessonId || subtitleRefreshNonce === 0) return undefined;
    let active = true;
    learningApi
      .listSubtitles(lessonId, { ...(videoId ? { videoId } : {}) })
      .then((res) => {
        if (!active) return;
        const tracks = Array.isArray(res?.subtitles) ? res.subtitles : [];
        // Clear cached cues so updated subtitle text loads fresh
        subtitleCacheRef.current = {};
        setSubtitleCuesById({});
        setAvailableSubtitles(tracks);
        setSelectedSubtitleId((prevId) => {
          if (prevId && tracks.some((t) => t.id === prevId)) return prevId;
          const fallback = tracks.find((t) => t.isDefault) || tracks[0] || null;
          return fallback?.id || null;
        });
        if (tracks.length === 0) {
          setSubtitlesEnabled(false);
          setCcMenuOpen(false);
        }
      })
      .catch(() => {
        // Ignore transient subtitle refresh failures
      });
    return () => {
      active = false;
    };
  }, [lessonId, subtitleRefreshNonce, videoId]);

  // Fetch cues for the selected subtitle track on demand (without touching the iframe)
  useEffect(() => {
    if (!lessonId || !subtitlesEnabled || !selectedSubtitleId) return undefined;
    if (subtitleCacheRef.current[selectedSubtitleId]) return undefined;
    let active = true;
    learningApi
      .getSubtitle(lessonId, selectedSubtitleId)
      .then((track) => {
        if (!active) return;
        const parsed = parseSubtitleCues(track?.vttContent || "");
        subtitleCacheRef.current[selectedSubtitleId] = parsed;
        setSubtitleCuesById((prev) => ({
          ...prev,
          [selectedSubtitleId]: parsed,
        }));
      })
      .catch(() => {
        // Ignore transient subtitle fetch errors
      });
    return () => {
      active = false;
    };
  }, [lessonId, selectedSubtitleId, subtitleRefreshNonce, subtitlesEnabled]);

  // Smooth local clock progression while playing so subtitles stay tightly synchronized
  // between iframe postMessage time updates
  useEffect(() => {
    if (playerState !== 1) return undefined;
    const intervalMs = 150;
    const timer = window.setInterval(() => {
      setCurrentTime((prev) => prev + (intervalMs / 1000) * playbackRate);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [playbackRate, playerState]);

  const activeSubtitleText = useMemo(() => {
    if (!subtitlesEnabled || !selectedSubtitleId) return "";
    const cues = subtitleCuesById[selectedSubtitleId] || [];
    return findActiveSubtitleText(cues, currentTime);
  }, [currentTime, selectedSubtitleId, subtitleCuesById, subtitlesEnabled]);

  const selectedSubtitleTrack = useMemo(
    () => availableSubtitles.find((t) => t.id === selectedSubtitleId) || null,
    [availableSubtitles, selectedSubtitleId],
  );

  const handleSelectSubtitleTrack = useCallback((trackId) => {
    if (!trackId) {
      setSubtitlesEnabled(false);
      setCcMenuOpen(false);
      return;
    }
    setSelectedSubtitleId(trackId);
    setSubtitlesEnabled(true);
    setCcMenuOpen(false);
  }, []);

  // Gently reposition the student watermark every 18s (pure client UI, zero network calls)
  useEffect(() => {
    if (!isStudent || !session?.watermark?.enabled) return undefined;
    const timer = window.setInterval(() => {
      setWatermarkSlot((prev) => (prev + 1) % WATERMARK_POSITIONS.length);
    }, 18_000);
    return () => window.clearInterval(timer);
  }, [isStudent, session?.watermark?.enabled]);

  // Track fullscreen state on the player wrapper so watermark & controls stay inside fullscreen
  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    const onFsChange = () => {
      setIsFullscreen(document.fullscreenElement === containerRef.current);
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const sendYouTubeCommand = useCallback((func, args = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(
        JSON.stringify({ event: "command", func, args }),
        "https://www.youtube-nocookie.com",
      );
    } catch {
      // Ignore cross-origin postMessage errors
    }
  }, []);

  const bumpControlsVisibility = useCallback(() => {
    setControlsVisible(true);
    if (hideControlsTimerRef.current) {
      window.clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = null;
    }
    if (playerState === 1) {
      hideControlsTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 3000);
    }
  }, [playerState]);

  useEffect(() => {
    if (playerState !== 1 && hideControlsTimerRef.current) {
      window.clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = null;
    }
    return () => {
      if (hideControlsTimerRef.current) {
        window.clearTimeout(hideControlsTimerRef.current);
      }
    };
  }, [playerState]);

  // Listen to verified-origin postMessage playback events from YouTube, Vimeo, or Cloudflare Stream
  useEffect(() => {
    if (!session?.embedUrl) return undefined;

    const handleMessage = (event) => {
      if (
        iframeRef.current?.contentWindow &&
        event.source &&
        event.source !== iframeRef.current.contentWindow
      ) {
        return;
      }
      const msg = parseVideoPlayerMessage(event.origin, event.data);
      if (!msg) return;

      if (typeof msg.exactTime === "number") {
        setCurrentTime(msg.exactTime);
      } else if (typeof msg.currentTime === "number") {
        setCurrentTime(msg.currentTime);
      }
      if (typeof msg.duration === "number" && msg.duration > 0) {
        setDuration(msg.duration);
      }
      if (typeof msg.muted === "boolean") {
        setMuted(msg.muted);
      }
      if (typeof msg.volume === "number") {
        setVolume(msg.volume);
      }
      if (typeof msg.playbackRate === "number") {
        setPlaybackRate(msg.playbackRate);
      }

      if (msg.type === "PLAYING") {
        setPlayerState(1);
        if (isStudent && !startedRef.current) {
          startedRef.current = true;
          onPlaybackStarted?.({ currentTime: msg.currentTime ?? 1 });
        }
      } else if (msg.type === "PAUSED") {
        setPlayerState(2);
      } else if (msg.type === "BUFFERING") {
        setPlayerState(3);
      } else if (msg.type === "ENDED") {
        setPlayerState(0);
        if (isStudent && !endedRef.current) {
          endedRef.current = true;
          onPlaybackEnded?.({ currentTime: msg.currentTime });
        }
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [isStudent, onPlaybackEnded, onPlaybackStarted, session?.embedUrl]);

  const handleTogglePlay = useCallback(() => {
    bumpControlsVisibility();
    if (playerState === 1) {
      sendYouTubeCommand("pauseVideo");
      setPlayerState(2);
    } else {
      if (playerState === 0) {
        sendYouTubeCommand("seekTo", [0, true]);
      }
      sendYouTubeCommand("playVideo");
      setPlayerState(1);
    }
  }, [bumpControlsVisibility, playerState, sendYouTubeCommand]);

  const handleSeek = useCallback(
    (nextSeconds) => {
      const clamped = Math.max(0, duration > 0 ? Math.min(duration, nextSeconds) : nextSeconds);
      setCurrentTime(clamped);
      sendYouTubeCommand("seekTo", [clamped, true]);
      bumpControlsVisibility();
    },
    [bumpControlsVisibility, duration, sendYouTubeCommand],
  );

  const handleSkip = useCallback(
    (delta) => {
      handleSeek(currentTime + delta);
    },
    [currentTime, handleSeek],
  );

  const handleToggleMute = useCallback(() => {
    if (muted || volume === 0) {
      sendYouTubeCommand("unMute");
      if (volume === 0) {
        sendYouTubeCommand("setVolume", [80]);
        setVolume(80);
      }
      setMuted(false);
    } else {
      sendYouTubeCommand("mute");
      setMuted(true);
    }
    bumpControlsVisibility();
  }, [bumpControlsVisibility, muted, sendYouTubeCommand, volume]);

  const handleVolumeChange = useCallback(
    (val) => {
      const next = Math.max(0, Math.min(100, Number(val)));
      setVolume(next);
      sendYouTubeCommand("setVolume", [next]);
      if (next === 0) {
        sendYouTubeCommand("mute");
        setMuted(true);
      } else if (muted) {
        sendYouTubeCommand("unMute");
        setMuted(false);
      }
      bumpControlsVisibility();
    },
    [bumpControlsVisibility, muted, sendYouTubeCommand],
  );

  const handleCyclePlaybackRate = useCallback(() => {
    const idx = PLAYBACK_RATES.indexOf(playbackRate);
    const next = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
    setPlaybackRate(next);
    sendYouTubeCommand("setPlaybackRate", [next]);
    bumpControlsVisibility();
  }, [bumpControlsVisibility, playbackRate, sendYouTubeCommand]);

  const handleToggleFullscreen = useCallback(async () => {
    const el = containerRef.current;
    if (!el || typeof document === "undefined") return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
      }
    } catch {
      // Ignore browser fullscreen restrictions
    }
    bumpControlsVisibility();
  }, [bumpControlsVisibility]);

  const handleKeyDown = useCallback(
    (e) => {
      if (!session?.controls?.customControlsRequired) return;
      const key = e.key.toLowerCase();
      if (key === " " || key === "k") {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        handleSkip(-5);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleSkip(5);
      } else if (key === "m") {
        e.preventDefault();
        handleToggleMute();
      } else if (key === "f") {
        e.preventDefault();
        void handleToggleFullscreen();
      }
    },
    [
      handleSkip,
      handleToggleFullscreen,
      handleToggleMute,
      handleTogglePlay,
      session?.controls?.customControlsRequired,
    ],
  );

  const handleIframeLoad = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win || !session) return;

    try {
      if (session.provider === "youtube") {
        win.postMessage(
          JSON.stringify({ event: "listening", id: 1, channel: "widget" }),
          "https://www.youtube-nocookie.com",
        );
        win.postMessage(
          JSON.stringify({
            event: "command",
            func: "addEventListener",
            args: ["onStateChange"],
          }),
          "https://www.youtube-nocookie.com",
        );
      } else if (session.provider === "vimeo") {
        win.postMessage(
          JSON.stringify({ method: "addEventListener", value: "finish" }),
          "https://player.vimeo.com",
        );
        win.postMessage(
          JSON.stringify({ method: "addEventListener", value: "play" }),
          "https://player.vimeo.com",
        );
        win.postMessage(
          JSON.stringify({ method: "addEventListener", value: "pause" }),
          "https://player.vimeo.com",
        );
        win.postMessage(
          JSON.stringify({ method: "addEventListener", value: "timeupdate" }),
          "https://player.vimeo.com",
        );
      }
    } catch {
      // Ignore cross-origin messaging errors
    }
  }, [session]);

  if (loading) {
    return (
      <div className={styles.stateBox}>
        <Loader2 size={24} className={styles.spinner} />
        <p>{tr("Preparing protected video playback...", "Подготовка защищённого видео...")}</p>
      </div>
    );
  }

  if (errorState) {
    const isForbidden = errorState.status === 403;
    return (
      <div className={`${styles.stateBox} ${isForbidden ? styles.stateLocked : styles.stateError}`}>
        {isForbidden ? <Lock size={24} /> : <AlertCircle size={24} />}
        <h4>
          {isForbidden
            ? tr("Playback Access Restricted", "Доступ к видео ограничен")
            : tr("Video Playback Unavailable", "Воспроизведение временно недоступно")}
        </h4>
        <p>{errorState.message}</p>
        {!isForbidden && (
          <button
            type="button"
            className={adminStyles.secondaryButton}
            onClick={() => setReloadNonce((n) => n + 1)}
          >
            <RefreshCw size={14} /> {tr("Retry Playback", "Повторить")}
          </button>
        )}
      </div>
    );
  }

  if (!session?.embedUrl || session.playbackMode === "UNSUPPORTED") {
    return (
      <div className={styles.stateBox}>
        <ShieldAlert size={24} />
        <h4>
          {tr(
            "Protected Playback Not Available for This Source",
            "Защищённый просмотр недоступен для этого источника",
          )}
        </h4>
        <p>
          {isStaff
            ? tr(
                "This video URL is not hosted on an embeddable protected provider. Migrate it to Cloudflare Stream (recommended) or a supported video host.",
                "Эта ссылка не поддерживает защищённое встраивание в WISE. Перенесите видео на Cloudflare Stream (рекомендуется).",
              )
            : tr(
                "This video lesson cannot be played in the integrated WISE player yet. Please contact your curator or mentor.",
                "Этот видеоурок пока недоступен во встроенном плеере WISE. Обратитесь к куратору или ментору.",
              )}
        </p>
      </div>
    );
  }

  const useCustomControls = Boolean(session.controls?.customControlsRequired);
  const sandboxValue = session.controls?.sandbox || SAFE_VIDEO_IFRAME_SANDBOX;
  const showOverlayCover =
    useCustomControls && (playerState === -1 || playerState === 2 || playerState === 0);
  const progressPercent =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  return (
    <div className={styles.playerRoot}>
      <div
        ref={containerRef}
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onMouseMove={bumpControlsVisibility}
        onContextMenu={(e) => {
          if (session.controls?.disableContextMenu !== false) {
            e.preventDefault();
          }
        }}
        className={`${styles.videoFrameWrap} ${isFullscreen ? styles.videoFrameFullscreen : ""}`}
      >
        <iframe
          ref={iframeRef}
          key={`${lessonId}-${videoId || "default"}-${session.playbackToken.slice(-10)}`}
          src={session.embedUrl}
          title={title || tr("WISE Video Lesson", "Видеоурок WISE")}
          className={`${styles.videoFrame} ${useCustomControls ? styles.videoFrameCustomControlled : ""}`}
          sandbox={sandboxValue}
          referrerPolicy="strict-origin-when-cross-origin"
          allow={
            useCustomControls
              ? "accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
              : "accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          }
          allowFullScreen={!useCustomControls}
          onLoad={handleIframeLoad}
        />

        {/* Custom interaction surface & opaque pause/start cover for privacy-hardened controls=0 mode.
            Prevents interacting with native third-party overlay controls or external navigation links. */}
        {useCustomControls && (
          <div
            className={`${styles.interactionLayer} ${showOverlayCover ? styles.interactionCover : ""}`}
            onClick={handleTogglePlay}
            onDoubleClick={() => void handleToggleFullscreen()}
            onContextMenu={(e) => e.preventDefault()}
            role="button"
            tabIndex={-1}
            aria-label={
              playerState === 1
                ? tr("Pause video", "Пауза")
                : tr("Play video", "Воспроизвести видео")
            }
          >
            {showOverlayCover && (
              <div className={styles.centerPlayOverlay}>
                <span className={styles.centerPlayBtn}>
                  {playerState === 0 ? <RotateCcw size={28} /> : <Play size={28} />}
                </span>
                <span className={styles.centerPlayLabel}>
                  {playerState === 0
                    ? tr("Replay Lesson Video", "Смотреть заново")
                    : playerState === 2
                      ? tr("Resume Playback", "Продолжить просмотр")
                      : tr("Play Lesson Video", "Смотреть видеоурок")}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Dynamic student watermark (non-blocking, stays visible in fullscreen) */}
        {isStudent && session.watermark?.enabled && (
          <div
            className={`${styles.watermark} ${WATERMARK_POSITIONS[watermarkSlot]}`}
            aria-hidden="true"
          >
            <span>{session.watermark.text}</span>
            {session.watermark.subtext && (
              <span className={styles.watermarkSub}>{session.watermark.subtext}</span>
            )}
          </div>
        )}

        {/* Synchronized subtitle caption overlay (works in normal & fullscreen without reloading video) */}
        {availableSubtitles.length > 0 && subtitlesEnabled && activeSubtitleText && (
          <div
            className={`${styles.subtitleOverlay} ${
              !useCustomControls ? styles.subtitleOverlayNative : ""
            }`}
            role="region"
            aria-live="polite"
            aria-label={tr("Video subtitles", "Субтитры видео")}
          >
            {activeSubtitleText}
          </div>
        )}

        {/* Custom WISE Control Bar for YouTube privacy-hardened playback */}
        {useCustomControls && (
          <div
            className={`${styles.controlsBar} ${
              controlsVisible || playerState !== 1 ? styles.controlsVisible : styles.controlsHidden
            }`}
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
          >
            <div className={styles.seekRow}>
              <input
                type="range"
                min={0}
                max={duration > 0 ? duration : 100}
                step={0.5}
                value={duration > 0 ? currentTime : 0}
                disabled={duration <= 0}
                onChange={(e) => handleSeek(Number(e.target.value))}
                className={styles.seekSlider}
                style={{
                  background: `linear-gradient(to right, #3b82f6 0%, #3b82f6 ${progressPercent}%, rgba(255,255,255,0.28) ${progressPercent}%, rgba(255,255,255,0.28) 100%)`,
                }}
                aria-label={tr("Seek video timeline", "Перемотка видео")}
              />
            </div>

            <div className={styles.controlsRow}>
              <div className={styles.controlsLeft}>
                <button
                  type="button"
                  className={styles.ctrlBtn}
                  onClick={handleTogglePlay}
                  title={playerState === 1 ? tr("Pause", "Пауза") : tr("Play", "Воспроизвести")}
                  aria-label={playerState === 1 ? tr("Pause", "Пауза") : tr("Play", "Воспроизвести")}
                >
                  {playerState === 1 ? <Pause size={16} /> : <Play size={16} />}
                </button>
                <button
                  type="button"
                  className={styles.ctrlBtn}
                  onClick={() => handleSkip(-10)}
                  title={tr("Back 10 seconds", "Назад 10 сек")}
                  aria-label={tr("Back 10 seconds", "Назад 10 сек")}
                >
                  <RotateCcw size={15} />
                </button>
                <button
                  type="button"
                  className={styles.ctrlBtn}
                  onClick={() => handleSkip(10)}
                  title={tr("Forward 10 seconds", "Вперёд 10 сек")}
                  aria-label={tr("Forward 10 seconds", "Вперёд 10 сек")}
                >
                  <RotateCw size={15} />
                </button>

                <span className={styles.timeReadout}>
                  {formatSeconds(currentTime)}
                  {duration > 0 ? ` / ${formatSeconds(duration)}` : ""}
                </span>
              </div>

              <div className={styles.controlsRight}>
                <button
                  type="button"
                  className={styles.ctrlBtn}
                  onClick={handleToggleMute}
                  title={muted ? tr("Unmute", "Включить звук") : tr("Mute", "Выключить звук")}
                  aria-label={muted ? tr("Unmute", "Включить звук") : tr("Mute", "Выключить звук")}
                >
                  {muted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={muted ? 0 : volume}
                  onChange={(e) => handleVolumeChange(e.target.value)}
                  className={styles.volumeSlider}
                  aria-label={tr("Volume", "Громкость")}
                />
                {availableSubtitles.length > 0 && (
                  <div className={styles.ccWrapper}>
                    <button
                      type="button"
                      className={`${styles.ccBtn} ${
                        subtitlesEnabled ? styles.ccBtnActive : ""
                      }`}
                      onClick={() => setCcMenuOpen((open) => !open)}
                      title={tr("Subtitles / CC", "Субтитры / CC")}
                      aria-label={tr("Subtitles / CC", "Субтитры / CC")}
                      aria-expanded={ccMenuOpen}
                    >
                      <Subtitles size={13} />
                      <span>
                        {subtitlesEnabled && selectedSubtitleTrack
                          ? selectedSubtitleTrack.languageCode.toUpperCase()
                          : "CC"}
                      </span>
                    </button>
                    {ccMenuOpen && (
                      <div className={styles.ccMenu} role="menu">
                        <button
                          type="button"
                          role="menuitemradio"
                          aria-checked={!subtitlesEnabled}
                          className={`${styles.ccMenuItem} ${
                            !subtitlesEnabled ? styles.ccMenuItemActive : ""
                          }`}
                          onClick={() => handleSelectSubtitleTrack(null)}
                        >
                          <span>{tr("Off", "Выкл")}</span>
                          {!subtitlesEnabled && <Check size={13} />}
                        </button>
                        {availableSubtitles.map((track) => {
                          const isCurrent =
                            subtitlesEnabled && selectedSubtitleId === track.id;
                          return (
                            <button
                              key={track.id}
                              type="button"
                              role="menuitemradio"
                              aria-checked={isCurrent}
                              className={`${styles.ccMenuItem} ${
                                isCurrent ? styles.ccMenuItemActive : ""
                              }`}
                              onClick={() => handleSelectSubtitleTrack(track.id)}
                            >
                              <span>{track.languageLabel}</span>
                              {isCurrent && <Check size={13} />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  className={styles.rateBtn}
                  onClick={handleCyclePlaybackRate}
                  title={tr("Playback speed", "Скорость воспроизведения")}
                >
                  {playbackRate}x
                </button>
                <button
                  type="button"
                  className={styles.ctrlBtn}
                  onClick={() => void handleToggleFullscreen()}
                  title={
                    isFullscreen
                      ? tr("Exit fullscreen", "Выйти из полноэкранного режима")
                      : tr("Fullscreen", "На весь экран")
                  }
                  aria-label={
                    isFullscreen
                      ? tr("Exit fullscreen", "Выйти из полноэкранного режима")
                      : tr("Fullscreen", "На весь экран")
                  }
                >
                  {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Subtitle / CC selector bar for providers with native iframe controls (Cloudflare Stream / Vimeo / Loom).
          Hidden completely when no subtitles exist. */}
      {!useCustomControls && availableSubtitles.length > 0 && (
        <div className={styles.externalSubtitleBar}>
          <span className={styles.externalSubtitleLabel}>
            <Subtitles size={15} />
            {tr("Subtitles (CC)", "Субтитры (CC)")}
          </span>
          <div className={styles.externalSubtitleControls}>
            <button
              type="button"
              className={
                subtitlesEnabled ? adminStyles.primaryButton : adminStyles.secondaryButton
              }
              style={{ padding: "4px 10px", fontSize: 12 }}
              onClick={() => {
                if (subtitlesEnabled) {
                  setSubtitlesEnabled(false);
                } else {
                  const nextId =
                    selectedSubtitleId ||
                    availableSubtitles.find((t) => t.isDefault)?.id ||
                    availableSubtitles[0]?.id;
                  if (nextId) {
                    setSelectedSubtitleId(nextId);
                    setSubtitlesEnabled(true);
                  }
                }
              }}
            >
              {subtitlesEnabled ? tr("CC On", "Субтитры вкл.") : tr("CC Off", "Субтитры выкл.")}
            </button>
            <select
              className={styles.externalSubtitleSelect}
              value={subtitlesEnabled ? selectedSubtitleId || "" : ""}
              onChange={(e) => {
                const val = e.target.value;
                handleSelectSubtitleTrack(val || null);
              }}
              aria-label={tr("Subtitle language", "Язык субтитров")}
            >
              <option value="">{tr("Off", "Выкл")}</option>
              {availableSubtitles.map((track) => (
                <option key={track.id} value={track.id}>
                  {track.languageLabel}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Staff-only protection status bar (never exposes raw URLs to students) */}
      {isStaff && (
        <div className={styles.staffSecurityStrip}>
          {session.protectionLevel === "SIGNED_PRIVATE" ? (
            <span className={styles.securityBadgeStrong}>
              <ShieldCheck size={13} />
              {tr(
                `${session.providerLabel} · Signed Private Playback`,
                `${session.providerLabel} · Защищённый подписанный поток`,
              )}
            </span>
          ) : (
            <span className={styles.securityBadgeLegacy}>
              <ShieldAlert size={13} />
              {tr(
                `${session.providerLabel} · Privacy-Hardened Embed (migrate to Cloudflare Stream for signed private playback)`,
                `${session.providerLabel} · Защищённое встраивание (для полной защиты перенесите на Cloudflare Stream)`,
              )}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
