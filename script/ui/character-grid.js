import { currentSelectedChar } from '../state.js';
import { t } from './language.js';
import { escapeHtml } from './html.js';
import { localCharacterBanner } from '../domain/character-banner.js';

let mainGrid;
let quickPicker;
let quickGrid;
let visibilityFrame;
const requestedBanners = new Set();

export function initCharacterGrids(selectCharacter) {
    mainGrid = document.getElementById('char-grid');
    quickPicker = document.getElementById('quick-character-picker');
    quickGrid = document.getElementById('quick-char-grid');
    window.addEventListener('scroll', scheduleVisibilityUpdate, { passive: true });
    window.addEventListener('resize', scheduleVisibilityUpdate);
    for (const grid of [mainGrid, quickGrid]) {
        grid.addEventListener('click', event => {
            const button = event.target.closest('.char-btn');
            if (button) selectCharacter(Number(button.dataset.id), grid === mainGrid);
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

export function renderCharacterGrids(characters) {
    const cards = characters.map(char => `
        <button type="button" class="char-btn" data-id="${char.avatarId}" data-banner-src="${localCharacterBanner(char.assets.banner)}" aria-pressed="false" title="${escapeHtml(char.name)}">
            <span class="char-portrait">
                <img class="char-img" data-src="${escapeHtml(char.assets.profileIcon)}" alt="">
                ${char.constellation > 0 ? `<span class="constellation-badge" aria-label="${t('character.constellation')} ${char.constellation}">${char.constellation}</span>` : ''}
            </span>
            <span class="char-name ${getNameLengthClass(char.name)}">${escapeHtml(char.name)}</span>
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
