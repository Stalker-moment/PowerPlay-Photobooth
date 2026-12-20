import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { Prisma } from '@prisma/client';
import { prisma } from '../prisma.js';
import { MUSIC_CACHE_DIR } from '../config.js';

const execFileAsync = promisify(execFile);

export interface MusicSearchTrack {
  id: string;
  source: 'deezer' | 'itunes' | 'custom';
  externalId: string;
  title: string;
  artistName: string;
  albumName: string;
  coverUrl: string;
  durationMs: number;
  previewUrl: string;
  streamUrl: string;
}

export interface LyricLine {
  time: number | null;
  text: string;
  isSynced: boolean;
}

export interface TrackLyricsResult {
  synced: boolean;
  lines: LyricLine[];
  isFullAudio: boolean;
}

// 15-minute in-memory TTL cache (adapted from BE-Music-Tierkun musicController.js)
const searchCache = new Map<string, { data: MusicSearchTrack[]; expiry: number }>();
const CACHE_TTL_MS = 15 * 60 * 1000;
const inflightPreviewDownloads = new Map<string, Promise<{ filePath: string; mimeType: string; isFullAudio: boolean } | null>>();
const inflightFullDownloads = new Map<string, Promise<{ filePath: string; mimeType: string; isFullAudio: boolean } | null>>();
const inflightLyricsLookups = new Map<string, Promise<LyricLine[]>>();

function ensureMusicCacheDir() {
  if (!fs.existsSync(MUSIC_CACHE_DIR)) {
    fs.mkdirSync(MUSIC_CACHE_DIR, { recursive: true });
  }
}

export function sanitizeTrackId(raw: string): string {
  return raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
}

function getFullCachedFileOnDisk(safeId: string): { filePath: string; mimeType: string; isFullAudio: true } | null {
  ensureMusicCacheDir();
  for (const [ext, mime] of [
    ['.full.m4a', 'audio/mp4'],
    ['.full.mp3', 'audio/mpeg'],
    ['.full.webm', 'audio/webm'],
    ['.full.opus', 'audio/ogg'],
  ] as const) {
    const candidate = path.join(MUSIC_CACHE_DIR, `${safeId}${ext}`);
    if (fs.existsSync(candidate)) {
      try {
        const stat = fs.statSync(candidate);
        if (stat.size >= 350 * 1024) {
          return { filePath: candidate, mimeType: mime, isFullAudio: true };
        }
      } catch {}
    }
  }
  return null;
}

function getPreviewCachedFileOnDisk(safeId: string): { filePath: string; mimeType: string; isFullAudio: false } | null {
  ensureMusicCacheDir();
  for (const [ext, mime] of [
    ['.mp3', 'audio/mpeg'],
    ['.m4a', 'audio/mp4'],
    ['.ogg', 'audio/ogg'],
  ] as const) {
    const candidate = path.join(MUSIC_CACHE_DIR, `${safeId}${ext}`);
    if (fs.existsSync(candidate)) {
      try {
        const stat = fs.statSync(candidate);
        if (stat.size >= 16 * 1024) {
          return { filePath: candidate, mimeType: mime, isFullAudio: false };
        }
      } catch {}
    }
  }
  return null;
}

