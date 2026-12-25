import { catalog, getCharacter } from '../catalog/store.js';
import { characterWeapon } from '../domain/character-weapon.js';
import { getCurrentLanguage, t } from '../ui/language.js';
import { characterConstellation, characterTalents } from '../domain/character-talents.js';
import { isPlayerUid, playerSummary } from '../domain/player-directory.js';

const REMOTE_API_BASE_URL = 'https://reshape-backend-api.onrender.com';
const LOCAL_API_BASE_URL = 'http://127.0.0.1:3000';
const LOCAL_LOOKUP_TIMEOUT_MS = 3000;
const LOCAL_RETRY_DELAY_MS = 30000;
let retryLocalLookupAt = 0;

export class EnkaApiError extends Error {
    constructor(message, status = 0) {
        super(message);
        this.name = 'EnkaApiError';
        this.status = status;
    }
}

export function normalizeUid(uid) {
    return String(uid ?? '').trim();
}

export function validateUid(uid) {
    if (!uid) return t('search.uidRequired');
    if (!isPlayerUid(uid)) return t('search.uidInvalid');
    return '';
}

export async function fetchPlayerProfile(uid) {
    return requestPlayerProfile(uid, {
        path: `/user/${encodeURIComponent(normalizeUid(uid))}`,
        method: 'GET',
    });
}

export async function refreshPlayerProfile(uid) {
    return requestPlayerProfile(uid, {
        path: `/user/${encodeURIComponent(normalizeUid(uid))}/refresh`,
        method: 'POST',
    });
}

export async function fetchPlayerSummary(uid, signal) {
    const cleanUid = normalizeUid(uid);
    const validationError = validateUid(cleanUid);
    if (validationError) throw new EnkaApiError(validationError, 400);
    const profilePath = `/user/${encodeURIComponent(cleanUid)}`;
    const data = await requestApi(`${profilePath}/summary`, { signal }, { fallbackPath: profilePath });
    if (!data.player?.nickname) throw new EnkaApiError(t('search.notFound'), 404);
    return playerSummary(cleanUid, data.player);
}

export async function fetchProfileArtifacts(uid, signal) {
    const data = await requestApi(`/user/${encodeURIComponent(uid)}/artifacts`, { signal, cache: 'no-cache' });
    if (!Array.isArray(data.artifacts)) throw new EnkaApiError(t('artifactRegistry.loadError'), 502);
    return data.artifacts;
}

export async function findPlayersByName(name, signal, { region, operator, rank } = {}) {
    const params = new URLSearchParams({ name });
    if (region) params.set('region', region);
    if (rank) {
        params.set('rank', rank);
        params.set('operator', operator);
    }
    const data = await requestApi(`/players/search?${params}`, { signal });
    if (!Array.isArray(data.players)) throw new EnkaApiError(t('search.nameUnavailable'), 503);
    const players = data.players
        .filter(profile => typeof profile.uid === 'string' && isPlayerUid(profile.uid) && profile.player?.nickname)
        .map(profile => playerSummary(profile.uid, profile.player));
    return { players, hasMore: data.hasMore === true };
}

async function requestPlayerProfile(uid, { path, method }) {
    const cleanUid = normalizeUid(uid);
    const validationError = validateUid(cleanUid);

    if (validationError) {
        throw new EnkaApiError(validationError, 400);
    }

    const data = await requestApi(path, { method }, { uid: cleanUid });
    const profile = normalizeEnkaProfile(cleanUid, data);
    if (!profile.player.nickname) throw new EnkaApiError(t('search.unavailable'), 404);
    return profile;
}

async function requestApi(path, options, { uid, fallbackPath } = {}) {
    const baseUrls = getApiBaseUrls();
    for (const baseUrl of baseUrls) {
        // Only public reads get a local deadline and a retry on gateway errors.
        const localLookup = baseUrl === LOCAL_API_BASE_URL && baseUrls.length > 1
            && (options.method ?? 'GET') === 'GET';
        if (localLookup && Date.now() < retryLocalLookupAt) continue;
        const requestOptions = localLookup ? withLocalTimeout(options) : options;
        let response;
        let data;

        try {
            ({ response, data } = await fetchApiJson(baseUrl, path, requestOptions));
            // Older Express deployments return their default 404 page for this route.
            if (fallbackPath && response.status === 404 && !data?.error) {
                ({ response, data } = await fetchApiJson(baseUrl, fallbackPath, requestOptions));
            }
        } catch (error) {
            if (options.signal?.aborted) throw error;
            if (localLookup) deferLocalLookups(error.name);
            continue;
        }

        if (localLookup && [502, 503, 504].includes(response.status)) {
            deferLocalLookups(response.status);
            continue;
        }

        if (response.status === 404 && !data?.error) {
            throw new EnkaApiError(t('search.routeUnavailable'), 503);
        }

        if (!response.ok || data?.error) {
            const apiError = new EnkaApiError(data?.error || t('search.genericError'), response.status);
            apiError.retryAfterSeconds = Number(data?.retryAfterSeconds) || Number(data?.profile?.cache?.cooldownSecondsRemaining) || 0;
            apiError.profile = uid && data?.profile ? normalizeEnkaProfile(uid, data.profile) : null;
            throw apiError;
        }

        if (!data) throw new EnkaApiError(t('search.genericError'), 502);
        return data;
    }

    throw new EnkaApiError(t('search.connectionError'));
}

