import { syncCharacterTheme } from './theme.js';
import {
    setCurrentPlayer,
    setCurrentPlayerId,
    favorites,
    characters,
    currentSelectedChar,
    currentPlayerId,
    setCharacters,
    setCurrentSelectedChar
} from '../state.js';
import { fetchPlayerProfile, localizeCharacterProfile, normalizeUid, refreshPlayerProfile, validateUid } from '../api/enka-client.js';
import { catalog } from '../catalog/store.js';
import { linkedCharacterId } from '../domain/character-link.js';
import { hideLoading, showLoading } from './loading.js';
import { requestSectionNavigationSync } from './navigation.js';
import { showCharacter } from './character.js';
import { onLanguageChange, t } from './language.js';
import { renderPlayerCard, renderPlayerStats, renderLastUpdated } from './player-card.js';
import { initCharacterGrids, renderCharacterGrids, syncCharacterGridSelection } from './character-grid.js';

const PROFILE_UID_PARAM = 'uid';
const PROFILE_CHARACTER_PARAM = 'char';
let searchRevision = 0;
let isSearchBusy = false;
let refreshCooldownTimer = null;
let refreshCooldownSeconds = 0;
let isRefreshBusy = false;

// inicia los eventos relevantes de search
export function initSearchEvents() {
    initCharacterGrids(selectCharacterFromGrid);
    document.getElementById('btn-search').addEventListener('click', () => searchPlayer());
    document.getElementById('refresh-profile-btn').addEventListener('click', refreshCurrentProfile);
    window.addEventListener('popstate', () => loadProfileFromUrl({ resetEmpty: true }));
    onLanguageChange(refreshVisibleProfileLanguage);
    renderRefreshButton();
    loadProfileFromUrl();
}

function setSearchError(message = '') {
    document.getElementById('search-error').innerText = message;
}

function setSearchBusy(isBusy) {
    isSearchBusy = isBusy;
    const input = document.getElementById('player-id');
    const button = document.getElementById('btn-search');

    input.disabled = isBusy;
    button.disabled = isBusy;
    button.innerText = isBusy ? t('controls.searching') : t('controls.search');
}

// busca a un jugador y crea en el HTML los elementos necesarios
export async function searchPlayer(options = {}) {
    if (typeof Event !== 'undefined' && options instanceof Event) options = {};

    const {
        uid: requestedUid = null,
        characterReference = '',
        updateUrl = true,
        replaceUrl = false,
        loadingTitle = t('search.loadingSearch'),
    } = options;

    const input = document.getElementById('player-id');
    const uid = normalizeUid(requestedUid ?? input.value);
    input.value = uid;
    setSearchError('');

    const validationError = validateUid(uid);
    if (validationError) {
        setSearchError(validationError);
        return;
    }

    const revision = ++searchRevision;
    let profile;
    setSearchBusy(true);

    try {
        showLoading({ title: loadingTitle });
        profile = await fetchPlayerProfile(uid);
    } catch (error) {
        if (revision === searchRevision) setSearchError(error.message || t('search.genericError'));
        return;
    } finally {
        if (revision === searchRevision) {
            hideLoading();
            setSearchBusy(false);
        }
    }

    if (revision !== searchRevision) return;
    const characterId = applyProfile(profile, { characterReference });
    if (updateUrl) setProfileUrl(profile.uid, { replace: replaceUrl, characterId });
    else if (characterReference && !characterId) clearCharacterUrl();
}

async function refreshCurrentProfile() {
    const uid = normalizeUid(currentPlayerId || document.getElementById('player-id').value);
    if (!uid || isRefreshBusy || refreshCooldownSeconds > 0) return;

    const revision = searchRevision;
    isRefreshBusy = true;
    setSearchError('');
    renderRefreshButton();

    try {
        showLoading({ title: t('search.loadingRefresh') });
        const profile = await refreshPlayerProfile(uid);
        if (revision === searchRevision) applyProfile(profile, { keepSelectedCharacter: true });
    } catch (error) {
        if (revision !== searchRevision) return;
        if (error.profile) {
            applyProfile(error.profile, { keepSelectedCharacter: true });
        }

        if (error.status === 429) {
            const seconds = error.retryAfterSeconds || error.profile?.cache?.cooldownSecondsRemaining || 60;
            setRefreshCooldown(seconds);
            setSearchError(t('search.cooldownError', { seconds }));
            return;
        }

        setSearchError(error.message || t('search.genericError'));
    } finally {
        if (revision === searchRevision) hideLoading();
        isRefreshBusy = false;
        renderRefreshButton();
    }
}

function applyProfile(profile, { characterReference = '', keepSelectedCharacter = false } = {}) {
    const reference = keepSelectedCharacter ? currentSelectedChar?.avatarId : characterReference;
    const characterId = linkedCharacterId(catalog, profile.characters, reference);
    setCurrentPlayerId(profile.uid);
    setCurrentPlayer(profile.player);
    setCharacters(profile.characters);
    setRefreshCooldown(profile.cache?.cooldownSecondsRemaining ?? 0);

    document.getElementById('header-section').classList.add('minimized');
    document.getElementById('player-info-bar').style.display = 'flex';
    renderPlayerCard(profile.player, profile.cache);

    const isFav = favorites.find(f => f.id === profile.uid);
    document.getElementById('fav-toggle').classList.toggle('active', !!isFav);

    document.getElementById('results-area').style.display = 'block';
    renderCharacterGrids(profile.characters);
    displayProfileCharacter(characterId, !keepSelectedCharacter);
    if (keepSelectedCharacter && reference && !characterId) clearCharacterUrl();
    return characterId;
}

