import type { Track } from '../types';

export interface AlbumGroup {
  key: string;
  name: string;
  artist: string;
  artworkUri?: string;
  tracks: Track[];
}

export interface ArtistGroup {
  key: string;
  name: string;
  trackCount: number;
  albumCount: number;
  artworkUri?: string;
  tracks: Track[];
}

export function groupAlbums(tracks: Track[]): AlbumGroup[] {
  const map = new Map<string, AlbumGroup>();
  for (const track of tracks) {
    const albumName = track.album || '未知专辑';
    const key = `${albumName}__${track.artist}`;
    const existing = map.get(key);
    if (existing) {
      existing.tracks.push(track);
      if (!existing.artworkUri && track.artworkUri) {
        existing.artworkUri = track.artworkUri;
      }
    } else {
      map.set(key, {
        key,
        name: albumName,
        artist: track.artist,
        artworkUri: track.artworkUri,
        tracks: [track],
      });
    }
  }
  const groups = Array.from(map.values());
  for (const group of groups) {
    group.tracks.sort(
      (a, b) => (a.trackNumber ?? 0) - (b.trackNumber ?? 0),
    );
  }
  return groups.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
}

export function groupArtists(tracks: Track[]): ArtistGroup[] {
  const map = new Map<string, ArtistGroup>();
  for (const track of tracks) {
    const artistName = track.artist || '未知歌手';
    const existing = map.get(artistName);
    if (existing) {
      existing.tracks.push(track);
      existing.albumCount = new Set(
        existing.tracks.map(item => item.album || '未知专辑'),
      ).size;
      if (!existing.artworkUri && track.artworkUri) {
        existing.artworkUri = track.artworkUri;
      }
    } else {
      map.set(artistName, {
        key: artistName,
        name: artistName,
        trackCount: 1,
        albumCount: 1,
        artworkUri: track.artworkUri,
        tracks: [track],
      });
    }
  }
  const groups = Array.from(map.values());
  for (const group of groups) {
    group.trackCount = group.tracks.length;
    group.albumCount = new Set(
      group.tracks.map(item => item.album || '未知专辑'),
    ).size;
  }
  return groups.sort((a, b) => b.trackCount - a.trackCount);
}
