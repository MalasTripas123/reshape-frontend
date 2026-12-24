import { fetchPlayerSummary, findPlayersByName } from '../api/enka-client.js';
import { filterPlayers, isPlayerUid, latestPlayerVisit, PLAYER_REGIONS, playerLookupQuery, playerSummary } from '../domain/player-directory.js';
import { playerImages, playerServer } from '../domain/player-profile.js';
import { currentPlayer, currentPlayerId, favorites, setFavorites } from '../state.js';
import { escapeHtml } from './html.js';
import { accountText } from './account-copy.js';
import { onLanguageChange, t } from './language.js';
import { loadProfileAssets } from './player-card.js';
import { accountData, accountScope, activeAccount, onAccountEvent, updateDirectory } from '../domain/account-store.js';

export const FAVORITES_KEY = 'artifactMinmaxingFavorites';
export const HISTORY_KEY = 'reshapePlayerHistory';
const FILTERS_KEY = 'reshapePlayerSearchFilters';
const PORTRAIT_PLACEHOLDER = './assets/character-placeholder.svg';
const byId = id => document.getElementById(id);

let visits = [];
let filters;
let lookupTimer;
let lookupController;
let lookupResult;
let lookupStatus;
let openMenu;
const requestedLegacyFavorites = new Set();

function readStorage(key, fallback) {
    for (const storage of ['localStorage', 'sessionStorage']) {
        try {
            const raw = window[storage].getItem(key);
            if (raw !== null) return JSON.parse(raw);
        } catch {
            // The other storage may still be available.
        }
    }
    return fallback;
}

function writeStorage(key, value) {
    for (const storage of ['localStorage', 'sessionStorage']) {
        try {
            window[storage].setItem(key, JSON.stringify(value));
            return;
        } catch {
            // The other storage may still be available.
        }
    }
}

function readPlayers(key) {
    const records = readStorage(key, []);
    return Array.isArray(records)
        ? records.filter(record => typeof record?.id === 'string' && isPlayerUid(record.id) && typeof record.name === 'string')
        : [];
}

export function guestDirectory() {
    return { favorites: readPlayers(FAVORITES_KEY), history: readVisits() };
}

function readFilters() {
    const saved = readStorage(FILTERS_KEY, {});
    return {
        region: PLAYER_REGIONS.includes(saved?.region) ? saved.region : '',
        operator: ['<', '=', '>'].includes(saved?.operator) ? saved.operator : '=',
        rank: /^\d+$/.test(saved?.rank) && Number(saved.rank) > 0 ? String(saved.rank) : '',
    };
}

export function initPlayerDirectory(openProfile) {
    function syncDirectory() {
        const directory = accountScope() ? accountData() : guestDirectory();
        setFavorites(directory.favorites);
        visits = directory.history;
        updateFavoriteToggle();
        renderOpenMenu();
        renderLookup();
    }
    const directory = accountScope() ? accountData() : guestDirectory();
    setFavorites(directory.favorites);
    visits = directory.history;
    onAccountEvent('scope', syncDirectory);
    onAccountEvent('directory', syncDirectory);
    onAccountEvent('links', syncDirectory);
    filters = readFilters();
    const input = byId('player-id');
    const savedActions = input.closest('.search-area-wrapper').querySelector('.player-saved-actions');
    const region = byId('player-region');
    const operator = byId('player-rank-operator');
    const rank = byId('player-rank');
    region.value = filters.region;
    operator.value = filters.operator;
    rank.value = filters.rank;

    input.addEventListener('input', event => {
        if (!event.isComposing) queueLookup();
    });
    input.addEventListener('compositionstart', () => cancelLookup());
    input.addEventListener('compositionend', () => queueLookup());
    byId('player-filters').addEventListener('input', () => {
        const rankValue = rank.validity.valid && Number.isSafeInteger(rank.valueAsNumber) ? String(rank.valueAsNumber) : '';
        filters = { region: region.value, operator: operator.value, rank: rankValue };
        writeStorage(FILTERS_KEY, filters);
        queueLookup(true);
    });

    input.closest('.search-area-wrapper').addEventListener('click', event => {
        const menu = event.target.closest('[data-player-menu]');
        if (menu) {
            const wasOpen = menu === openMenu;
            closeMenu();
            if (!wasOpen) {
                openMenu = menu;
                menu.setAttribute('aria-expanded', 'true');
                const list = byId(menu.getAttribute('aria-controls'));
                list.hidden = false;
                renderOpenMenu();
                if (list.id === 'favorites-list') fillLegacyFavorites();
            }
            return;
        }

        const remove = event.target.closest('[data-remove-player]');
        if (remove) {
            const { removePlayer: uid, playerList } = remove.dataset;
            if (playerList === 'favorites') saveFavorites(favorites.filter(player => player.id !== uid));
            else saveVisits(visits.filter(player => player.id !== uid));
            renderOpenMenu();
            renderLookup();
            openMenu?.focus();
            return;
        }

        const link = event.target.closest('a[data-player-uid]');
        if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        openProfile(link.dataset.playerUid);
    });
    document.addEventListener('click', event => {
        if (!event.composedPath().includes(savedActions)) closeMenu();
    });
    window.addEventListener('storage', ({ key }) => {
        if (accountScope()) return;
        if (key === FAVORITES_KEY || key === null) {
            setFavorites(readPlayers(FAVORITES_KEY));
            updateFavoriteToggle();
            renderLookup();
        }
        if (key === HISTORY_KEY || key === null) visits = readVisits();
        if (key === FAVORITES_KEY || key === HISTORY_KEY || key === null) renderOpenMenu();
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && openMenu) {
            openMenu.focus();
            closeMenu();
            event.preventDefault();
        }
    });
    byId('fav-toggle').addEventListener('click', () => {
        if (!currentPlayerId) return;
        const player = playerSummary(currentPlayerId, currentPlayer);
        saveFavorites(isFavorite(player.id)
            ? favorites.filter(favorite => favorite.id !== player.id)
            : [...favorites, player]);
        renderOpenMenu();
        renderLookup();
    });
    onLanguageChange(() => {
        renderOpenMenu();
        renderLookup();
    });
}

