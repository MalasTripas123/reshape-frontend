import { fetchProfileArtifacts } from '../api/enka-client.js';
import { getCharacter } from '../catalog/store.js';
import { calculateArtifactRv, calculateCritValue } from '../domain/maximizer-calculator.js';
import { sortArtifacts } from '../domain/artifact-order.js';
import { artifactStatIsPercent, getArtifactTypeLabel, getStatNameParced, parseArtifacts } from '../parcing/artifact-properties.js';
import { currentSelectedChar, selectedFilterStats } from '../state.js';
import { escapeHtml } from './html.js';
import { getCurrentLanguage, onLanguageChange, t } from './language.js';

const PAGE_SIZE = 15;
const defaultOrder = { header: 'cv', key: 'cv', prop: '', direction: 'descending' };
const characterPlaceholder = './assets/character-placeholder.svg';
const slots = {
    EQUIP_BRACER: 'flower', EQUIP_NECKLACE: 'plume', EQUIP_SHOES: 'sands', EQUIP_RING: 'goblet', EQUIP_DRESS: 'circlet',
};
const subOptions = [
    ['HP', 'HP'], ['HP_PERCENT', 'HP'], ['ATTACK', 'ATK'], ['ATTACK_PERCENT', 'ATK'], ['DEFENSE', 'DEF'], ['DEFENSE_PERCENT', 'DEF'],
    ['ELEMENT_MASTERY', 'EM'], ['CHARGE_EFFICIENCY', 'ER'], ['CRITICAL', 'CR'], ['CRITICAL_HURT', 'CD'],
].map(([prop, icon]) => [`FIGHT_PROP_${prop}`, icon]);
const arrows = { ascending: '↑', descending: '↓' };
const label = (key, values) => t(`artifactRegistry.${key}`, values);
const emptyFilters = () => ({ set: '', main: '', slots: [], subs: [] });
const byId = id => document.getElementById(id);

let panel;
let filtersForm;
let rows;
let sortButtons;
let sortOptions;
let sortTrigger;
let order = defaultOrder;
let profile;
let artifacts = [];
let visibleArtifacts = [];
let filters = emptyFilters();
let page = 1;

export function initArtifactRegistry() {
    panel = byId('artifact-registry');
    filtersForm = byId('artifact-registry-filters');
    rows = byId('artifact-registry-rows');
    sortOptions = byId('artifact-registry-sort-options');
    sortButtons = [...panel.querySelectorAll('[data-artifact-sort]')];
    for (const button of sortButtons) {
        button.addEventListener('click', () => {
            const header = button.dataset.artifactSort;
            if (header === 'piece' || header === 'sub') showSortOptions(button);
            else changeOrder(header, header);
        });
    }
    sortOptions.addEventListener('click', event => {
        const option = event.target.closest('[data-sort-key]');
        if (!option || !sortTrigger) return;
        const button = sortTrigger;
        sortOptions.hidePopover();
        changeOrder(button.dataset.artifactSort, option.dataset.sortKey, option.dataset.sortProp);
        button.focus({ preventScroll: true });
    });
    sortOptions.addEventListener('toggle', () => {
        if (sortOptions.matches(':popover-open')) return;
        sortTrigger?.setAttribute('aria-expanded', 'false');
        sortTrigger = undefined;
    });
    window.addEventListener('resize', () => sortOptions.hidePopover());
    panel.addEventListener('toggle', () => {
        if (!panel.open || !profile) return;
        if (!profile.loaded && !profile.loading) void loadArtifacts();
        else renderInventory();
    });
    filtersForm.addEventListener('change', () => {
        const data = new FormData(filtersForm);
        filters = { set: data.get('set'), main: data.get('main'), slots: data.getAll('slot'), subs: data.getAll('sub') };
        page = 1;
        renderPage();
    });
    filtersForm.addEventListener('submit', event => event.preventDefault());
    byId('artifact-registry-previous').addEventListener('click', () => { page--; renderPage(); });
    byId('artifact-registry-next').addEventListener('click', () => { page++; renderPage(); });
    byId('artifact-registry-retry').addEventListener('click', () => void loadArtifacts());
    rows.addEventListener('error', event => {
        const image = event.target;
        if (!image.dataset?.fallback) return;
        image.src = image.dataset.fallback;
        delete image.dataset.fallback;
    }, true);
    onLanguageChange(() => {
        sortOptions.hidePopover();
        if (profile && panel.open) renderInventory();
    });
}