function withLocalTimeout(options) {
    const timeout = AbortSignal.timeout(LOCAL_LOOKUP_TIMEOUT_MS);
    return { ...options, signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout };
}

function deferLocalLookups(reason) {
    retryLocalLookupAt = Date.now() + LOCAL_RETRY_DELAY_MS;
    console.warn(`API local no disponible (${reason}). Consultando perfiles en Render durante ${LOCAL_RETRY_DELAY_MS / 1000} s.`);
}

async function fetchApiJson(baseUrl, path, options) {
    const response = await fetch(`${baseUrl}${path}`, options);
    const data = await response.json().catch(() => null);
    options.signal?.throwIfAborted();
    return { response, data };
}

export function getApiBaseUrls() {
    const configuredBaseUrl = normalizeApiBaseUrl(globalThis.APP_CONFIG?.apiBaseUrl);
    if (configuredBaseUrl) return [configuredBaseUrl];

    if (isLocalFrontend()) {
        return [LOCAL_API_BASE_URL, REMOTE_API_BASE_URL];
    }

    return [REMOTE_API_BASE_URL];
}

function normalizeApiBaseUrl(baseUrl) {
    if (typeof baseUrl !== 'string') return '';
    return baseUrl.trim().replace(/\/+$/, '');
}

function isLocalFrontend() {
    const hostname = globalThis.location?.hostname || '';
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
}

export function normalizeEnkaProfile(uid, data) {
    return {
        uid,
        player: normalizePlayer(uid, data?.player),
        characters: Array.isArray(data?.characters)
            ? data.characters.map(normalizeCharacter).filter(Boolean)
            : [],
        cache: normalizeProfileCache(data?.cache),
    };
}

function normalizeProfileCache(cache = {}) {
    return {
        source: typeof cache.source === 'string' ? cache.source : '',
        createdAt: cache.createdAt ?? null,
        updatedAt: cache.updatedAt ?? null,
        lastEnkaRefreshAt: cache.lastEnkaRefreshAt ?? null,
        nextRefreshAt: cache.nextRefreshAt ?? null,
        cooldownSecondsRemaining: Number(cache.cooldownSecondsRemaining) || 0,
    };
}

function normalizePlayer(uid, player = {}) {
    return {
        ...player,
        uid,
        nickname: typeof player.nickname === 'string' ? player.nickname : '',
        level: Number(player.level) || 0,
    };
}

export function normalizeCharacter(character) {
    if (!character || character.avatarId == null) return null;

    const avatarId = Number(character.avatarId);
    if (!Number.isFinite(avatarId)) return null;

    return localizeCharacterProfile({
        ...character,
        avatarId,
        level: Number(character.propMap?.[4001]?.ival) || 0,
        propMap: character.propMap || {},
        fightPropMap: character.fightPropMap || {},
        equipList: Array.isArray(character.equipList) ? character.equipList : [],
    });
}

export function localizeCharacterProfile(character) {
    const avatarId = Number(character?.avatarId);
    const metadata = getCharacter(avatarId, getCurrentLanguage(), character.skillDepotId);
    const element = metadata.elemento;

    return {
        ...character,
        avatarId,
        name: metadata.nombre,
        constellation: characterConstellation(character),
        talents: characterTalents(character, metadata.talents),
        equippedWeapon: characterWeapon(character, catalog.generated.weapons, catalog.generated.localizations, getCurrentLanguage(), catalog.generated.weaponCurves),
        element,
        builds: metadata.builds,
        metadataAvailable: metadata.metadataAvailable,
        buildStatus: metadata.buildStatus,
        assets: {
            profileIcon: metadata.assets.profileIcon || './assets/character-placeholder.svg',
            banner: metadata.assets.banner || './assets/character-placeholder.svg',
            elementIcon: element ? `./assets/elements/${element.toLowerCase()}.webp` : '',
        },
    };
}
