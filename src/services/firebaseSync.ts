import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ContinueWatchingItem,
  InstalledAddon,
  LibraryItem,
  NuvioCollection,
  NuvioProfile,
  NuvioSettingsState,
  ProfileWatchStats,
} from '../types/nuvio';
import { db, handleFirestoreError, OperationType } from './firebase';

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    Object.entries(value as Record<string, unknown>).forEach(([k, v]) => {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    });
    return out as T;
  }
  return value;
}

export function toSafeDocId(rawId: string): string {
  const base = rawId.replace(/[^a-zA-Z0-9_-]/g, '_');
  if (base === rawId && base.length >= 1 && base.length <= 128) {
    return base;
  }
  let hash = 2166136261;
  for (let i = 0; i < rawId.length; i++) {
    hash ^= rawId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = `_${(hash >>> 0).toString(36)}`;
  const trimmed = (base || 'doc').slice(0, 120 - suffix.length);
  return `${trimmed}${suffix}`;
}

export function toProfileScopedDocId(profileId: number, itemId: string): string {
  return toSafeDocId(`p${profileId}__${itemId}`);
}

export function toProfileStateDocId(profileId: number): string {
  return `p_${Math.max(1, Math.floor(profileId))}`;
}

function clampString(value: string | undefined | null, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

function compactSettingsForCloud(settings: NuvioSettingsState): Record<string, unknown> {
  return stripUndefinedDeep({
    themeId: 'crimson',
    amoledEnabled: false,
    customThemeColor: '#E52338',
    navBarStyle: 'expanded',
    navBarGlowEnabled: true,
    posterCardStyle: settings.posterCardStyle,
    showRatingsOnPosters: settings.showRatingsOnPosters,
    showLibraryBadge: settings.showLibraryBadge,
    showResumePromptOnLaunch: settings.showResumePromptOnLaunch,
    player: settings.player,
    integrations: settings.integrations,
  });
}

function sanitizeProfilesForCloud(profiles: NuvioProfile[]): NuvioProfile[] {
  return profiles.slice(0, 8).map((p) => {
    const rawAvatar = typeof p.avatarUrl === 'string' ? p.avatarUrl.trim() : '';
    const safeAvatar =
      rawAvatar && rawAvatar.length <= 500 && (rawAvatar.startsWith('preset:') || rawAvatar.startsWith('https://'))
        ? rawAvatar
        : undefined;

    return stripUndefinedDeep({
      id: p.id,
      name: (p.name || 'Perfil').slice(0, 60),
      initials: (p.initials || 'P').slice(0, 4),
      avatarColorHex: (p.avatarColorHex || '#E52338').slice(0, 24),
      avatarUrl: safeAvatar,
      themeId: 'crimson' as const,
      isKids: p.isKids ? true : undefined,
      pin: p.pin ? p.pin.slice(0, 4) : undefined,
      tag: p.tag ? p.tag.slice(0, 80) : undefined,
    });
  });
}

export interface LocalAccountSnapshot {
  profiles: NuvioProfile[];
  activeProfileId: number;
  settings: NuvioSettingsState;
  libraryByProfile: Record<string, LibraryItem[]>;
  continueWatchingByProfile: Record<string, ContinueWatchingItem[]>;
  watchedIdsByProfile: Record<string, string[]>;
  searchHistoryByProfile: Record<string, string[]>;
  watchStatsByProfile?: Record<string, ProfileWatchStats>;
  addons: InstalledAddon[];
  collections: NuvioCollection[];
}

export interface CloudAccountHydration {
  profiles: NuvioProfile[];
  activeProfileId: number;
  settingsPatch: Partial<NuvioSettingsState>;
  libraryByProfile: Record<string, LibraryItem[]>;
  continueWatchingByProfile: Record<string, ContinueWatchingItem[]>;
  watchedIdsByProfile: Record<string, string[]>;
  searchHistoryByProfile: Record<string, string[]>;
  watchStatsByProfile: Record<string, ProfileWatchStats>;
  addons: InstalledAddon[];
  collections: NuvioCollection[];
  isNewAccount: boolean;
}

interface CloudLibraryDoc extends LibraryItem {
  profileId?: number;
}

interface CloudContinueWatchingDoc extends ContinueWatchingItem {
  profileId?: number;
}

interface CloudProfileStateDoc {
  ownerId: string;
  profileId: number;
  watchedIds: string[];
  searchHistory: string[];
  watchTimeSeconds?: number;
  genreWatchSeconds?: Record<string, number>;
}

function sanitizeWatchStats(stats?: ProfileWatchStats): {
  watchTimeSeconds: number;
  genreWatchSeconds: Record<string, number>;
} {
  const rawTotal = Number(stats?.totalSeconds ?? 0);
  const watchTimeSeconds =
    Number.isFinite(rawTotal) && rawTotal > 0 ? Math.min(500000000, Math.round(rawTotal)) : 0;

  const entries = Object.entries(stats?.byGenre ?? {})
    .map(([k, v]) => [String(k).trim().slice(0, 48), Math.round(Number(v))] as const)
    .filter(([k, v]) => Boolean(k) && Number.isFinite(v) && v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 25);

  const genreWatchSeconds: Record<string, number> = {};
  for (const [k, v] of entries) {
    genreWatchSeconds[k] = Math.min(500000000, v);
  }
  return { watchTimeSeconds, genreWatchSeconds };
}

function buildLibraryPayload(
  uid: string,
  profileId: number,
  item: LibraryItem,
  includeCreatedAt: boolean,
) {
  const payload: Record<string, unknown> = {
    ownerId: uid,
    profileId,
    metaId: item.metaId.slice(0, 128),
    type: item.type === 'movie' ? 'movie' : 'series',
    name: (item.name || 'Anime').slice(0, 200),
    year: (item.year || '').slice(0, 16),
    genres: (item.genres ?? []).slice(0, 15).map((g) => String(g).slice(0, 40)),
    status: item.status,
    addedAt: Number(item.addedAt || Date.now()),
    updatedAt: serverTimestamp(),
  };
  const poster = clampString(item.poster, 500);
  const bg = clampString(item.background, 500);
  if (poster) payload.poster = poster;
  if (bg) payload.background = bg;
  if (typeof item.imdbRating === 'number' && Number.isFinite(item.imdbRating)) {
    payload.imdbRating = item.imdbRating;
  }
  if (includeCreatedAt) payload.createdAt = serverTimestamp();
  return payload;
}

function buildContinueWatchingPayload(
  uid: string,
  profileId: number,
  entry: ContinueWatchingItem,
  includeCreatedAt: boolean,
) {
  const payload: Record<string, unknown> = {
    ownerId: uid,
    profileId,
    id: entry.id.slice(0, 128),
    metaId: entry.metaId.slice(0, 128),
    type: entry.type === 'movie' ? 'movie' : 'series',
    name: (entry.name || 'Anime').slice(0, 200),
    positionSeconds: Number(entry.positionSeconds || 0),
    durationSeconds: Number(entry.durationSeconds || 1),
    lastUpdated: Number(entry.lastUpdated || Date.now()),
    updatedAt: serverTimestamp(),
  };
  const poster = clampString(entry.poster, 500);
  const bg = clampString(entry.background, 500);
  const epTitle = clampString(entry.episodeTitle, 200);
  const provider = clampString(entry.providerName, 120);
  if (poster) payload.poster = poster;
  if (bg) payload.background = bg;
  if (typeof entry.seasonNumber === 'number') payload.seasonNumber = entry.seasonNumber;
  if (typeof entry.episodeNumber === 'number') payload.episodeNumber = entry.episodeNumber;
  if (epTitle) payload.episodeTitle = epTitle;
  if (provider) payload.providerName = provider;
  if (includeCreatedAt) payload.createdAt = serverTimestamp();
  return payload;
}

function buildProfileStatePayload(
  uid: string,
  profileId: number,
  watchedIds: string[],
  searchHistory: string[],
  includeCreatedAt: boolean,
  watchStats?: ProfileWatchStats,
) {
  const safeStats = sanitizeWatchStats(watchStats);
  const payload: Record<string, unknown> = {
    ownerId: uid,
    profileId,
    watchedIds: watchedIds.slice(0, 1000).map((s) => String(s).slice(0, 120)),
    searchHistory: searchHistory.slice(0, 15).map((s) => String(s).slice(0, 80)),
    watchTimeSeconds: safeStats.watchTimeSeconds,
    genreWatchSeconds: safeStats.genreWatchSeconds,
    updatedAt: serverTimestamp(),
  };
  if (includeCreatedAt) payload.createdAt = serverTimestamp();
  return payload;
}

function buildAddonPayload(uid: string, addon: InstalledAddon, includeCreatedAt: boolean) {
  const payload: Record<string, unknown> = {
    ownerId: uid,
    id: addon.id.slice(0, 128),
    url: addon.url.slice(0, 500),
    enabled: Boolean(addon.enabled),
    installedAt: Number(addon.installedAt || Date.now()),
    manifest: stripUndefinedDeep({
      id: addon.manifest.id,
      name: addon.manifest.name,
      version: addon.manifest.version,
      description: clampString(addon.manifest.description, 400),
      resources: addon.manifest.resources,
      types: addon.manifest.types,
      catalogs: addon.manifest.catalogs?.slice(0, 20),
      idPrefixes: addon.manifest.idPrefixes?.slice(0, 20),
    }),
    updatedAt: serverTimestamp(),
  };
  if (typeof addon.isBuiltIn === 'boolean') {
    payload.isBuiltIn = addon.isBuiltIn;
  }
  if (includeCreatedAt) payload.createdAt = serverTimestamp();
  return payload;
}

function buildCollectionPayload(
  uid: string,
  col: NuvioCollection,
  includeCreatedAt: boolean,
) {
  const payload: Record<string, unknown> = {
    ownerId: uid,
    id: col.id.slice(0, 128),
    title: (col.title || 'Coleção').slice(0, 120),
    pinAboveCatalogs: Boolean(col.pinAboveCatalogs),
    showAllTab: Boolean(col.showAllTab),
    folders: stripUndefinedDeep((col.folders ?? []).slice(0, 50)),
    createdAtMs: Number(col.createdAt || Date.now()),
    updatedAt: serverTimestamp(),
  };
  const desc = clampString(col.description, 400);
  if (desc) payload.description = desc;
  if (includeCreatedAt) payload.createdAt = serverTimestamp();
  return payload;
}

export async function bootstrapOrLoadCloudAccount(
  user: User,
  local: LocalAccountSnapshot,
): Promise<CloudAccountHydration> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  let userSnap;
  try {
    userSnap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  if (!userSnap.exists()) {
    const cleanProfiles = sanitizeProfilesForCloud(local.profiles);
    const activeKey = String(local.activeProfileId);
    const rootWatched = local.watchedIdsByProfile[activeKey] ?? [];
    const rootSearch = local.searchHistoryByProfile[activeKey] ?? [];

    const rootPayload: Record<string, unknown> = {
      uid,
      displayName: (user.displayName || user.email || 'Usuário Animix').slice(0, 120),
      email: (user.email || 'usuario@animix.app').slice(0, 200),
      activeProfileId: local.activeProfileId,
      profiles: cleanProfiles,
      settings: compactSettingsForCloud(local.settings),
      searchHistory: rootSearch.slice(0, 15).map((s) => String(s).slice(0, 80)),
      watchedIds: rootWatched.slice(0, 1000).map((s) => String(s).slice(0, 120)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const photo = clampString(user.photoURL, 500);
    if (photo) rootPayload.photoUrl = photo;

    try {
      await setDoc(userRef, rootPayload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }

    const stateProfileIds = Array.from(
      new Set([
        ...cleanProfiles.map((p) => p.id),
        ...Object.keys(local.watchedIdsByProfile).map(Number),
        ...Object.keys(local.searchHistoryByProfile).map(Number),
      ]),
    ).filter((id) => Number.isFinite(id) && id >= 1);

    const libraryWrites = Object.entries(local.libraryByProfile).flatMap(([pidStr, list]) => {
      const pid = Number(pidStr);
      if (!Number.isFinite(pid) || pid < 1) return [];
      return list.slice(0, 100).map(async (item) => {
        const docId = toProfileScopedDocId(pid, item.metaId);
        const p = `users/${uid}/library/${docId}`;
        try {
          await setDoc(
            doc(db, 'users', uid, 'library', docId),
            buildLibraryPayload(uid, pid, item, true),
          );
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, p);
        }
      });
    });

    const cwWrites = Object.entries(local.continueWatchingByProfile).flatMap(([pidStr, list]) => {
      const pid = Number(pidStr);
      if (!Number.isFinite(pid) || pid < 1) return [];
      return list.slice(0, 25).map(async (cw) => {
        const docId = toProfileScopedDocId(pid, cw.metaId);
        const p = `users/${uid}/continueWatching/${docId}`;
        try {
          await setDoc(
            doc(db, 'users', uid, 'continueWatching', docId),
            buildContinueWatchingPayload(uid, pid, cw, true),
          );
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, p);
        }
      });
    });

    const profileStateWrites = stateProfileIds.slice(0, 8).map(async (pid) => {
      const key = String(pid);
      const docId = toProfileStateDocId(pid);
      const p = `users/${uid}/profileStates/${docId}`;
      try {
        await setDoc(
          doc(db, 'users', uid, 'profileStates', docId),
          buildProfileStatePayload(
            uid,
            pid,
            local.watchedIdsByProfile[key] ?? [],
            local.searchHistoryByProfile[key] ?? [],
            true,
            local.watchStatsByProfile?.[key],
          ),
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, p);
      }
    });

    await Promise.all([
      ...profileStateWrites,
      ...libraryWrites,
      ...cwWrites,
      ...local.addons.slice(0, 25).map(async (addon) => {
        const docId = toSafeDocId(addon.id);
        const p = `users/${uid}/addons/${docId}`;
        try {
          await setDoc(doc(db, 'users', uid, 'addons', docId), buildAddonPayload(uid, addon, true));
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, p);
        }
      }),
      ...local.collections.slice(0, 25).map(async (col) => {
        const docId = toSafeDocId(col.id);
        const p = `users/${uid}/collections/${docId}`;
        try {
          await setDoc(
            doc(db, 'users', uid, 'collections', docId),
            buildCollectionPayload(uid, col, true),
          );
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, p);
        }
      }),
    ]);

    return {
      profiles: cleanProfiles,
      activeProfileId: local.activeProfileId,
      settingsPatch: local.settings,
      libraryByProfile: local.libraryByProfile,
      continueWatchingByProfile: local.continueWatchingByProfile,
      watchedIdsByProfile: local.watchedIdsByProfile,
      searchHistoryByProfile: local.searchHistoryByProfile,
      watchStatsByProfile: local.watchStatsByProfile ?? {},
      addons: local.addons,
      collections: local.collections,
      isNewAccount: true,
    };
  }

  // Conta já existe na nuvem: carrega dados sincronizados separados por subperfil
  const rootData = userSnap.data() as Record<string, unknown>;
  const hydratedProfiles =
    Array.isArray(rootData.profiles) && rootData.profiles.length > 0
      ? (rootData.profiles as NuvioProfile[])
      : local.profiles;
  const hydratedActiveProfileId =
    typeof rootData.activeProfileId === 'number'
      ? rootData.activeProfileId
      : hydratedProfiles[0]?.id ?? local.activeProfileId;

  const loadSubBounded = async <T>(subName: string, maxDocs = 200): Promise<T[]> => {
    const subPath = `users/${uid}/${subName}`;
    try {
      const snap = await getDocs(
        query(collection(db, 'users', uid, subName), where('ownerId', '==', uid), limit(maxDocs)),
      );
      return snap.docs.map((d) => d.data() as T);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, subPath);
    }
  };

  const [cloudProfileStates, cloudLib, cloudCw, cloudAddons, cloudCols] = await Promise.all([
    loadSubBounded<CloudProfileStateDoc>('profileStates', 20),
    loadSubBounded<CloudLibraryDoc>('library', 300),
    loadSubBounded<CloudContinueWatchingDoc>('continueWatching', 200),
    loadSubBounded<InstalledAddon>('addons', 40),
    loadSubBounded<NuvioCollection & { createdAtMs?: number }>('collections', 40),
  ]);

  const libraryByProfile: Record<string, LibraryItem[]> = {};
  cloudLib.forEach((docItem) => {
    const pid =
      typeof docItem.profileId === 'number' ? docItem.profileId : hydratedActiveProfileId;
    const key = String(pid);
    if (!libraryByProfile[key]) libraryByProfile[key] = [];
    const { profileId: _omit, ...cleanItem } = docItem;
    void _omit;
    libraryByProfile[key].push(cleanItem);
  });
  Object.values(libraryByProfile).forEach((list) =>
    list.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0)),
  );

  const continueWatchingByProfile: Record<string, ContinueWatchingItem[]> = {};
  cloudCw.forEach((docItem) => {
    const pid =
      typeof docItem.profileId === 'number' ? docItem.profileId : hydratedActiveProfileId;
    const key = String(pid);
    if (!continueWatchingByProfile[key]) continueWatchingByProfile[key] = [];
    const { profileId: _omit, ...cleanCw } = docItem;
    void _omit;
    continueWatchingByProfile[key].push(cleanCw);
  });
  Object.values(continueWatchingByProfile).forEach((list) =>
    list.sort((a, b) => (b.lastUpdated || 0) - (a.lastUpdated || 0)),
  );

  const watchedIdsByProfile: Record<string, string[]> = {};
  const searchHistoryByProfile: Record<string, string[]> = {};
  const watchStatsByProfile: Record<string, ProfileWatchStats> = {};
  cloudProfileStates.forEach((st) => {
    if (typeof st.profileId !== 'number') return;
    const key = String(st.profileId);
    watchedIdsByProfile[key] = Array.isArray(st.watchedIds) ? st.watchedIds : [];
    searchHistoryByProfile[key] = Array.isArray(st.searchHistory) ? st.searchHistory : [];
    const safeStats = sanitizeWatchStats({
      totalSeconds: Number(st.watchTimeSeconds ?? 0),
      byGenre:
        st.genreWatchSeconds && typeof st.genreWatchSeconds === 'object'
          ? st.genreWatchSeconds
          : {},
    });
    watchStatsByProfile[key] = {
      totalSeconds: safeStats.watchTimeSeconds,
      byGenre: safeStats.genreWatchSeconds,
    };
  });

  // Migração transparente de contas antigas que só tinham watchedIds/searchHistory na raiz
  const activeKey = String(hydratedActiveProfileId);
  if (!(activeKey in watchedIdsByProfile)) {
    watchedIdsByProfile[activeKey] = Array.isArray(rootData.watchedIds)
      ? (rootData.watchedIds as string[])
      : [];
  }
  if (!(activeKey in searchHistoryByProfile)) {
    searchHistoryByProfile[activeKey] = Array.isArray(rootData.searchHistory)
      ? (rootData.searchHistory as string[])
      : [];
  }

  const mappedCols: NuvioCollection[] = cloudCols.map((c) => ({
    id: c.id,
    title: c.title,
    description: c.description,
    pinAboveCatalogs: Boolean(c.pinAboveCatalogs),
    showAllTab: Boolean(c.showAllTab),
    createdAt: Number(c.createdAtMs || Date.now()),
    folders: Array.isArray(c.folders) ? c.folders : [],
  }));

  return {
    profiles: hydratedProfiles,
    activeProfileId: hydratedActiveProfileId,
    settingsPatch:
      rootData.settings && typeof rootData.settings === 'object'
        ? (rootData.settings as Partial<NuvioSettingsState>)
        : {},
    libraryByProfile,
    continueWatchingByProfile,
    watchedIdsByProfile,
    searchHistoryByProfile,
    watchStatsByProfile,
    addons: cloudAddons,
    collections: mappedCols,
    isNewAccount: false,
  };
}

