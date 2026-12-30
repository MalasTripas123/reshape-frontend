import { currentPlayerId, currentSelectedChar } from '../state.js';
import { t } from './language.js';
import { escapeHtml } from './html.js';
import { localCharacterBanner } from '../domain/character-banner.js';

let mainGrid;
let quickPicker;
let quickGrid;
let visibilityFrame;
const requestedBanners = new Set();
const unreadByPlayer = new Map();
const unreadBuildKey = uid => `reshape:unread-builds:${uid}`;

export function initCharacterGrids(selectCharacter) {
    mainGrid = document.getElementById('char-grid');
    quickPicker = document.getElementById('quick-character-picker');
    quickGrid = document.getElementById('quick-char-grid');
    window.addEventListener('scroll', scheduleVisibilityUpdate, { passive: true });
    window.addEventListener('resize', scheduleVisibilityUpdate);
    for (const grid of [mainGrid, quickGrid]) {
        grid.addEventListener('click', event => {
            const button = event.target.closest('.char-btn');
            if (!button) return;
            const id = Number(button.dataset.id);
            dismissNewBuild(id);
            selectCharacter(id, grid === mainGrid);
        });
        grid.addEventListener('pointerover', preloadBanner);
        grid.addEventListener('focusin', preloadBanner);
    }
}

function preloadBanner(event) {
    const source = event.target.closest('.char-btn')?.dataset.bannerSrc;
    if (!source || requestedBanners.has(source)) return;
    requestedBanners.add(source);
    const image = new Image();
    image.fetchPriority = 'low';
    image.src = source;
}

function scheduleVisibilityUpdate() {
    if (visibilityFrame) return;
    visibilityFrame = requestAnimationFrame(() => {
        visibilityFrame = null;
        updateQuickPickerVisibility();
    });
}

function updateQuickPickerVisibility() {
    const { bottom, height } = mainGrid.getBoundingClientRect();
    quickPicker.hidden = !quickGrid.childElementCount || height === 0;
    quickPicker.inert = quickPicker.hidden || bottom > 0;
}

function getNameLengthClass(name) {
    if (name.length > 16) return 'ultralong';
    if (name.length > 14) return 'verylong';
    if (name.length > 12) return 'long';
    return '';
}

function unreadBuilds(uid) {
    if (!unreadByPlayer.has(uid)) {
        let ids = [];
        try {
            const saved = JSON.parse(localStorage.getItem(unreadBuildKey(uid)));
            if (Array.isArray(saved)) ids = saved.filter(Number.isSafeInteger);
        } catch {
            // Keep notices for this tab when local storage is unavailable.
        }
        unreadByPlayer.set(uid, new Set(ids));
    }
    return unreadByPlayer.get(uid);
}

function saveUnreadBuilds(uid, ids) {
    try {
        localStorage.setItem(unreadBuildKey(uid), JSON.stringify([...ids]));
    } catch {
        // The tab still has its in-memory set.
    }
}

function recordNewBuilds(previous, characters, unread) {
    const previousById = new Map(previous.map(character => [character.avatarId, character]));
    const count = unread.size;
    for (const character of characters) {
        const before = previousById.get(character.avatarId);
        if (!before || (before.profileBuildId && character.profileBuildId && before.profileBuildId !== character.profileBuildId)) {
            unread.add(character.avatarId);
        }
    }
    if (unread.size !== count) saveUnreadBuilds(currentPlayerId, unread);
}

function dismissNewBuild(id) {
    if (!currentPlayerId) return;
    const unread = unreadBuilds(currentPlayerId);
    if (!unread.delete(id)) return;
    saveUnreadBuilds(currentPlayerId, unread);
    for (const grid of [mainGrid, quickGrid]) {
        grid.querySelector(`.char-btn[data-id="${id}"] .char-new-badge`)?.remove();
    }
}

export function renderCharacterGrids(characters, { previousCharacters } = {}) {
    const unread = currentPlayerId ? unreadBuilds(currentPlayerId) : new Set();
    if (previousCharacters) recordNewBuilds(previousCharacters, characters, unread);
    const newBuildLabel = escapeHtml(t('character.newBuild'));
    const cards = characters.map(char => `
        <button type="button" class="char-btn" data-id="${char.avatarId}" data-banner-src="${localCharacterBanner(char.assets.banner)}" aria-pressed="false" title="${escapeHtml(char.name)}">
            <span class="char-portrait">
                <img class="char-img" data-src="${escapeHtml(char.assets.profileIcon)}" alt="">
                ${char.constellation > 0 ? `<span class="constellation-badge" aria-label="${t('character.constellation')} ${char.constellation}">${char.constellation}</span>` : ''}
            </span>
            <span class="char-name ${getNameLengthClass(char.name)}">${escapeHtml(char.name)}</span>
            ${unread.has(char.avatarId) ? `<span class="char-new-badge">${newBuildLabel}</span>` : ''}
        </button>
    `).join('');

    mainGrid.innerHTML = cards;
    quickGrid.innerHTML = cards;

    for (const grid of [mainGrid, quickGrid]) {
        for (const image of grid.querySelectorAll('.char-img')) {
            const fallback = './assets/character-placeholder.svg';
            image.addEventListener('error', () => { image.src = fallback; }, { once: true });
            image.src = image.dataset.src || fallback;
            delete image.dataset.src;
        }
    }

    syncCharacterGridSelection();
    updateQuickPickerVisibility();
    scheduleVisibilityUpdate();
}

export function syncCharacterGridSelection() {
    for (const grid of [mainGrid, quickGrid]) {
        for (const button of grid.querySelectorAll('.char-btn')) {
            button.setAttribute('aria-pressed', String(Number(button.dataset.id) === currentSelectedChar?.avatarId));
        }
    }
}