export function resetPlayerDirectory(value = '') {
    byId('player-id').value = value;
    cancelLookup();
    closeMenu();
}

export function rememberPlayerProfile(uid, player, visited) {
    const summary = playerSummary(uid, player);
    if (isFavorite(uid)) saveFavorites(favorites.map(favorite => favorite.id === uid ? summary : favorite));
    if (visited) saveVisits(latestPlayerVisit(visits, summary));
    else if (visits.some(visit => visit.id === uid)) {
        saveVisits(visits.map(visit => visit.id === uid ? { ...visit, ...summary } : visit));
    }
    updateFavoriteToggle();
}

function saveFavorites(players) {
    if (accountScope()) {
        updateDirectory('favorites', players);
        setFavorites(accountData().favorites);
    } else {
        setFavorites(players);
        writeStorage(FAVORITES_KEY, players);
    }
    updateFavoriteToggle();
}

function saveVisits(players) {
    if (accountScope()) {
        updateDirectory('history', players);
        visits = accountData().history;
    } else {
        visits = players;
        writeStorage(HISTORY_KEY, players);
    }
}

function readVisits() {
    return readPlayers(HISTORY_KEY).filter(player => Number.isFinite(player.visitedAt));
}

function isFavorite(uid) {
    return favorites.some(player => player.id === uid);
}

function updateFavoriteToggle() {
    const active = isFavorite(currentPlayerId);
    const toggle = byId('fav-toggle');
    toggle.disabled = accountScope() && !activeAccount()?.ready;
    toggle.classList.toggle('active', active);
    toggle.setAttribute('aria-pressed', String(active));
}

function queueLookup(keepNameFilters = false) {
    const query = playerLookupQuery(byId('player-id').value);
    cancelLookup(keepNameFilters && query?.type === 'name');
    if (query) lookupTimer = setTimeout(() => runLookup(query), 250);
}

function cancelLookup(keepNameFilters = false) {
    clearTimeout(lookupTimer);
    lookupController?.abort();
    lookupController = null;
    byId('search-error').textContent = '';
    lookupStatus = keepNameFilters ? 'loadingSearch' : null;
    lookupResult = keepNameFilters ? { type: 'name', players: [], hasMore: false } : null;
    renderLookup();
}

async function runLookup(query) {
    const controller = new AbortController();
    lookupController = controller;
    lookupStatus = 'loadingSearch';
    renderLookup();
    try {
        const result = query.type === 'uid'
            ? { players: [await fetchPlayerSummary(query.value, controller.signal)] }
            : await findPlayersByName(query.value, controller.signal, filters);
        if (controller.signal.aborted) return;
        lookupResult = { type: query.type, ...result };
        lookupStatus = null;
    } catch (error) {
        if (controller.signal.aborted) return;
        if (error.status === 503) lookupStatus = query.type === 'name' ? 'nameUnavailable' : 'routeUnavailable';
        else lookupStatus = error.status === 404 ? 'notFound' : error.status ? 'genericError' : 'connectionError';
    }
    renderLookup();
}

function renderLookup() {
    const isLoading = lookupStatus === 'loadingSearch';
    byId('player-search-spinner').hidden = !isLoading;
    if (lookupStatus || lookupResult) {
        byId('search-error').textContent = lookupStatus && !isLoading ? t(`search.${lookupStatus}`) : '';
    }

    const uidPreview = byId('player-uid-preview');
    const nameResults = byId('player-name-results');
    uidPreview.hidden = lookupResult?.type !== 'uid';
    nameResults.hidden = lookupResult?.type !== 'name';
    if (!lookupResult) {
        uidPreview.replaceChildren();
        byId('player-name-matches').replaceChildren();
        return;
    }
    if (!uidPreview.hidden) renderPlayerTiles(uidPreview, lookupResult.players);
    if (!nameResults.hidden) {
        const matches = filterPlayers(lookupResult.players, filters);
        renderPlayerTiles(byId('player-name-matches'), matches);
        const status = byId('player-name-status');
        const statusKey = lookupResult.hasMore ? 'moreNameMatches'
            : matches.length === 0 ? (filters.region || filters.rank ? 'noFilterMatches' : 'nameNotFound') : '';
        status.hidden = Boolean(lookupStatus) || !statusKey;
        status.textContent = status.hidden ? '' : t(`search.${statusKey}`);
    }
}