async function searchDeezer(query: string): Promise<MusicSearchTrack[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(
      `https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=14`,
      {
        signal: controller.signal,
        headers: { Accept: 'application/json', 'User-Agent': 'PowerPlay3/1.0' },
      }
    );
    if (!res.ok) return [];
    const payload = (await res.json()) as { data?: any[] };
    const list = Array.isArray(payload.data) ? payload.data : [];

    return list
      .filter((item) => item && item.id && item.title && item.preview)
      .map((item): MusicSearchTrack => {
        const externalId = String(item.id);
        const id = `dz_${externalId}`;
        const coverUrl =
          item.album?.cover_big ||
          item.album?.cover_xl ||
          item.album?.cover_medium ||
          item.artist?.picture_big ||
          '';
        return {
          id,
          source: 'deezer',
          externalId,
          title: String(item.title_short || item.title).trim(),
          artistName: String(item.artist?.name || 'Unknown Artist').trim(),
          albumName: String(item.album?.title || '').trim(),
          coverUrl,
          durationMs: Number(item.duration || 180) * 1000,
          previewUrl: String(item.preview),
          streamUrl: `/api/powerplay/music/stream/${id}`,
        };
      });
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

async function searchItunes(query: string): Promise<MusicSearchTrack[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=song&limit=14`,
      {
        signal: controller.signal,
        headers: { Accept: 'application/json', 'User-Agent': 'PowerPlay3/1.0' },
      }
    );
    if (!res.ok) return [];
    const payload = (await res.json()) as { results?: any[] };
    const list = Array.isArray(payload.results) ? payload.results : [];

    return list
      .filter((item) => item && item.trackId && item.trackName && item.previewUrl)
      .map((item): MusicSearchTrack => {
        const externalId = String(item.trackId);
        const id = `it_${externalId}`;
        const rawArt = String(item.artworkUrl100 || item.artworkUrl60 || '');
        const coverUrl = rawArt.replace(/100x100bb/i, '600x600bb');
        return {
          id,
          source: 'itunes',
          externalId,
          title: String(item.trackName).trim(),
          artistName: String(item.artistName || 'Unknown Artist').trim(),
          albumName: String(item.collectionName || '').trim(),
          coverUrl,
          durationMs: Number(item.trackTimeMillis || 180000),
          previewUrl: String(item.previewUrl),
          streamUrl: `/api/powerplay/music/stream/${id}`,
        };
      });
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

const NON_OFFICIAL_RX =
  /\b(karaoke|tribute|instrumental|8d\s?audio|slowed|sped\s?up|nightcore|lullaby|ringtone|piano\s?cover|guitar\s?cover|acoustic\s?cover|vocal\s?cover|originally\s?performed\s?by|made\s?famous\s?by|in\s?the\s?style\s?of|mashup)\b/i;

function scoreSearchTrack(track: MusicSearchTrack, rawQuery: string): number {
  const qLower = rawQuery.toLowerCase();
  const titleLower = track.title.toLowerCase();
  const artistLower = track.artistName.toLowerCase();
  const albumLower = track.albumName.toLowerCase();
  const combined = `${titleLower} ${artistLower} ${albumLower}`;

  let score = 0;
  // Heavily penalize karaoke / tribute / slowed / cover tracks unless the user explicitly searched for them
  const queryWantsVariant = NON_OFFICIAL_RX.test(qLower);
  if (!queryWantsVariant && NON_OFFICIAL_RX.test(combined)) {
    score -= 120;
  }
  if (!/\b(remix|live|acoustic)\b/i.test(qLower) && /\b(remix|live\s+at|live\s+in)\b/i.test(titleLower)) {
    score -= 35;
  }

  // Reward strong query token matches in artist & title
  const tokens = qLower.split(/\s+/).filter((t) => t.length >= 2);
  let matched = 0;
  for (const tok of tokens) {
    if (titleLower.includes(tok) || artistLower.includes(tok)) matched += 1;
  }
  score += matched * 18;
  if (titleLower === qLower || `${artistLower} ${titleLower}`.includes(qLower)) {
    score += 30;
  }
  return score;
}

export async function searchMusicTracks(rawQuery: string): Promise<MusicSearchTrack[]> {
  const query = rawQuery.trim();
  if (!query) return [];

  const cacheKey = query.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() < cached.expiry) {
    return cached.data;
  }

  let tracks = await searchDeezer(query);
  if (tracks.length === 0) {
    tracks = await searchItunes(query);
  }

  if (tracks.length > 0) {
    // Re-rank to surface genuine official studio tracks first while filtering out karaoke/tribute clones
    const ranked = tracks
      .map((t, idx) => ({ track: t, score: scoreSearchTrack(t, query), idx }))
      .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx));
    const cleanOnly = ranked.filter((r) => r.score > -80).map((r) => r.track);
    tracks = cleanOnly.length > 0 ? cleanOnly : ranked.map((r) => r.track);
    searchCache.set(cacheKey, { data: tracks, expiry: Date.now() + CACHE_TTL_MS });
  }
  return tracks;
}

async function resolveFreshUpstreamPreview(
  id: string,
  source: string,
  externalId: string | null,
  fallbackUrl: string
): Promise<{ previewUrl: string | null; title?: string; artistName?: string; durationMs?: number }> {
  const extId = externalId || id.replace(/^(dz|it)_/, '');
  try {
    if (source === 'deezer' || id.startsWith('dz_')) {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 7000);
      try {
        const res = await fetch(`https://api.deezer.com/track/${encodeURIComponent(extId)}`, {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        if (res.ok) {
          const data = (await res.json()) as {
            preview?: string;
            title?: string;
            title_short?: string;
            artist?: { name?: string };
            duration?: number;
          };
          return {
            previewUrl: data?.preview || fallbackUrl || null,
            title: data?.title_short || data?.title,
            artistName: data?.artist?.name,
            durationMs: data?.duration ? Number(data.duration) * 1000 : undefined,
          };
        }
      } finally {
        clearTimeout(t);
      }
    } else if (source === 'itunes' || id.startsWith('it_')) {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 7000);
      try {
        const res = await fetch(`https://itunes.apple.com/lookup?id=${encodeURIComponent(extId)}`, {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        if (res.ok) {
          const data = (await res.json()) as {
            results?: Array<{ previewUrl?: string; trackName?: string; artistName?: string; trackTimeMillis?: number }>;
          };
          const first = data?.results?.[0];
          if (first) {
            return {
              previewUrl: first.previewUrl || fallbackUrl || null,
              title: first.trackName,
              artistName: first.artistName,
              durationMs: first.trackTimeMillis,
            };
          }
        }
      } finally {
        clearTimeout(t);
      }
    }
  } catch {}
  return { previewUrl: fallbackUrl || null };
}