export function setArtifactRegistryProfile(uid, characters = []) {
    const sameProfile = profile?.uid === uid;
    const items = sameProfile ? profile?.items : undefined;
    profile?.controller?.abort();
    profile = uid ? { uid, items, characters } : undefined;
    if (!sameProfile) {
        sortOptions.hidePopover();
        panel.open = false;
        panel.removeAttribute('data-loading');
        filters = emptyFilters();
        order = defaultOrder;
        page = 1;
        artifacts = [];
        visibleArtifacts = [];
        rows.replaceChildren();
    }
    if (profile && panel.open) void loadArtifacts();
}

async function loadArtifacts() {
    const target = profile;
    if (!target || target.loading) return;
    target.controller = new AbortController();
    target.loading = true;
    target.error = false;
    renderInventory();
    try {
        target.items = await fetchProfileArtifacts(target.uid, target.controller.signal);
        target.loaded = true;
    } catch {
        target.error = true;
    } finally {
        target.loading = false;
        if (target === profile) renderInventory();
    }
}

function renderInventory() {
    const { items, characters, error, loading } = profile;
    panel.toggleAttribute('data-loading', Boolean(loading));
    const source = items ?? characters.flatMap(({ avatarId, skillDepotId, equipList }) =>
        equipList.map(item => ({ ...item, equippedBy: { avatarId, skillDepotId } })));
    const portraits = new Map();
    const language = getCurrentLanguage();
    artifacts = parseArtifacts(source);
    for (const artifact of artifacts) {
        if (!artifact.equippedBy) continue;
        const { avatarId, skillDepotId } = artifact.equippedBy;
        const key = `${avatarId}:${skillDepotId ?? ''}`;
        if (!portraits.has(key)) {
            const { nombre, assets } = getCharacter(avatarId, language, skillDepotId);
            portraits.set(key, { name: nombre, portrait: assets.profileIcon || characterPlaceholder });
        }
        artifact.character = portraits.get(key);
    }
    const message = byId('artifact-registry-message');
    message.textContent = loading ? label('loading') : error ? label('loadError') : '';
    message.hidden = !message.textContent;
    byId('artifact-registry-retry').hidden = !error;
    renderFilters();
    renderPage();
}

function renderFilters() {
    const sets = new Map(artifacts.map(artifact => [artifact.setId, artifact.set]));
    const mainStats = new Map(artifacts.map(artifact => [artifact.mainPropId, artifact.mainStat]));
    const slotOptions = Object.entries(slots).map(([slot, icon]) => [slot, getArtifactTypeLabel(slot), `./assets/artifacts/${icon}.webp`]);
    const statOptions = subOptions.map(([prop, icon]) => [prop, getStatNameParced(prop), `./assets/attributes/${icon}.webp`]);
    const localized = new Intl.Collator(getCurrentLanguage());
    const sorted = entries => [...entries].filter(([id]) => id).sort((a, b) => localized.compare(a[1] || a[0], b[1] || b[0]));
    const select = (name, text, options, value) => `<label>${escapeHtml(text)}
        <select name="${name}"><option value="">${escapeHtml(label('all'))}</option>
        ${sorted(options).map(([id, title]) => `<option value="${escapeHtml(id)}"${value === id ? ' selected' : ''}>${escapeHtml(title || getStatNameParced(id) || id)}</option>`).join('')}</select>
    </label>`;
    const checks = (name, text, options, values) => `<fieldset><legend>${escapeHtml(text)}</legend><div class="artifact-registry-checks artifact-registry-checks--${name}">
        ${options.map(([id, title, image]) => `<label title="${escapeHtml(title)}">
            <input type="checkbox" name="${name}" value="${id}" aria-label="${escapeHtml(title)}"${values.includes(id) ? ' checked' : ''}>
            <span aria-hidden="true"><img src="${image}" alt="">${name === 'sub' ? escapeHtml(title) : ''}</span></label>`).join('')}
    </div></fieldset>`;
    filtersForm.hidden = !artifacts.length;
    filtersForm.innerHTML = select('set', label('set'), sets, filters.set) + select('main', label('main'), mainStats, filters.main)
        + checks('slot', label('slots'), slotOptions, filters.slots) + checks('sub', label('subs'), statOptions, filters.subs);
}