export async function syncRootFieldsToCloud(
  uid: string,
  patch: {
    profiles?: NuvioProfile[];
    activeProfileId?: number;
    settings?: NuvioSettingsState;
    searchHistory?: string[];
    watchedIds?: string[];
  },
): Promise<void> {
  const path = `users/${uid}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.profiles) payload.profiles = sanitizeProfilesForCloud(patch.profiles);
  if (typeof patch.activeProfileId === 'number') payload.activeProfileId = patch.activeProfileId;
  if (patch.settings) payload.settings = compactSettingsForCloud(patch.settings);
  if (patch.searchHistory) {
    payload.searchHistory = patch.searchHistory.slice(0, 15).map((s) => String(s).slice(0, 80));
  }
  if (patch.watchedIds) {
    payload.watchedIds = patch.watchedIds.slice(0, 1000).map((s) => String(s).slice(0, 120));
  }

  try {
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function syncProfileStateUpsert(
  uid: string,
  profileId: number,
  state: { watchedIds: string[]; searchHistory: string[]; watchStats?: ProfileWatchStats },
): Promise<void> {
  const docId = toProfileStateDocId(profileId);
  const path = `users/${uid}/profileStates/${docId}`;
  const ref = doc(db, 'users', uid, 'profileStates', docId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const payload = buildProfileStatePayload(
        uid,
        profileId,
        state.watchedIds,
        state.searchHistory,
        false,
        state.watchStats,
      );
      delete payload.ownerId;
      delete payload.profileId;
      await updateDoc(ref, payload);
    } else {
      await setDoc(
        ref,
        buildProfileStatePayload(
          uid,
          profileId,
          state.watchedIds,
          state.searchHistory,
          true,
          state.watchStats,
        ),
      );
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncLibraryUpsert(
  uid: string,
  profileId: number,
  item: LibraryItem,
): Promise<void> {
  const docId = toProfileScopedDocId(profileId, item.metaId);
  const path = `users/${uid}/library/${docId}`;
  const ref = doc(db, 'users', uid, 'library', docId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const payload = buildLibraryPayload(uid, profileId, item, false);
      delete payload.ownerId;
      delete payload.profileId;
      delete payload.metaId;
      delete payload.type;
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, buildLibraryPayload(uid, profileId, item, true));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncLibraryDelete(
  uid: string,
  profileId: number,
  metaId: string,
): Promise<void> {
  const scopedDocId = toProfileScopedDocId(profileId, metaId);
  const path = `users/${uid}/library/${scopedDocId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'library', scopedDocId));
    // Limpa também eventual documento legado sem prefixo de perfil
    const legacyId = toSafeDocId(metaId);
    if (legacyId !== scopedDocId) {
      await deleteDoc(doc(db, 'users', uid, 'library', legacyId)).catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function syncContinueWatchingUpsert(
  uid: string,
  profileId: number,
  entry: ContinueWatchingItem,
): Promise<void> {
  const docId = toProfileScopedDocId(profileId, entry.metaId);
  const path = `users/${uid}/continueWatching/${docId}`;
  const ref = doc(db, 'users', uid, 'continueWatching', docId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const payload = buildContinueWatchingPayload(uid, profileId, entry, false);
      delete payload.ownerId;
      delete payload.profileId;
      delete payload.id;
      delete payload.metaId;
      delete payload.type;
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, buildContinueWatchingPayload(uid, profileId, entry, true));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncContinueWatchingDelete(
  uid: string,
  profileId: number,
  metaId: string,
): Promise<void> {
  const scopedDocId = toProfileScopedDocId(profileId, metaId);
  const path = `users/${uid}/continueWatching/${scopedDocId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'continueWatching', scopedDocId));
    const legacyId = toSafeDocId(metaId);
    if (legacyId !== scopedDocId) {
      await deleteDoc(doc(db, 'users', uid, 'continueWatching', legacyId)).catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteSubprofileCloudData(
  uid: string,
  profileId: number,
  libraryMetaIds: string[],
  cwMetaIds: string[],
): Promise<void> {
  const stateDocId = toProfileStateDocId(profileId);
  await Promise.allSettled([
    deleteDoc(doc(db, 'users', uid, 'profileStates', stateDocId)),
    ...libraryMetaIds.map((metaId) =>
      deleteDoc(doc(db, 'users', uid, 'library', toProfileScopedDocId(profileId, metaId))),
    ),
    ...cwMetaIds.map((metaId) =>
      deleteDoc(doc(db, 'users', uid, 'continueWatching', toProfileScopedDocId(profileId, metaId))),
    ),
  ]);
}

export async function syncAddonUpsert(uid: string, addon: InstalledAddon): Promise<void> {
  const docId = toSafeDocId(addon.id);
  const path = `users/${uid}/addons/${docId}`;
  const ref = doc(db, 'users', uid, 'addons', docId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const payload = buildAddonPayload(uid, addon, false);
      delete payload.ownerId;
      delete payload.id;
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, buildAddonPayload(uid, addon, true));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncAddonDelete(uid: string, addonId: string): Promise<void> {
  const docId = toSafeDocId(addonId);
  const path = `users/${uid}/addons/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'addons', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function syncCollectionUpsert(
  uid: string,
  collectionItem: NuvioCollection,
): Promise<void> {
  const docId = toSafeDocId(collectionItem.id);
  const path = `users/${uid}/collections/${docId}`;
  const ref = doc(db, 'users', uid, 'collections', docId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const payload = buildCollectionPayload(uid, collectionItem, false);
      delete payload.ownerId;
      delete payload.id;
      delete payload.createdAtMs;
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, buildCollectionPayload(uid, collectionItem, true));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncCollectionDelete(uid: string, collectionId: string): Promise<void> {
  const docId = toSafeDocId(collectionId);
  const path = `users/${uid}/collections/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'collections', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
