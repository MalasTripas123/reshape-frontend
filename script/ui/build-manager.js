import { normalizeCharacter } from '../api/enka-client.js';
import { activeAccount, signedRequest } from '../domain/account-store.js';
import { getArtifactPieceImage, getArtifactTypeLabel, getArtifactTypeParced } from '../parcing/artifact-properties.js';
import { getArtifacts } from './character.js';
import { escapeHtml } from './html.js';
import { getCurrentLanguage, onLanguageChange, t } from './language.js';

const artifactSlots = [
    ['EQUIP_BRACER', 'flower'], ['EQUIP_NECKLACE', 'plume'], ['EQUIP_SHOES', 'sands'],
    ['EQUIP_RING', 'goblet'], ['EQUIP_DRESS', 'circlet'],
];
const characterStats = [
    [2000, 'HP', 'hp'], [2001, 'ATK', 'attack'], [2002, 'DEF', 'defense'], [28, 'EM', 'elementalMastery'],
    [23, 'ER', 'energyRecharge', true], [20, 'CR', 'critRate', true], [22, 'CD', 'critDamage', true],
    [40, 'pyro', 'pyroDamage', true], [41, 'electro', 'electroDamage', true], [42, 'hydro', 'hydroDamage', true],
    [43, 'dendro', 'dendroDamage', true], [44, 'anemo', 'anemoDamage', true], [45, 'geo', 'geoDamage', true],
    [46, 'cryo', 'cryoDamage', true], [30, 'phys', 'physicalDamage', true],
];
const flatStats = new Set(['HP', 'ATK', 'DEF', 'EM']);
const eyeIcon = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7">
    <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>
