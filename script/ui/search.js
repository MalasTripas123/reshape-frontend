import { syncCharacterTheme } from './theme.js';
import {
    setCurrentPlayer,
    setCurrentPlayerId,
    characters,
    currentSelectedChar,
    currentPlayerId,
    setCharacters,
    setCurrentSelectedChar
} from '../state.js';
import { fetchPlayerProfile, localizeCharacterProfile, normalizeCharacter, normalizeUid, refreshPlayerProfile, validateUid } from '../api/enka-client.js';
import { catalog } from '../catalog/store.js';
import { linkedCharacterId } from '../domain/character-link.js';
import { hideLoading, showLoading } from './loading.js';
import { requestSectionNavigationSync } from './navigation.js';
import { showCharacter } from './character.js';
import { onLanguageChange, t } from './language.js';
import { renderPlayerCard, renderPlayerStats, renderLastUpdated } from './player-card.js';
import { initCharacterGrids, renderCharacterGrids, syncCharacterGridSelection } from './character-grid.js';
import { initPlayerDirectory, rememberPlayerProfile, resetPlayerDirectory } from './player-directory.js';
import { activeAccount, accountScope } from '../domain/account-store.js';
import { initProfileLink, loadProfileLink } from './profile-link.js';
import { clearPlanner } from './attribute-planner.js';
import { initArtifactRegistry, refreshArtifactRegistryRv, setArtifactRegistryProfile } from './artifact-registry.js';

const PROFILE_UID_PARAM = 'uid';
const PROFILE_CHARACTER_PARAM = 'char';
let searchRevision = 0;
let isSearchBusy = false;
let refreshCooldownTimer = null;
let refreshCooldownSeconds = 0;
let isRefreshBusy = false;

// inicia los eventos relevantes de search
export function initSearchEvents() {
    initProfileLink(applyVisibleBuild);
    initArtifactRegistry();
    initCharacterGrids(selectCharacterFromGrid);
    initPlayerDirectory(uid => openPlayerProfile({ uid }));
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
    document.getElementById('player-id').disabled = isBusy;
}

function focusPlayerSearch() {
    document.getElementById('player-id').focus({ preventScroll: true });
}

export async function openPlayerProfile({
    uid,
    characterReference = '',
    updateUrl = true,
    loadingTitle = t('search.loadingProfile'),
}) {
    resetPlayerDirectory(uid);

    const validationError = validateUid(uid);
    if (validationError) {
        setSearchError(validationError);
        return;
    }

    const revision = ++searchRevision;
    const account = activeAccount();
    const scoped = accountScope();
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
    const characterId = applyProfile(profile, { characterReference, remember: account === activeAccount() && scoped === accountScope() });
    if (updateUrl) {
        setProfileUrl(profile.uid, { characterId });
        window.scrollTo({ top: 0, behavior: 'instant' });
    } else if (characterReference && !characterId) {
        clearCharacterUrl();
    }
}