/**
 * Downloads the FULL-LENGTH audio track (.m4a / .webm) via python -m yt_dlp
 * (adapted directly from BE-Music-Tierkun/python-engine/main.py fallback_download_ytdlp).
 */
async function downloadFullAudioViaYtDlp(
  safeId: string,
  title: string,
  artistName: string,
  durationMs?: number
): Promise<{ filePath: string; mimeType: string; isFullAudio: boolean } | null> {
  const existing = getFullCachedFileOnDisk(safeId);
  if (existing) return existing;

  const inflight = inflightFullDownloads.get(safeId);
  if (inflight) return inflight;

  const cleanTitle = title.replace(/[\r\n]+/g, ' ').trim();
  const cleanArtist = artistName.replace(/[\r\n]+/g, ' ').trim();
  if (!cleanTitle) return null;

  const task = (async () => {
    ensureMusicCacheDir();
    const outTemplate = path.join(MUSIC_CACHE_DIR, `${safeId}.full.%(ext)s`);
    const baseQuery = `${cleanArtist ? `${cleanArtist} - ` : ''}${cleanTitle}`;
    const pythonCmd = (process.env.YTDLP_PYTHON || 'python').replace(/^["']|["']$/g, '');
    const cookiesFile = (process.env.YTDLP_COOKIES_FILE || '').trim().replace(/^["']|["']$/g, '');
    const hasCookies = Boolean(cookiesFile && fs.existsSync(cookiesFile));

    const tryDownload = async (args: string[], label: string) => {
      try {
        await execFileAsync(pythonCmd, ['-m', 'yt_dlp', ...args], {
          timeout: 45000,
          maxBuffer: 4 * 1024 * 1024,
          windowsHide: true,
        });
      } catch (err) {
        const checkAfterErr = getFullCachedFileOnDisk(safeId);
        if (checkAfterErr && fs.statSync(checkAfterErr.filePath).size >= 600_000) {
          return checkAfterErr;
        }
        console.warn(`[PowerPlay Music] yt-dlp (${label}) fallback for ${safeId}:`, (err as Error)?.message?.slice(0, 260));
      }

      const resolved = getFullCachedFileOnDisk(safeId);
      if (resolved) {
        try {
          if (fs.statSync(resolved.filePath).size >= 600_000) {
            return resolved;
          }
          fs.unlinkSync(resolved.filePath);
        } catch {
          // ignore
        }
      }
      return null;
    };

    const buildYtArgsForTarget = (targetUrl: string) => [
      '--no-playlist',
      '--no-warnings',
      '--no-progress',
      '--js-runtimes',
      'node',
      '--remote-components',
      'ejs:github',
      '--max-filesize',
      '25M',
      ...(hasCookies ? ['--cookies', cookiesFile] : []),
      '-f',
      'bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio',
      '-o',
      outTemplate,
      targetUrl,
    ];

    const scArgs = [
      '--no-playlist',
      '--no-warnings',
      '--no-progress',
      '--max-downloads',
      '1',
      '--match-filter',
      'duration >= 60 & duration <= 600',
      '--max-filesize',
      '25M',
      '-f',
      'bestaudio[ext=m4a]/bestaudio[ext=mp3]/bestaudio[ext=webm]/bestaudio',
      '-o',
      outTemplate,
      `scsearch5:${baseQuery}`,
    ];

    const attempts: Array<{ args: string[]; label: string }> = [];

    if (hasCookies) {
      // Primary: download the EXACT verified official YouTube track matched by our dual-search strict scorer!
      const ytMatch = await resolveYoutubeOfficialTrack(safeId, {
        title: cleanTitle,
        artistName: cleanArtist,
        durationMs,
      });
      if (ytMatch?.videoId) {
        attempts.push({
          args: buildYtArgsForTarget(`https://www.youtube.com/watch?v=${ytMatch.videoId}`),
          label: `youtube-official:${ytMatch.videoId}`,
        });
        for (const fbId of (ytMatch.fallbackIds || []).slice(0, 2)) {
          attempts.push({
            args: buildYtArgsForTarget(`https://www.youtube.com/watch?v=${fbId}`),
            label: `youtube-fallback:${fbId}`,
          });
        }
      } else {
        attempts.push({
          args: buildYtArgsForTarget(`ytsearch1:${baseQuery}`),
          label: 'youtube-search',
        });
      }
      attempts.push({ args: scArgs, label: 'soundcloud' });
    } else {
      attempts.push({ args: scArgs, label: 'soundcloud' });
      attempts.push({ args: buildYtArgsForTarget(`ytsearch1:${baseQuery} official audio`), label: 'youtube' });
    }

    for (const attempt of attempts) {
      const resolved = await tryDownload(attempt.args, attempt.label);
      if (resolved) {
        await prisma.powerplayMusicTrack
          .update({
            where: { id: safeId },
            data: {
              cachedFileName: path.basename(resolved.filePath),
              isFullAudio: true,
            },
          })
          .catch(() => {});
        return resolved;
      }
    }

    return null;
  })();

  inflightFullDownloads.set(safeId, task);
  try {
    return await task;
  } finally {
    inflightFullDownloads.delete(safeId);
  }
}

async function downloadPreviewToCache(
  safeId: string,
  source: string,
  externalId: string | null,
  previewUrl: string
): Promise<{ filePath: string; mimeType: string; isFullAudio: boolean } | null> {
  const existing = getPreviewCachedFileOnDisk(safeId);
  if (existing) return existing;

  const inflight = inflightPreviewDownloads.get(safeId);
  if (inflight) return inflight;

  const task = (async () => {
    ensureMusicCacheDir();
    const candidates: string[] = [];
    if (previewUrl) candidates.push(previewUrl);
    const refreshed = await resolveFreshUpstreamPreview(safeId, source, externalId, '');
    if (refreshed.previewUrl && !candidates.includes(refreshed.previewUrl)) {
      candidates.push(refreshed.previewUrl);
    }

    for (const url of candidates) {
      if (!/^https?:\/\//i.test(url)) continue;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      try {
        const res = await fetch(url, {
          signal: controller.signal,
          headers: { 'User-Agent': 'PowerPlay3/1.0' },
        });
        if (!res.ok) continue;

        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        const isM4a = contentType.includes('mp4') || contentType.includes('m4a') || /\.m4a(\?|$)/i.test(url);
        const ext = isM4a ? '.m4a' : '.mp3';
        const mimeType = isM4a ? 'audio/mp4' : 'audio/mpeg';

        const arrayBuf = await res.arrayBuffer();
        const buf = Buffer.from(arrayBuf);
        if (buf.length < 16 * 1024) continue;

        const finalName = `${safeId}${ext}`;
        const finalPath = path.join(MUSIC_CACHE_DIR, finalName);
        const tmpPath = `${finalPath}.${Date.now()}.tmp`;
        fs.writeFileSync(tmpPath, buf);
        fs.renameSync(tmpPath, finalPath);

        await prisma.powerplayMusicTrack
          .update({
            where: { id: safeId },
            data: { previewUrl: url },
          })
          .catch(() => {});

        return { filePath: finalPath, mimeType, isFullAudio: false };
      } catch {
        continue;
      } finally {
        clearTimeout(timeout);
      }
    }
    return null;
  })();

  inflightPreviewDownloads.set(safeId, task);
  try {
    return await task;
  } finally {
    inflightPreviewDownloads.delete(safeId);
  }
}

/**
 * Parses standard LRC synced lyrics ([mm:ss.xx] line) into structured timeline array.
 * Adapted directly from BE-Music-Tierkun/python-engine/main.py parse_lyrics().
 */
export function parseLrcLyrics(rawContent: string): LyricLine[] {
  if (!rawContent || !rawContent.trim()) return [];
  const formatted: LyricLine[] = [];
  const lines = rawContent.split(/\r?\n/);

  for (const line of lines) {
    const match = line.match(/\[(\d{2}):(\d{2}\.\d{2,3})\](.*)/);
    if (match) {
      const minutes = parseInt(match[1], 10);
      const seconds = parseFloat(match[2]);
      const text = match[3].trim();
      if (!text) continue;
      formatted.push({
        time: Number((minutes * 60 + seconds).toFixed(3)),
        text,
        isSynced: true,
      });
    } else {
      const cleaned = line.replace(/^\[[a-z]+:[^\]]*\]$/i, '').trim();
      if (cleaned) {
        formatted.push({
          time: null,
          text: cleaned,
          isSynced: false,
        });
      }
    }
  }
  return formatted;
}

function cleanTrackTitleForLyrics(raw: string): string {
  return raw
    .replace(/\s*\((feat\.|ft\.|with|remastered|official|audio|lyric|video)[^)]*\)/gi, '')
    .replace(/\s*-\s*(remastered|radio edit|acoustic|live).*$/i, '')
    .trim();
}

async function fetchLyricsFromLrclib(title: string, artistName: string, durationMs?: number): Promise<LyricLine[]> {
  const cleanTitle = cleanTrackTitleForLyrics(title);
  const cleanArtist = artistName.split(',')[0].trim();
  if (!cleanTitle) return [];

  const targetSec = durationMs && durationMs > 0 ? durationMs / 1000 : null;
  const queries = [
    `track_name=${encodeURIComponent(cleanTitle)}${cleanArtist ? `&artist_name=${encodeURIComponent(cleanArtist)}` : ''}`,
    `q=${encodeURIComponent(`${cleanTitle} ${cleanArtist}`.trim())}`,
  ];

  for (const qs of queries) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const res = await fetch(`https://lrclib.net/api/search?${qs}`, {
        signal: controller.signal,
        headers: { Accept: 'application/json', 'User-Agent': 'PowerPlay3/1.0 (Teknik Elektro UNS)' },
      });
      if (!res.ok) continue;
      const list = (await res.json()) as Array<{
        syncedLyrics?: string | null;
        plainLyrics?: string | null;
        duration?: number | null;
      }>;
      if (!Array.isArray(list) || list.length === 0) continue;

      const withSynced = list.filter((item) => item?.syncedLyrics && item.syncedLyrics.trim().length > 20);
      if (withSynced.length > 0) {
        withSynced.sort((a, b) => {
          if (!targetSec) return 0;
          const da = Math.abs((a.duration || targetSec) - targetSec);
          const db = Math.abs((b.duration || targetSec) - targetSec);
          return da - db;
        });
        const parsed = parseLrcLyrics(withSynced[0].syncedLyrics || '');
        if (parsed.length > 0) return parsed;
      }

      const withPlain = list.find((item) => item?.plainLyrics && item.plainLyrics.trim().length > 20);
      if (withPlain?.plainLyrics) {
        const parsed = parseLrcLyrics(withPlain.plainLyrics);
        if (parsed.length > 0) return parsed;
      }
    } catch {
      continue;
    } finally {
      clearTimeout(timer);
    }
  }
  return [];
}