</svg>`;
const label = (key, replacements) => t(`buildManager.${key}`, replacements);

let dialog;
let list;
let preview;
let previewAnchor;
let previewTimer;
let session;

export function initBuildManager(onBuildChanged) {
    dialog = document.getElementById('profile-builds');
    list = document.getElementById('profile-builds-characters');
    preview = document.getElementById('profile-builds-preview');
    dialog.addEventListener('close', () => { if (!dialog.open) closeBuildManager(); });
    dialog.addEventListener('scroll', hidePreview, { passive: true });
    dialog.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || !previewAnchor) return;
        event.preventDefault();
        hidePreview();
    });
    list.addEventListener('toggle', event => {
        const row = session?.rows.get(event.target.dataset.avatar);
        if (row?.element.open && !row.data && !row.loading && !row.error) void loadHistory(session, row);
    }, true);
    list.addEventListener('error', event => {
        const image = event.target;
        if (!image.dataset?.fallback) return;
        image.src = image.dataset.fallback;
        delete image.dataset.fallback;
    }, true);
    dialog.addEventListener('click', event => {
        const row = session?.rows.get(event.target.closest('[data-avatar]')?.dataset.avatar);
        const piece = event.target.closest('[data-build-piece]');
        if (piece) {
            showPreview(piece);
            return;
        }
        if (!preview.contains(event.target)) hidePreview();
        if (!row) return;
        if (event.target.closest('[data-build-retry]')) void loadHistory(session, row);
        const button = event.target.closest('[data-build-select]');
        if (button) void selectBuild(session, row, button.dataset.buildSelect || null, onBuildChanged);
    });
    list.addEventListener('pointerover', event => {
        const piece = event.target.closest('[data-build-piece]');
        if (piece && !piece.contains(event.relatedTarget)) showPreview(piece);
    });
    list.addEventListener('pointerout', event => {
        if (previewAnchor && previewAnchor.contains(event.target) && !previewAnchor.contains(event.relatedTarget)
            && !previewAnchor.matches(':focus-visible')) queuePreviewHide();
    });
    list.addEventListener('focusin', event => {
        if (event.target.matches('[data-build-piece]')) showPreview(event.target);
    });
    list.addEventListener('focusout', event => { if (event.target === previewAnchor) hidePreview(); });
    preview.addEventListener('pointerenter', () => clearTimeout(previewTimer));
    preview.addEventListener('pointerleave', queuePreviewHide);
    onLanguageChange(() => {
        if (!session) return;
        hidePreview();
        for (const row of session.rows.values()) {
            row.element.querySelector('[data-build-name]').textContent = normalizeCharacter(row.character).name;
            if (row.element.open || row.content.hasChildNodes()) renderHistory(row);
        }
    });
}

export function openBuildManager(uid, playerName, characters, context) {
    const rows = new Map();
    session = { uid, context, rows };
    document.getElementById('profile-builds-player').textContent = `${playerName} · UID ${uid}`;
    list.innerHTML = characters.map(character => `<details class="build-character" data-avatar="${character.avatarId}">
        <summary><img src="${escapeHtml(character.assets.profileIcon)}" alt="" loading="lazy" data-fallback="./assets/character-placeholder.svg">
        <span data-build-name>${escapeHtml(character.name)}</span><span class="build-chevron" aria-hidden="true"></span></summary>
        <div class="build-history"></div>
    </details>`).join('');
    document.getElementById('profile-builds-empty').hidden = Boolean(characters.length);
    [...list.children].forEach((element, index) => {
        rows.set(element.dataset.avatar, { element, character: characters[index], content: element.lastElementChild });
    });
    dialog.showModal();
    dialog.scrollTop = 0;
}

export function closeBuildManager() {
    session = undefined;
    hidePreview();
    if (dialog.open) dialog.close();
    list.replaceChildren();
}

const historyPath = (target, row) => `/account/profiles/${target.uid}/builds/${row.element.dataset.avatar}`;

async function loadHistory(target, row) {
    if (row.loading) return;
    row.loading = true;
    row.error = null;
    renderHistory(row);
    try {
        const data = await signedRequest(historyPath(target, row), {}, target.context);
        if (!Array.isArray(data?.builds)) throw new Error('invalid-build-history');
        row.data = data;
    } catch (error) {
        if (error.status === 404 && error.message === 'build-not-found') row.data = { builds: [] };
        else row.error = error.status === 404 ? 'historyUnavailable' : 'loadError';
    } finally {
        row.loading = false;
        if (target === session) renderHistory(row);
    }
}

async function selectBuild(target, row, buildId, onBuildChanged) {
    if (!row.data || row.saving || row.data.selectedBuildId === buildId) return;
    row.saving = true;
    row.message = 'saving';
    updateHistoryStatus(row);
    try {
        const { selectedBuildId, visibleBuildId, character } = await signedRequest(historyPath(target, row), {
            method: 'PUT', body: { buildId },
        }, target.context);
        Object.assign(row.data, { selectedBuildId, visibleBuildId });
        row.character = character;
        const visibleBuild = row.data.builds.find(build => build.id === visibleBuildId);
        if (visibleBuild) visibleBuild.character = character;
        row.message = 'saved';
        if (target.context === activeAccount()) onBuildChanged(target.uid, character);
        if (!visibleBuild && target === session) await loadHistory(target, row);
    } catch {
        row.message = 'saveError';
    } finally {
        const restoreFocus = row.content.contains(document.activeElement);
        row.saving = false;
        if (target === session) {
            renderHistory(row);
            if (restoreFocus) {
                const pressed = [...row.content.querySelectorAll('[data-build-select]')].find(button => button.dataset.buildSelect === buildId);
                (pressed ?? row.content.querySelector('[aria-pressed="true"]') ?? row.element.firstElementChild).focus({ preventScroll: true });
            }
        }
    }
}

function updateHistoryStatus(row) {
    row.content.querySelectorAll('[data-build-select]').forEach(button => {
        button.setAttribute('aria-disabled', String(Boolean(row.saving)));
    });
    const status = row.content.querySelector('[data-build-status]');
    if (status) status.textContent = row.message ? label(row.message) : '';
}

function renderHistory(row) {
    if (previewAnchor && row.content.contains(previewAnchor)) hidePreview();
    const { builds = [], selectedBuildId, visibleBuildId } = row.data ?? {};
    const entries = builds.some(build => build.id === visibleBuildId)
        ? builds
        : [{ id: null, character: row.character }, ...builds];
    const dateFormat = new Intl.DateTimeFormat(getCurrentLanguage(), { dateStyle: 'medium', timeStyle: 'short' });
    const numbers = new Intl.NumberFormat(getCurrentLanguage(), { maximumFractionDigits: 1 });
    row.pieces = new Map();
    const mode = builds.length ? `<div class="build-mode">
        <span>${escapeHtml(label(selectedBuildId ? 'pinned' : 'automatic'))}</span>
        ${selectedBuildId ? `<button type="button" class="build-text-button" data-build-select="">${escapeHtml(label('useLatest'))}</button>` : ''}
        <p role="status" data-build-status></p>
    </div>` : '';
    const historyStatus = row.loading || row.error ? `<div class="build-history-status">
        <p role="status">${escapeHtml(label(row.loading ? 'loading' : row.error))}</p>
        ${row.error ? `<button type="button" class="build-text-button" data-build-retry>${escapeHtml(label('retry'))}</button>` : ''}
    </div>` : '';
    row.content.innerHTML = mode + entries.map(build => renderBuild(build, visibleBuildId, selectedBuildId, dateFormat, numbers, row.pieces)).join('') + historyStatus;
    updateHistoryStatus(row);
}

function renderBuild({ id, importedAt, character }, visibleBuildId, selectedBuildId, dateFormat, numbers, pieces) {
    const { equipList, equippedWeapon, fightPropMap } = normalizeCharacter(character);
    const artifacts = new Map(getArtifacts({ equipList }).map(artifact => [artifact.type, artifact]));
    const weaponImage = equippedWeapon?.icon || getArtifactPieceImage(equipList.find(item => item?.weapon)?.flat?.icon);
    const date = new Date(importedAt);
    const hasDate = importedAt && Number.isFinite(+date);
    const isCurrent = id === null;
    const dateLabel = hasDate ? dateFormat.format(date) : label(isCurrent ? 'current' : 'unknownDate');
    const isVisible = isCurrent || id === visibleBuildId;
    const action = label(isVisible ? (isCurrent || selectedBuildId ? 'visible' : 'pinLatest') : 'makeVisible');
    const stats = characterStats.flatMap(([key, icon, name, percent], index) => {
        const value = fightPropMap[key];
        if (!Number.isFinite(value) || (index >= 7 && value === 0)) return [];
        const stat = t(`character.stats.${name}`);
        const formatted = percent ? `${numbers.format(value * 100)}%` : numbers.format(Math.round(value));
        const image = index < 7 ? `${icon}.webp` : `${icon}.png`;
        return `<span title="${escapeHtml(stat)}"><img src="./assets/attributes/${image}" alt="${escapeHtml(stat)}">${formatted}</span>`;
    });
    return `<article class="build-entry">
        <div class="build-entry-header">
            ${hasDate ? `<time datetime="${escapeHtml(importedAt)}">${escapeHtml(dateLabel)}</time>` : `<span>${escapeHtml(dateLabel)}</span>`}
            <button type="button" class="build-visibility" ${isCurrent ? 'disabled' : `data-build-select="${escapeHtml(id)}"`} aria-pressed="${isVisible}"
                aria-label="${escapeHtml(`${action} · ${dateLabel}`)}" title="${escapeHtml(action)}">
                ${eyeIcon}${isVisible ? `<span>${escapeHtml(label('visible'))}</span>` : ''}</button>
        </div>
        <div class="build-equipment">
            <span class="build-piece build-weapon" title="${escapeHtml(equippedWeapon?.name ?? label('emptySlot', { slot: t('character.weapon') }))}">
                ${weaponImage ? `<img src="${escapeHtml(weaponImage)}" alt="${escapeHtml(equippedWeapon.name)}" loading="lazy">` : '<span aria-hidden="true">—</span>'}
            </span>
            ${artifactSlots.map(([slot, icon]) => {
                const artifact = artifacts.get(getArtifactTypeParced(slot));
                const fallback = `./assets/artifacts/${icon}.webp`;
                if (!artifact) return `<span class="build-piece build-piece-empty" title="${escapeHtml(label('emptySlot', { slot: getArtifactTypeLabel(slot) }))}">
                    <img src="${fallback}" alt="${escapeHtml(label('emptySlot', { slot: getArtifactTypeLabel(slot) }))}"></span>`;
                const key = `${id}-${slot}`;
                pieces.set(key, artifact);
                return `<button type="button" class="build-piece" data-build-piece="${escapeHtml(key)}"
                    aria-label="${escapeHtml(`${artifact.typeLabel} · ${artifact.set} +${artifact.level}`)}">
                    <img src="${escapeHtml(artifact.image || fallback)}" data-fallback="${fallback}" alt="" loading="lazy"></button>`;
            }).join('')}
        </div>
        ${stats.length ? `<div class="build-stats" role="group" aria-label="${escapeHtml(t('sections.attributes'))}">${stats.join('')}</div>` : ''}
    </article>`;
}

function showPreview(anchor) {
    clearTimeout(previewTimer);
    if (previewAnchor === anchor) return;
    const row = session?.rows.get(anchor.closest('[data-avatar]').dataset.avatar);
    const artifact = row?.pieces?.get(anchor.dataset.buildPiece);
    if (!artifact) return;
    hidePreview();
    const numbers = new Intl.NumberFormat(getCurrentLanguage(), { maximumFractionDigits: 1 });
    const statValue = (name, value) => `${numbers.format(value)}${flatStats.has(name) ? '' : '%'}`;
    preview.innerHTML = `<div class="build-preview-heading">
        ${artifact.image ? `<img src="${escapeHtml(artifact.image)}" alt="">` : ''}
        <div><small>${escapeHtml(artifact.typeLabel)} · +${artifact.level}</small><strong>${escapeHtml(artifact.set)}</strong></div>
    </div>
    <dl><div class="build-preview-main"><dt>${escapeHtml(artifact.mainStat)}</dt>
        <dd>${escapeHtml(statValue(artifact.mainStat, artifact.mainStatValue))}</dd></div>
        ${artifact.subStats.map(stat => `<div><dt>${escapeHtml(stat.subStatName)}</dt>
            <dd>${escapeHtml(statValue(stat.subStatName, stat.totalValue))}</dd></div>`).join('')}
    </dl>`;
    previewAnchor = anchor;
    anchor.setAttribute('aria-describedby', preview.id);
    preview.showPopover();
    const bounds = anchor.getBoundingClientRect();
    const width = preview.offsetWidth;
    const height = preview.offsetHeight;
    const below = bounds.bottom + height + 8 <= document.documentElement.clientHeight;
    preview.style.left = `${Math.max(8, Math.min(bounds.left + (bounds.width - width) / 2, document.documentElement.clientWidth - width - 8))}px`;
    preview.style.top = `${below ? bounds.bottom + 5 : Math.max(8, bounds.top - height - 5)}px`;
}

function queuePreviewHide() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(hidePreview, 140);
}

function hidePreview() {
    clearTimeout(previewTimer);
    if (!previewAnchor) return;
    previewAnchor.removeAttribute('aria-describedby');
    previewAnchor = undefined;
    preview.hidePopover();
}
