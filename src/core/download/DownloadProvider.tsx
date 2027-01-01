import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { usePlugins } from '../plugins/PluginProvider';
import { loadJSON, saveJSON, STORAGE_KEYS } from '../storage';
import type { Track } from '../types';
import {
  deleteDownloadedFile,
  downloadAudioFile,
  openMusicFolder,
} from '../../native/bridge';
import { isDownloadableTrack } from './eligibility';
import { buildDownloadFileName } from './naming';
import type { AudioQuality } from './quality';

export interface DownloadRecord {
  id: string;
  trackId: string;
  title: string;
  artist: string;
  album: string;
  fileName: string;
  /** 展示用相对路径，如 Music/Yuune/歌手 - 歌名.mp3 */
  path: string;
  uri: string;
  format: string;
  quality: AudioQuality;
  size: number;
  createdAt: number;
  sourceUrl: string;
}

export interface DownloadOptions {
  title: string;
  artist: string;
  quality: AudioQuality;
  format: string;
}

interface DownloadContextValue {
  downloads: DownloadRecord[];
  downloadingId: string | null;
  startDownload: (track: Track, options: DownloadOptions) => Promise<DownloadRecord>;
  removeDownload: (id: string) => Promise<void>;
  openFolder: () => Promise<boolean>;
  clearDownloads: () => Promise<void>;
}

const DownloadContext = createContext<DownloadContextValue | null>(null);

/** 校验并规整下载记录：缺字段的旧数据补默认值，避免列表渲染读取 undefined */
function sanitizeDownloadRecord(value: unknown): DownloadRecord | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const record = value as Partial<DownloadRecord>;
  if (
    typeof record.id !== 'string' ||
    typeof record.uri !== 'string' ||
    typeof record.fileName !== 'string' ||
    typeof record.title !== 'string'
  ) {
    return null;
  }
  const num = (input: unknown, fallback = 0) =>
    typeof input === 'number' && Number.isFinite(input) ? input : fallback;
  const quality: AudioQuality =
    record.quality === 'high' || record.quality === 'lossless'
      ? record.quality
      : 'standard';
  return {
    id: record.id,
    trackId: typeof record.trackId === 'string' ? record.trackId : '',
    title: record.title,
    artist: typeof record.artist === 'string' ? record.artist : '',
    album: typeof record.album === 'string' ? record.album : '',
    fileName: record.fileName,
    path:
      typeof record.path === 'string' && record.path
        ? record.path
        : record.fileName,
    uri: record.uri,
    format:
      typeof record.format === 'string' && record.format
        ? record.format
        : 'mp3',
    quality,
    size: num(record.size),
    createdAt: num(record.createdAt),
    sourceUrl: typeof record.sourceUrl === 'string' ? record.sourceUrl : '',
  };
}

export function DownloadProvider({ children }: { children: React.ReactNode }) {
  const { resolveTrack } = usePlugins();
  const [downloads, setDownloads] = useState<DownloadRecord[]>([]);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const downloadingRef = useRef<string | null>(null);

  useEffect(() => {
    let alive = true;
    loadJSON<unknown>(STORAGE_KEYS.downloads, []).then(raw => {
      if (!alive) {
        return;
      }
      setDownloads(
        Array.isArray(raw)
          ? raw
              .map(sanitizeDownloadRecord)
              .filter((item): item is DownloadRecord => item !== null)
          : [],
      );
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (loaded) {
      void saveJSON(STORAGE_KEYS.downloads, downloads);
    }
  }, [downloads, loaded]);

  const startDownload = useCallback(
    async (track: Track, options: DownloadOptions): Promise<DownloadRecord> => {
      if (!isDownloadableTrack(track)) {
        throw new Error('本地音乐已在手机中，无需下载');
      }
      // 同一首歌正在下载时不重复发起（用户连点会导致同一文件写两遍）
      if (downloadingRef.current === track.id) {
        throw new Error('这首歌正在下载中，请稍候');
      }
      downloadingRef.current = track.id;
      setDownloadingId(track.id);
      try {
        const resolved =
          track.source === 'pending' || !track.uri
            ? await resolveTrack(track)
            : track;
        if (!isDownloadableTrack(resolved)) {
          throw new Error('未能获取到可下载的在线音频地址');
        }
        const fileName = buildDownloadFileName(
          options.title,
          options.artist,
          options.format,
        );
        const result = await downloadAudioFile(
          resolved.uri,
          resolved.headers,
          fileName,
          options.title,
          options.artist,
          resolved.album || track.album,
        );
        const record: DownloadRecord = {
          id: `dl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          trackId: track.id,
          title: options.title,
          artist: options.artist,
          album: resolved.album || track.album,
          fileName: result.fileName,
          path: result.path,
          uri: result.uri,
          format: result.fileName.split('.').pop()?.toLowerCase() || options.format,
          quality: options.quality,
          size: result.size,
          createdAt: Date.now(),
          sourceUrl: resolved.uri,
        };
        setDownloads(prev => [record, ...prev]);
        return record;
      } finally {
        if (downloadingRef.current === track.id) {
          downloadingRef.current = null;
        }
        setDownloadingId(current => (current === track.id ? null : current));
      }
    },
    [resolveTrack],
  );

  const removeDownload = useCallback(async (id: string) => {
    const record = downloads.find(item => item.id === id);
    if (record) {
      await deleteDownloadedFile(record.uri || record.path);
    }
    setDownloads(prev => prev.filter(item => item.id !== id));
  }, [downloads]);

  const clearDownloads = useCallback(async () => {
    for (const record of downloads) {
      await deleteDownloadedFile(record.uri || record.path);
    }
    setDownloads([]);
  }, [downloads]);

  const value = useMemo<DownloadContextValue>(
    () => ({
      downloads,
      downloadingId,
      startDownload,
      removeDownload,
      openFolder: openMusicFolder,
      clearDownloads,
    }),
    [downloads, downloadingId, startDownload, removeDownload, clearDownloads],
  );

  return (
    <DownloadContext.Provider value={value}>
      {children}
    </DownloadContext.Provider>
  );
}

export function useDownloads(): DownloadContextValue {
  const context = useContext(DownloadContext);
  if (!context) {
    throw new Error('useDownloads 必须在 DownloadProvider 内使用');
  }
  return context;
}