export async function getTrackLyrics(
  rawTrackId: string,
  hint?: { title?: string; artistName?: string; durationMs?: number }
): Promise<TrackLyricsResult> {
  const safeId = sanitizeTrackId(rawTrackId);
  const fullOnDisk = safeId ? Boolean(getFullCachedFileOnDisk(safeId)) : false;
  if (!safeId) return { synced: false, lines: [], isFullAudio: false };

  const dbTrack = await prisma.powerplayMusicTrack.findUnique({ where: { id: safeId } });
  if (dbTrack?.lyrics && Array.isArray(dbTrack.lyrics)) {
    const cachedLines = dbTrack.lyrics as unknown as LyricLine[];
    return {
      synced: cachedLines.some((l) => l.isSynced && typeof l.time === 'number'),
      lines: cachedLines,
      isFullAudio: fullOnDisk || dbTrack.isFullAudio,
    };
  }

  let title = dbTrack?.title || hint?.title || '';
  let artistName = dbTrack?.artistName || hint?.artistName || '';
  let durationMs = dbTrack?.durationMs || hint?.durationMs || 0;

  if (!title) {
    const participant = await prisma.powerplayParticipant.findFirst({
      where: { musicTrackId: safeId },
      select: { musicTitle: true, musicArtist: true, musicDurationMs: true },
    });
    if (participant?.musicTitle) {
      title = participant.musicTitle;
      artistName = participant.musicArtist || '';
      durationMs = participant.musicDurationMs || 0;
    }
  }

  if (!title) {
    const upstream = await resolveFreshUpstreamPreview(safeId, safeId.startsWith('it_') ? 'itunes' : 'deezer', null, '');
    title = upstream.title || '';
    artistName = upstream.artistName || '';
    durationMs = upstream.durationMs || 0;
  }

  if (!title) {
    return { synced: false, lines: [], isFullAudio: fullOnDisk };
  }

  let pending = inflightLyricsLookups.get(safeId);
  if (!pending) {
    pending = fetchLyricsFromLrclib(title, artistName, durationMs);
    inflightLyricsLookups.set(safeId, pending);
  }

  let lines: LyricLine[] = [];
  try {
    lines = await pending;
  } finally {
    inflightLyricsLookups.delete(safeId);
  }

  if (dbTrack) {
    await prisma.powerplayMusicTrack
      .update({
        where: { id: safeId },
        data: { lyrics: lines as unknown as Prisma.InputJsonValue },
      })
      .catch(() => {});
  } else if (lines.length > 0) {
    await prisma.powerplayMusicTrack
      .upsert({
        where: { id: safeId },
        update: { lyrics: lines as unknown as Prisma.InputJsonValue },
        create: {
          id: safeId,
          source: safeId.startsWith('it_') ? 'itunes' : 'deezer',
          externalId: safeId.replace(/^(dz|it)_/, ''),
          title,
          artistName: artistName || 'Unknown Artist',
          durationMs,
          lyrics: lines as unknown as Prisma.InputJsonValue,
        },
      })
      .catch(() => {});
  }

  return {
    synced: lines.some((l) => l.isSynced && typeof l.time === 'number'),
    lines,
    isFullAudio: fullOnDisk || Boolean(dbTrack?.isFullAudio),
  };
}