async function refreshCurrentProfile() {
    const uid = normalizeUid(currentPlayerId || document.getElementById('player-id').value);
    if (!uid || isRefreshBusy || refreshCooldownSeconds > 0) return;

    const revision = searchRevision;
    const account = activeAccount();
    const scoped = accountScope();
    const remember = () => account === activeAccount() && scoped === accountScope();
    isRefreshBusy = true;
    setSearchError('');
    renderRefreshButton();

    try {
        showLoading({ title: t('search.loadingRefresh') });
        const profile = await refreshPlayerProfile(uid);
        if (revision === searchRevision) applyProfile(profile, { keepSelectedCharacter: true, remember: remember() });
    } catch (error) {
        if (revision !== searchRevision) return;
        if (error.profile) {
            applyProfile(error.profile, { keepSelectedCharacter: true, remember: remember() });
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

function applyProfile(profile, { characterReference = '', keepSelectedCharacter = false, remember = true } = {}) {
    const reference = keepSelectedCharacter ? currentSelectedChar?.avatarId : characterReference;
    const characterId = linkedCharacterId(catalog, profile.characters, reference);
    setCurrentPlayerId(profile.uid);
    setCurrentPlayer(profile.player);
    setCharacters(profile.characters);
    setArtifactRegistryProfile(profile.uid, profile.characters);
    setRefreshCooldown(profile.cache?.cooldownSecondsRemaining ?? 0);

    document.getElementById('header-section').classList.add('minimized');
    document.getElementById('player-info-bar').style.display = 'flex';
    renderPlayerCard(profile.player, profile.cache);
    void loadProfileLink({ refreshed: keepSelectedCharacter && remember });

    document.getElementById('results-area').style.display = 'block';
    renderCharacterGrids(profile.characters);
    displayProfileCharacter(characterId, !keepSelectedCharacter);
    if (remember) rememberPlayerProfile(profile.uid, profile.player, !keepSelectedCharacter);
    if (keepSelectedCharacter && reference && !characterId) clearCharacterUrl();
    return characterId;
}

function applyVisibleBuild(uid, snapshot) {
    if (uid !== currentPlayerId) return;
    const updated = normalizeCharacter(snapshot);
    if (!updated) return;
    setCharacters(characters.map(character => character.avatarId === updated.avatarId ? updated : character));
    renderCharacterGrids(characters);
    if (currentSelectedChar?.avatarId === updated.avatarId) showCharacter(updated.avatarId, false);
    requestSectionNavigationSync();
}

function displayProfileCharacter(id, shouldScroll = true) {
    if (id) {
        showCharacter(id, shouldScroll);
        return;
    }
    const detail = document.getElementById('character-detail');
    detail.style.display = 'none';
    detail.replaceChildren();
    clearPlanner();
    setCurrentSelectedChar(null);
    refreshArtifactRegistryRv();
    syncCharacterGridSelection();
    syncCharacterTheme();
    requestSectionNavigationSync();
}

function selectCharacterFromGrid(id, shouldScroll) {
    if (!currentPlayerId || !characters.some(character => character.avatarId === id)) return;
    if (id === currentSelectedChar?.avatarId) {
        clearCharacterUrl({ replace: false });
        displayProfileCharacter(null);
        return;
    }

    setProfileUrl(currentPlayerId, { characterId: id });
    const top = window.scrollY;
    showCharacter(id, shouldScroll);
    if (!shouldScroll) window.scrollTo({ top, behavior: 'instant' });
}

function refreshVisibleProfileLanguage() {
    renderPlayerStats();
    renderLastUpdated();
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
    const detail = document.getElementById('character-detail');
    detail.style.display = 'none';
    detail.replaceChildren();
    clearPlanner();
    resetPlayerDirectory();
    setCurrentPlayerId(null);
    setArtifactRegistryProfile(null);
    void loadProfileLink();
    setCurrentPlayer({});
    setCurrentSelectedChar(null);
    syncCharacterTheme();
    setCharacters([]);
    renderCharacterGrids([]);
    setRefreshCooldown(0);
    if (updateUrl) clearProfileUrl();
    requestSectionNavigationSync();
    window.scrollTo({ top: 0, behavior: 'instant' });
    focusPlayerSearch();
}

function loadProfileFromUrl({ resetEmpty = false } = {}) {
    const params = new URLSearchParams(window.location.search);
    const uid = normalizeUid(params.get(PROFILE_UID_PARAM));
    const characterReference = params.get(PROFILE_CHARACTER_PARAM) ?? '';
    if (!uid) {
        if (resetEmpty) resetSearch({ updateUrl: false });
        else focusPlayerSearch();
        return;
    }
    if (uid === currentPlayerId) {
        if (isSearchBusy) {
            ++searchRevision;
            hideLoading();
            setSearchBusy(false);
        }
        resetPlayerDirectory(uid);
        const characterId = linkedCharacterId(catalog, characters, characterReference);
        displayProfileCharacter(characterId);
        if (params.has(PROFILE_CHARACTER_PARAM) && !characterId) clearCharacterUrl();
        return;
    }

    openPlayerProfile({
        uid,
        characterReference,
        updateUrl: false,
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

function clearCharacterUrl({ replace = true } = {}) {
    const url = new URL(window.location.href);
    url.searchParams.delete(PROFILE_CHARACTER_PARAM);
    updateHistoryUrl(url, { replace });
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