function displayProfileCharacter(id, shouldScroll = true) {
    if (id) {
        showCharacter(id, shouldScroll);
        return;
    }
    document.getElementById('character-detail').style.display = 'none';
    setCurrentSelectedChar(null);
    syncCharacterGridSelection();
    syncCharacterTheme();
    requestSectionNavigationSync();
}

function selectCharacterFromGrid(id, shouldScroll) {
    if (!currentPlayerId || !characters.some(character => character.avatarId === id)) return;
    if (id !== currentSelectedChar?.avatarId) setProfileUrl(currentPlayerId, { characterId: id });
    else if (!shouldScroll) return;

    const top = window.scrollY;
    showCharacter(id, shouldScroll);
    if (!shouldScroll) window.scrollTo({ top, behavior: 'instant' });
}

function refreshVisibleProfileLanguage() {
    renderPlayerStats();
    renderLastUpdated();
    setSearchBusy(isSearchBusy);
    renderRefreshButton();

    const resultsArea = document.getElementById('results-area');
    if (!resultsArea || getComputedStyle(resultsArea).display === 'none') return;

    const localizedCharacters = characters.map(localizeCharacterProfile);
    const selectedCharacterId = currentSelectedChar?.avatarId ?? null;

    setCharacters(localizedCharacters);
    renderCharacterGrids(localizedCharacters);

    if (selectedCharacterId) {
        showCharacter(selectedCharacterId, false);
    }

    requestSectionNavigationSync();
}

function setRefreshCooldown(seconds) {
    refreshCooldownSeconds = Math.max(0, Math.ceil(Number(seconds) || 0));
    renderRefreshButton();
    startRefreshCooldownTimer();
}

function startRefreshCooldownTimer() {
    if (refreshCooldownTimer) {
        clearInterval(refreshCooldownTimer);
        refreshCooldownTimer = null;
    }

    if (refreshCooldownSeconds <= 0) return;

    refreshCooldownTimer = setInterval(() => {
        refreshCooldownSeconds = Math.max(0, refreshCooldownSeconds - 1);
        renderRefreshButton();

        if (refreshCooldownSeconds <= 0) {
            clearInterval(refreshCooldownTimer);
            refreshCooldownTimer = null;
        }
    }, 1000);
}

function renderRefreshButton() {
    const button = document.getElementById('refresh-profile-btn');
    if (!button) return;

    const hasCooldown = refreshCooldownSeconds > 0;
    button.disabled = isRefreshBusy || hasCooldown || !currentPlayerId;
    button.innerText = isRefreshBusy
        ? t('controls.updating')
        : hasCooldown
            ? t('controls.refreshIn', { seconds: refreshCooldownSeconds })
            : t('controls.refreshProfile');
}

// reinicia la busqueda dejando los elementos relevantes en sus respectivos valores iniciales
export function resetSearch({ updateUrl = true } = {}) {
    ++searchRevision;
    if (isSearchBusy || isRefreshBusy) hideLoading();
    setSearchBusy(false);
    document.getElementById('header-section').classList.remove('minimized');
    document.getElementById('results-area').style.display = 'none';
    document.getElementById('character-detail').style.display = 'none';
    document.getElementById('player-id').value = '';
    setSearchError('');
    setCurrentPlayerId(null);
    setCurrentPlayer({});
    setCurrentSelectedChar(null);
    syncCharacterTheme();
    setCharacters([]);
    renderCharacterGrids([]);
    setRefreshCooldown(0);
    if (updateUrl) clearProfileUrl();
    requestSectionNavigationSync();
}

function loadProfileFromUrl({ resetEmpty = false } = {}) {
    const params = new URLSearchParams(window.location.search);
    const uid = normalizeUid(params.get(PROFILE_UID_PARAM));
    const characterReference = params.get(PROFILE_CHARACTER_PARAM) ?? '';
    if (!uid) {
        if (resetEmpty) resetSearch({ updateUrl: false });
        return;
    }
    if (uid === currentPlayerId) {
        if (isSearchBusy) {
            ++searchRevision;
            hideLoading();
            setSearchBusy(false);
        }
        document.getElementById('player-id').value = uid;
        setSearchError('');
        const characterId = linkedCharacterId(catalog, characters, characterReference);
        displayProfileCharacter(characterId);
        if (params.has(PROFILE_CHARACTER_PARAM) && !characterId) clearCharacterUrl();
        return;
    }

    searchPlayer({
        uid,
        characterReference,
        updateUrl: false,
        loadingTitle: t('search.loadingProfile'),
    });
}

function setProfileUrl(uid, { replace = false, characterId = null } = {}) {
    const url = new URL(window.location.href);
    url.search = '';
    url.searchParams.set(PROFILE_UID_PARAM, uid);
    if (characterId) url.searchParams.set(PROFILE_CHARACTER_PARAM, characterId);
    url.hash = '';
    updateHistoryUrl(url, { replace });
}

function clearCharacterUrl() {
    const url = new URL(window.location.href);
    url.searchParams.delete(PROFILE_CHARACTER_PARAM);
    updateHistoryUrl(url, { replace: true });
}

function clearProfileUrl({ replace = false } = {}) {
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    updateHistoryUrl(url, { replace });
}

function updateHistoryUrl(url, { replace = false } = {}) {
    if (url.href === window.location.href) return;

    const state = { ...(history.state ?? {}) };
    const method = replace ? 'replaceState' : 'pushState';
    history[method](state, '', url);
}