export interface UpsertTrackInput {
  id: string;
  source?: string;
  externalId?: string;
  title: string;
  artistName: string;
  albumName?: string;
  coverUrl?: string;
  durationMs?: number;
  previewUrl?: string;
}

/**
 * Upserts track metadata into PostgreSQL and pre-caches FULL audio (via yt-dlp),
 * fallback preview, and synced lyrics (via LRCLIB) in parallel.
 */
export async function saveAndCacheTrack(input: UpsertTrackInput) {
  const safeId = sanitizeTrackId(input.id);
  if (!safeId) return null;

  const source =
    input.source === 'itunes' || safeId.startsWith('it_')
      ? 'itunes'
      : input.source === 'custom'
      ? 'custom'
      : 'deezer';
  const externalId = input.externalId || safeId.replace(/^(dz|it)_/, '');

  const saved = await prisma.powerplayMusicTrack.upsert({
    where: { id: safeId },
    update: {
      source,
      externalId,
      title: input.title.trim().slice(0, 180),
      artistName: input.artistName.trim().slice(0, 180),
      albumName: (input.albumName || '').trim().slice(0, 180),
      coverUrl: (input.coverUrl || '').trim().slice(0, 500),
      durationMs: Math.max(0, Number(input.durationMs || 0)),
      ...(input.previewUrl ? { previewUrl: input.previewUrl.trim().slice(0, 1000) } : {}),
    },
    create: {
      id: safeId,
      source,
      externalId,
      title: input.title.trim().slice(0, 180),
      artistName: input.artistName.trim().slice(0, 180),
      albumName: (input.albumName || '').trim().slice(0, 180),
      coverUrl: (input.coverUrl || '').trim().slice(0, 500),
      durationMs: Math.max(0, Number(input.durationMs || 0)),
      previewUrl: (input.previewUrl || '').trim().slice(0, 1000),
    },
  });

  // Pre-warm full audio, fallback preview, and synced lyrics cleanly in parallel
  const [fullCached, previewCached] = await Promise.all([
    downloadFullAudioViaYtDlp(safeId, saved.title, saved.artistName),
    downloadPreviewToCache(safeId, source, externalId, saved.previewUrl),
    getTrackLyrics(safeId, {
      title: saved.title,
      artistName: saved.artistName,
      durationMs: saved.durationMs,
    }).catch(() => null),
  ]);

  return {
    track: saved,
    cached: Boolean(fullCached || previewCached),
    isFullAudio: Boolean(fullCached),
  };
}