function renderPage() {
    if (order?.key === 'rv' && !currentSelectedChar) {
        order = defaultOrder;
        page = 1;
    }
    const matching = artifacts.filter(artifact => (!filters.set || artifact.setId === filters.set)
        && (!filters.main || artifact.mainPropId === filters.main)
        && (!filters.slots.length || filters.slots.includes(artifact.slot))
        && filters.subs.every(prop => artifact.subStats.some(stat => stat.propId === prop)));
    const pages = Math.max(1, Math.ceil(matching.length / PAGE_SIZE));
    page = Math.max(1, Math.min(page, pages));
    const sorted = sortArtifacts(matching, order, getCurrentLanguage(), selectedFilterStats);
    visibleArtifacts = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

    const number = new Intl.NumberFormat(getCurrentLanguage(), { maximumFractionDigits: 1 });
    const crit = new Intl.NumberFormat(getCurrentLanguage(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    rows.innerHTML = visibleArtifacts.map(artifact => renderRow(artifact, number, crit)).join('');
    byId('artifact-registry-table').hidden = !visibleArtifacts.length;
    const empty = byId('artifact-registry-empty');
    empty.hidden = Boolean(visibleArtifacts.length || (profile.loading && !artifacts.length) || (profile.error && !artifacts.length));
    empty.textContent = label(artifacts.length ? 'noMatches' : 'empty');
    byId('artifact-registry-pagination').hidden = pages < 2;
    byId('artifact-registry-previous').disabled = page <= 1;
    byId('artifact-registry-next').disabled = page >= pages;
    byId('artifact-registry-page').textContent = label('page', { page, pages, count: number.format(matching.length) });
    updateSortButtons();
    renderRvValues();
}

function showSortOptions(button) {
    const open = sortOptions.matches(':popover-open');
    if (open && sortTrigger === button) {
        sortOptions.hidePopover();
        return;
    }
    sortTrigger?.setAttribute('aria-expanded', 'false');
    sortTrigger = button;
    button.setAttribute('aria-expanded', 'true');
    const options = button.dataset.artifactSort === 'piece'
        ? [['name', '', label('sortName')], ['addedAt', '', label('sortAdded')]]
        : subOptions.map(([prop, icon]) => ['sub', prop, getStatNameParced(prop), `./assets/attributes/${icon}.webp`]);
    sortOptions.innerHTML = options.map(([key, prop, name, icon]) => {
        const active = order?.key === key && (order.prop ?? '') === prop;
        const unavailable = key === 'addedAt' && !artifacts.some(artifact => artifact.addedAt);
        return `<button type="button" data-sort-key="${key}" data-sort-prop="${prop}" aria-pressed="${active}"${unavailable ? ' disabled' : ''}>
            ${icon ? `<img src="${icon}" alt="">` : ''}<span>${escapeHtml(name)}</span><small aria-hidden="true">${active ? arrows[order.direction] : '↕'}</small></button>`;
    }).join('');
    if (!open) sortOptions.showPopover({ source: button });
    const bounds = button.getBoundingClientRect();
    const rightLimit = document.documentElement.clientWidth - sortOptions.offsetWidth - 8;
    const below = bounds.bottom + sortOptions.offsetHeight + 8 <= document.documentElement.clientHeight;
    sortOptions.style.left = `${Math.max(8, Math.min(bounds.left, rightLimit))}px`;
    sortOptions.style.top = `${below ? bounds.bottom + 4 : Math.max(8, bounds.top - sortOptions.offsetHeight - 4)}px`;
}

function changeOrder(header, key, prop = '') {
    if (key === 'rv' && !currentSelectedChar) return;
    const same = order?.key === key && order.prop === prop;
    const direction = same ? (order.direction === 'ascending' ? 'descending' : 'ascending')
        : (['name', 'main', 'set', 'character'].includes(key) ? 'ascending' : 'descending');
    order = { header, key, prop, direction };
    page = 1;
    renderPage();
}

function updateSortButtons() {
    for (const button of sortButtons) {
        const header = button.dataset.artifactSort;
        const cell = button.closest('th');
        const indicator = button.querySelector('small');
        button.disabled = header === 'rv' && !currentSelectedChar;
        if (header === 'sub') {
            button.querySelector('span').textContent = order.key === 'sub' ? getStatNameParced(order.prop) : label('substats');
        }
        if (order?.header !== header) {
            cell.removeAttribute('aria-sort');
            indicator.textContent = '↕';
            continue;
        }
        cell.setAttribute('aria-sort', order.direction);
        const detail = order.key === 'addedAt' ? label('date') : '';
        indicator.textContent = detail ? `${detail} ${arrows[order.direction]}` : arrows[order.direction];
    }
}

function renderRow(artifact, number, crit) {
    const fallback = `./assets/artifacts/${slots[artifact.slot] ?? 'artifacts'}.webp`;
    const renderStat = (prop, name, value, emphasized) => prop
        ? `<small>${escapeHtml(name || prop)}</small> <span class="artifact-registry-value"${emphasized ? ' data-emphasized' : ''}>${escapeHtml(number.format(value))}${artifactStatIsPercent(prop) ? '%' : ''}</span>`
        : '—';
    const substats = Array.from({ length: 4 }, (_, i) => {
        const stat = artifact.subStats[i];
        const emphasized = order.key === 'sub' && order.prop === stat?.propId;
        return `<td class="artifact-registry-stat">${renderStat(stat?.propId, stat?.subStatName, stat?.totalValue, emphasized)}</td>`;
    });
    const character = artifact.character;
    return `<tr>
        <td>${character ? `<img class="artifact-registry-portrait" src="${escapeHtml(character.portrait)}" data-fallback="${characterPlaceholder}"
            alt="${escapeHtml(character.name)}" title="${escapeHtml(character.name)}" loading="lazy">` : ''}</td>
        <td><img class="artifact-registry-icon" src="${escapeHtml(artifact.image || fallback)}" data-fallback="${fallback}"
            alt="${escapeHtml(artifact.set)}" title="${escapeHtml(artifact.set)}" loading="lazy"></td>
        <th scope="row"><span class="artifact-registry-name" title="${escapeHtml(artifact.name)}">${escapeHtml(artifact.name)}</span></th>
        <td class="artifact-registry-stat artifact-registry-main">${renderStat(artifact.mainPropId, artifact.mainStat, artifact.mainStatValue, true)}</td>
        ${substats.join('')}
        <td class="artifact-registry-metric">${crit.format(calculateCritValue(artifact))}</td>
        <td class="artifact-registry-metric" data-artifact-registry-rv></td>
    </tr>`;
}

export function refreshArtifactRegistryRv() {
    if (!panel?.open) return;
    if (order?.key === 'rv') renderPage();
    else {
        updateSortButtons();
        renderRvValues();
    }
}

function renderRvValues() {
    const numbers = new Intl.NumberFormat(getCurrentLanguage());
    rows.querySelectorAll('[data-artifact-registry-rv]').forEach((cell, index) => {
        cell.textContent = currentSelectedChar ? `${numbers.format(calculateArtifactRv(visibleArtifacts[index], selectedFilterStats))}%` : '-';
    });
}