function closeMenu() {
    if (!openMenu) return;
    byId(openMenu.getAttribute('aria-controls')).hidden = true;
    openMenu.setAttribute('aria-expanded', 'false');
    openMenu = null;
}

function renderOpenMenu() {
    if (!openMenu) return;
    const list = byId(openMenu.getAttribute('aria-controls'));
    const showsFavorites = list.id === 'favorites-list';
    const profiles = accountData().profiles;
    if (showsFavorites && profiles.length) {
        const linkedIds = new Set(profiles.map(profile => profile.uid));
        const linked = profiles.map(profile => {
            const recent = visits.find(visit => visit.id === profile.uid) ?? favorites.find(favorite => favorite.id === profile.uid);
            return { ...profile, id: profile.uid, ...recent };
        });
        list.replaceChildren();
        appendPlayerGroup(list, accountText('linkedProfiles'), linked, 'linked');
        appendPlayerGroup(list, t('controls.favorites'), favorites.filter(player => !linkedIds.has(player.id)), 'favorites');
        return;
    }
    const players = showsFavorites ? favorites : visits.filter(player => !isFavorite(player.id));
    if (players.length) renderPlayerTiles(list, players, showsFavorites ? 'favorites' : 'history');
    else list.innerHTML = `<div class="player-list-empty">${t(showsFavorites ? 'controls.noFavorites' : 'controls.noHistory')}</div>`;
}

function appendPlayerGroup(list, title, players, kind) {
    if (!players.length) return;
    const heading = document.createElement('h3');
    heading.textContent = title;
    const cards = document.createElement('div');
    cards.className = 'player-saved-group';
    list.append(heading, cards);
    renderPlayerTiles(cards, players, kind);
}

async function fillLegacyFavorites() {
    const pending = favorites.filter(player => !player.profilePicture && !requestedLegacyFavorites.has(player.id));
    for (const player of pending) requestedLegacyFavorites.add(player.id);
    for (const player of pending) {
        try {
            const summary = await fetchPlayerSummary(player.id);
            if (favorites.includes(player)) {
                saveFavorites(favorites.map(favorite => favorite === player ? summary : favorite));
                renderOpenMenu();
            }
        } catch {
            // Existing favorites remain usable with their saved name and placeholder.
        }
    }
}

function renderPlayerTiles(container, players, list) {
    container.innerHTML = players.map(player => {
        const id = escapeHtml(player.id);
        const name = escapeHtml(player.name);
        const region = playerServer(player.id) || t('search.unknownRegion');
        const rank = player.level ? ` · AR ${player.level}` : '';
        const details = escapeHtml(`${region}${rank}`);
        const time = list === 'history' ? new Date(player.visitedAt).toLocaleString(
            document.documentElement.lang, { dateStyle: 'medium', timeStyle: 'short' },
        ) : '';
        return `<div class="player-lookup-card">
            <a href="?uid=${id}" data-player-uid="${id}" title="${name} · ${id}">
                <img class="player-lookup-portrait" src="${PORTRAIT_PLACEHOLDER}" alt="" loading="lazy">
                <span class="player-lookup-info">
                    <strong>${name}</strong><small>${details}</small>
                    ${time ? `<small>${escapeHtml(time)}</small>` : ''}
                </span>
                ${!list && isFavorite(player.id) ? `<span class="player-favorite-mark" title="${t('controls.favorite')}" aria-label="${t('controls.favorite')}">✦</span>` : ''}
            </a>
            ${list && list !== 'linked' ? removePlayerButton(player, id, list) : ''}
        </div>`;
    }).join('');

    const images = container.querySelectorAll('.player-lookup-portrait');
    if (!images.length) return;
    loadProfileAssets().then(assets => {
        images.forEach((image, index) => {
            if (!image.isConnected) return;
            const { portrait } = playerImages(players[index], assets);
            if (!portrait) return;
            image.onerror = () => { image.onerror = null; image.src = PORTRAIT_PLACEHOLDER; };
            image.src = portrait;
        });
    });
}

function removePlayerButton(player, id, list) {
    const description = escapeHtml(t(list === 'favorites' ? 'controls.removeFavorite' : 'controls.removeHistory', { name: player.name }));
    return `<button type="button" class="player-remove-btn" data-remove-player="${id}" data-player-list="${list}"
        aria-label="${description}" title="${description}">✦</button>`;
}