/**
 * Resolves a cached audio file for Express res.sendFile (with native HTTP Range streaming).
 * - mode === 'preview': ultra-fast 30s preview for instant search-bar listening.
 * - mode === 'full' (default): serves full-length cached track (3–5 min via yt-dlp),
 *   gracefully falling back to 30s preview if full download fails.
 */
export async function resolveTrackAudioFile(
  rawTrackId: string,
  options?: {
    fallbackPreviewUrl?: string;
    mode?: 'full' | 'preview';
    titleHint?: string;
    artistHint?: string;
  }
): Promise<{ filePath: string; mimeType: string; isFullAudio: boolean } | null> {
  const safeId = sanitizeTrackId(rawTrackId);
  if (!safeId) return null;

  const mode = options?.mode === 'preview' ? 'preview' : 'full';

  // 1. Check full audio disk cache first (even in preview mode if full is already cached locally, instant!)
  const existingFull = getFullCachedFileOnDisk(safeId);
  if (existingFull) {
    prisma.powerplayMusicTrack
      .update({ where: { id: safeId }, data: { playCount: { increment: 1 } } })
      .catch(() => {});
    return existingFull;
  }

  const dbTrack = await prisma.powerplayMusicTrack.findUnique({ where: { id: safeId } });
  const source = dbTrack?.source || (safeId.startsWith('it_') ? 'itunes' : 'deezer');
  const externalId = dbTrack?.externalId || safeId.replace(/^(dz|it)_/, '');
  let previewUrl = dbTrack?.previewUrl || options?.fallbackPreviewUrl || '';

  // 2. If mode === 'full', try resolving title & artist and downloading full track via yt-dlp
  if (mode === 'full') {
    let title = dbTrack?.title || options?.titleHint || '';
    let artistName = dbTrack?.artistName || options?.artistHint || '';

    if (!title) {
      const participant = await prisma.powerplayParticipant.findFirst({
        where: { musicTrackId: safeId },
        select: { musicTitle: true, musicArtist: true },
      });
      if (participant?.musicTitle) {
        title = participant.musicTitle;
        artistName = participant.musicArtist || '';
      }
    }

    if (!title) {
      const upstream = await resolveFreshUpstreamPreview(safeId, source, externalId, previewUrl);
      title = upstream.title || '';
      artistName = upstream.artistName || '';
      if (upstream.previewUrl) previewUrl = upstream.previewUrl;
    }

    if (title) {
      const fullDownloaded = await downloadFullAudioViaYtDlp(
        safeId,
        title,
        artistName,
        dbTrack?.durationMs || undefined
      );
      if (fullDownloaded) {
        if (dbTrack) {
          prisma.powerplayMusicTrack
            .update({ where: { id: safeId }, data: { playCount: { increment: 1 }, isFullAudio: true } })
            .catch(() => {});
        }
        return fullDownloaded;
      }
    }
  }

  // 3. Fallback to cached 30s preview (instant)
  const existingPreview = getPreviewCachedFileOnDisk(safeId);
  if (existingPreview) {
    if (dbTrack) {
      prisma.powerplayMusicTrack
        .update({ where: { id: safeId }, data: { playCount: { increment: 1 } } })
        .catch(() => {});
    }
    return existingPreview;
  }

  const downloadedPreview = await downloadPreviewToCache(safeId, source, externalId, previewUrl);
  if (downloadedPreview && dbTrack) {
    prisma.powerplayMusicTrack
      .update({ where: { id: safeId }, data: { playCount: { increment: 1 } } })
      .catch(() => {});
  }
  return downloadedPreview;
}

export interface YoutubeOfficialMatch {
  videoId: string;
  fallbackIds: string[];
  title: string;
  channel: string;
  durationSec: number | null;
}

const inflightYoutubeLookups = new Map<string, Promise<YoutubeOfficialMatch | null>>();

function normalizeLoose(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '');
}

/**
 * Resolves the genuine OFFICIAL YouTube studio audio video ID using yt-dlp flat-playlist
 * metadata search (zero bot-check, zero cookies required on VPS) and caches permanently on disk.
 */
export async function resolveYoutubeOfficialTrack(
  rawTrackId: string,
  options?: { title?: string; artistName?: string; durationMs?: number }
): Promise<YoutubeOfficialMatch | null> {
  const safeId = sanitizeTrackId(rawTrackId);
  if (!safeId) return null;

  ensureMusicCacheDir();
  const cachePath = path.join(MUSIC_CACHE_DIR, `yt-${safeId}.json`);
  try {
    if (fs.existsSync(cachePath)) {
      const parsed = JSON.parse(fs.readFileSync(cachePath, 'utf8')) as YoutubeOfficialMatch;
      if (parsed?.videoId) return parsed;
    }
  } catch {
    // ignore corrupt cache
  }

  const inflight = inflightYoutubeLookups.get(safeId);
  if (inflight) return inflight;

  const task = (async (): Promise<YoutubeOfficialMatch | null> => {
    try {
      const dbTrack = await prisma.powerplayMusicTrack.findUnique({ where: { id: safeId } });
      let title = options?.title?.trim() || dbTrack?.title || '';
      let artistName = options?.artistName?.trim() || dbTrack?.artistName || '';
      let durationSec =
        options?.durationMs && options.durationMs > 10000
          ? Math.round(options.durationMs / 1000)
          : dbTrack?.durationMs && dbTrack.durationMs > 10000
            ? Math.round(dbTrack.durationMs / 1000)
            : 0;

      if (!title) {
        const participant = await prisma.powerplayParticipant.findFirst({
          where: { musicTrackId: safeId },
          select: { musicTitle: true, musicArtist: true, musicDurationMs: true },
        });
        if (participant?.musicTitle) {
          title = participant.musicTitle;
          artistName = participant.musicArtist || artistName;
          if (!durationSec && participant.musicDurationMs) {
            durationSec = Math.round(participant.musicDurationMs / 1000);
          }
        }
      }

      if (!title) {
        const source = dbTrack?.source || (safeId.startsWith('it_') ? 'itunes' : 'deezer');
        const extId = dbTrack?.externalId || safeId.replace(/^(dz|it)_/, '');
        const upstream = await resolveFreshUpstreamPreview(safeId, source, extId, '');
        title = upstream.title || '';
        artistName = upstream.artistName || artistName;
        if (!durationSec && upstream.durationMs) {
          durationSec = Math.round(upstream.durationMs / 1000);
        }
      }

      if (!title) return null;

      const cleanTitle = title.replace(/[\r\n]+/g, ' ').trim();
      const cleanArtist = artistName.replace(/[\r\n]+/g, ' ').trim();
      const plainQuery = `${cleanArtist ? `${cleanArtist} ` : ''}${cleanTitle}`;
      const audioQuery = `${cleanArtist ? `${cleanArtist} - ` : ''}${cleanTitle} official audio`;
      const pythonCmd = (process.env.YTDLP_PYTHON || 'python').replace(/^["']|["']$/g, '');

      const runFlatSearch = async (searchSpec: string): Promise<string> => {
        try {
          const { stdout } = await execFileAsync(
            pythonCmd,
            ['-m', 'yt_dlp', '--flat-playlist', '--no-warnings', '--dump-json', searchSpec],
            {
              timeout: 16000,
              maxBuffer: 4 * 1024 * 1024,
              windowsHide: true,
            }
          );
          return stdout;
        } catch {
          return '';
        }
      };

      // Run BOTH plain query (catches "Official Lyric Video" & exact Indonesian/indie uploads!)
      // and "official audio" query (catches VEVO/Topic studio audio) in parallel, then merge & dedupe.
      const [plainOut, audioOut] = await Promise.all([
        runFlatSearch(`ytsearch6:${plainQuery}`),
        runFlatSearch(`ytsearch5:${audioQuery}`),
      ]);
      const stdout = `${plainOut}\n${audioOut}`;

      type FlatEntry = {
        id?: string;
        title?: string;
        channel?: string;
        uploader?: string;
        duration?: number;
      };

      const seenIds = new Set<string>();
      const entries: FlatEntry[] = [];
      for (const rawLine of stdout.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line.startsWith('{')) continue;
        try {
          const parsed = JSON.parse(line) as FlatEntry;
          if (parsed?.id && /^[a-zA-Z0-9_-]{11}$/.test(parsed.id) && !seenIds.has(parsed.id)) {
            seenIds.add(parsed.id);
            entries.push(parsed);
          }
        } catch {
          // ignore malformed line
        }
      }

      if (entries.length === 0) return null;

      const normArtist = normalizeLoose(cleanArtist);
      const titleLower = cleanTitle.toLowerCase();
      const coreTitleTokens = titleLower
        .replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ')
        .replace(/[^a-z0-9\u00c0-\u024f]+/gi, ' ')
        .trim()
        .split(/\s+/)
        .filter((w) => w.length >= 2);
      const badRx =
        /\b(cover|remix|slowed|sped\s?up|nightcore|karaoke|instrumental|8d|mashup|reaction|tutorial|piano|guitar|lofi|1\s?hour|compilation|playlist|live\s+at|live\s+in|concert|acoustic|bass\s?boosted|chipmunk|ai\s+cover)\b/i;

      const scored = entries
        .filter((e) => {
          const d = Number(e.duration || 0);
          return d === 0 || (d >= 45 && d <= 720);
        })
        .map((e, idx) => {
          const vTitle = (e.title || '').toLowerCase();
          const vChan = (e.channel || e.uploader || '').trim();
          const vChanLower = vChan.toLowerCase();
          const normChan = normalizeLoose(vChan);
          const vDur = Number(e.duration || 0);

          let score = 0;

          // Strict song-title match check so we NEVER pick a different song by the same artist!
          // (e.g. "Greet Tomorrow" only matches 1/2 tokens of "Endless Tomorrow" -> rejected!)
          if (coreTitleTokens.length > 0) {
            const matchedCount = coreTitleTokens.filter((tok) => vTitle.includes(tok)).length;
            const ratio = matchedCount / coreTitleTokens.length;
            if (ratio >= 0.99) score += 125;
            else if (ratio >= 0.75) score += 55;
            else if (ratio > 0) score -= 115;
            else score -= 220;
          }

          // Strong bonus for official artist channel, VEVO, or auto-generated YouTube "- Topic"
          const isTopic = vChanLower.endsWith('- topic') || vChanLower.endsWith('topic');
          const chanMatchesArtist =
            Boolean(normArtist) &&
            (normChan.includes(normArtist) ||
              normArtist.includes(normChan) ||
              (normArtist.length >= 4 && normChan.includes(normArtist.slice(0, 5))));

          if (chanMatchesArtist) score += 70;
          if (isTopic) score += 42;
          if (vChanLower.includes('vevo')) score += 45;

          // Exact duration match against Deezer studio track ensures original studio audio + perfect lyric sync!
          if (durationSec > 0 && vDur > 0) {
            const diff = Math.abs(vDur - durationSec);
            if (diff <= 5) score += 55;
            else if (diff <= 12) score += 35;
            else if (diff <= 25) score += 12;
            else if (diff > 60) score -= 50;
          }

          if (/\b(official\s*audio|\(audio\)|\[audio\])\b/i.test(vTitle)) score += 28;
          else if (/\b(official\s*lyric\s*video)\b/i.test(vTitle)) score += 25;
          else if (/\b(official\s*(music\s*)?video|mv)\b/i.test(vTitle)) score += 14;
          else if (/\b(lyrics|lirik)\b/i.test(vTitle)) score += 8;

          // Reject covers / remixes / slowed / live unless explicitly part of the requested song title
          const badMatch = vTitle.match(badRx);
          if (badMatch && !titleLower.includes(badMatch[0].toLowerCase())) {
            score -= 120;
          }
          if (/\b(cover|karaoke|instrumental|tutorial|piano|guitar)\b/i.test(vChanLower) && !titleLower.includes('cover')) {
            score -= 95;
          }

          score -= idx;
          return { entry: e, score };
        })
        .sort((a, b) => b.score - a.score);

      const best = scored[0]?.entry;
      if (!best?.id) return null;

      const fallbackIds = scored
        .slice(1, 4)
        .map((s) => s.entry.id!)
        .filter((id) => id !== best.id);

      const result: YoutubeOfficialMatch = {
        videoId: best.id,
        fallbackIds,
        title: best.title || cleanTitle,
        channel: best.channel || best.uploader || cleanArtist,
        durationSec: best.duration ? Math.round(best.duration) : durationSec || null,
      };

      try {
        fs.writeFileSync(cachePath, JSON.stringify(result), 'utf8');
      } catch {
        // ignore cache write failure
      }
      return result;
    } catch (err) {
      console.warn(`[PowerPlay Music] YouTube lookup failed for ${safeId}:`, (err as Error)?.message?.slice(0, 220));
      return null;
    } finally {
      inflightYoutubeLookups.delete(safeId);
    }
  })();

  inflightYoutubeLookups.set(safeId, task);
  return task;
}
