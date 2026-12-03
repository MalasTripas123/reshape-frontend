import { currentPlayerId, currentSelectedChar, selectedFilterStats } from '../state.js';
import { currentUsefulRolls, estimateReshape, RESHAPE_GUARANTEES, reshapeUpgradeCount } from '../domain/artifact-reshape.js';
import { FLAT_STATS } from '../domain/attribute-planner.js';
import { getArtifactTypeLabel, getArtifactTypeParced } from '../parcing/artifact-properties.js';
import { escapeHtml } from './html.js';
import { getCurrentLanguage, t } from './language.js';

let characterKey;
let eligibleArtifacts = [];
let selectedSlot;
let guarantee = RESHAPE_GUARANTEES[0];
const chosenPairs = new Map();
const artifactSlots = [
    ['EQUIP_BRACER', 'flower'], ['EQUIP_NECKLACE', 'plume'], ['EQUIP_SHOES', 'sands'],
    ['EQUIP_RING', 'goblet'], ['EQUIP_DRESS', 'circlet'],
];
const statLabels = {
    HP: 'HP', ATK: 'ATK', DEF: 'DEF', 'HP%': 'hp', 'ATK%': 'attack', 'DEF%': 'defense',
    CR: 'critRate', CD: 'critDamage', EM: 'mastery', ER: 'recharge',
};

const text = (key, values) => t(`reshape.${key}`, values);
const selectedArtifact = () => eligibleArtifacts.find(artifact => artifact.type === selectedSlot);
const artifactLabel = artifact => `${artifact.typeLabel} · ${artifact.set}`;
const enhancementLabel = count => text(count === 1 ? 'oneEnhancement' : 'enhancements', { count });

function pieceButtons(artifacts) {
    const bySlot = new Map(artifacts.map(artifact => [artifact.type, artifact]));
    return artifactSlots.map(([equipType, icon]) => {
        const slot = getArtifactTypeParced(equipType);
        const artifact = bySlot.get(slot);
        const label = getArtifactTypeLabel(equipType);
        const enabled = eligibleArtifacts.includes(artifact);
        const fallback = `./assets/artifacts/${icon}.webp`;
        const iconUrl = artifact?.image ?? '';
        const localIcon = iconUrl ? `./assets/artifacts/sets/${iconUrl.split('/').at(-1)}` : fallback;
        const description = [artifact ? artifactLabel(artifact) : label,
            enabled ? '' : text(artifact ? 'unavailablePiece' : 'emptySlot')].filter(Boolean).join(' · ');

        return `<button type="button" class="reshape-piece" data-reshape-slot="${slot}" aria-pressed="${selectedSlot === slot}" aria-label="${escapeHtml(description)}" title="${escapeHtml(description)}" ${enabled ? '' : 'disabled'}>
            <img src="${escapeHtml(localIcon)}" alt=""${iconUrl ? ` data-reshape-icon-url="${escapeHtml(iconUrl)}" data-reshape-icon-fallback="${fallback}"` : ''}>
        </button>`;
    }).join('');
}

function guaranteeControl(disabled) {
    return `<div class="reshape-guarantee">
        <label for="reshape-guarantee">${text('guarantee')}</label>
        <input type="range" id="reshape-guarantee" min="${RESHAPE_GUARANTEES[0]}" max="${RESHAPE_GUARANTEES.at(-1)}" step="1" value="${guarantee}" aria-valuetext="${enhancementLabel(guarantee)}" ${disabled ? 'disabled' : ''}>
        <div class="reshape-guarantee-ticks" aria-hidden="true">
            ${RESHAPE_GUARANTEES.map(count => `<span data-reshape-tick="${count}" class="${count === guarantee ? 'active' : ''}">${count}</span>`).join('')}
        </div>
    </div>`;
}

function priorityStats(artifact) {
    return chosenPairs.get(artifact.type) ?? new Set(artifact.subStats
        .map(stat => stat.subStatName).filter(stat => selectedFilterStats.has(stat)).slice(0, 2));
}

function percent(value) {
    const format = new Intl.NumberFormat(getCurrentLanguage(), { style: 'percent', maximumFractionDigits: 2 });
    if (value > 0 && value < 0.0001) return `<${format.format(0.0001)}`;
    if (value < 1 && value > 0.9999) return `>${format.format(0.9999)}`;
    return format.format(value);
}

function rvChance({ min, max }) {
    return min === max ? percent(min) : `${percent(min)} – ${percent(max)}`;
}

function substatOptions(artifact) {
    const format = new Intl.NumberFormat(getCurrentLanguage(), { maximumFractionDigits: 1 });
    return artifact.subStats.map(stat => {
        const name = t(`maximizer.filters.${statLabels[stat.subStatName]}`);
        const value = format.format(stat.totalValue) + (FLAT_STATS.has(stat.subStatName) ? '' : '%');
        const upgrades = stat.upgrades.length - 1;
        return `<label class="reshape-substat">
            <span class="reshape-substat-count${upgrades ? '' : ' is-zero'}" title="${enhancementLabel(upgrades)}" aria-hidden="true">${upgrades || '·'}</span>
            <strong>${escapeHtml(name)}</strong>
            <span class="reshape-substat-value">${value}</span>
            <input type="checkbox" name="reshape-priority" value="${escapeHtml(stat.subStatName)}" aria-label="${escapeHtml(`${name}, ${value}, ${enhancementLabel(upgrades)}`)}">
        </label>`;
    }).join('');
}

function renderEstimate(artifact, estimate) {
    const current = currentUsefulRolls(artifact, selectedFilterStats);
    const baseline = text('baseline', { useful: current.upgrades, total: reshapeUpgradeCount(artifact), rv: current.rv });
    if (!estimate) return `<p>${baseline}</p><p class="reshape-note">${text('choosePair')}</p>`;

    return `<p>${baseline}</p>
        <dl class="reshape-metrics">
            <div><dt>${text('gain')}</dt><dd>${escapeHtml(percent(estimate.rolls.gain))}</dd></div>
            <div><dt>${text('tie')}</dt><dd>${escapeHtml(percent(estimate.rolls.tie))}</dd></div>
            <div><dt>${text('loss')}</dt><dd>${escapeHtml(percent(estimate.rolls.loss))}</dd></div>
            <div><dt>${text('higherRv')}</dt><dd>${escapeHtml(rvChance(estimate.rv))}</dd></div>
        </dl>
        ${estimate.rv.min !== estimate.rv.max ? `<p class="reshape-note">${text('rvRange')}</p>` : ''}`;
}

function renderComparison(selectedEstimate) {
    return `<div class="reshape-comparison-table"><table>
        <thead><tr><th scope="col">${text('piece')}</th><th scope="col">${text('gain')}</th><th scope="col">${text('higherRv')}</th></tr></thead>
        <tbody>${eligibleArtifacts.map(artifact => {
            const pair = priorityStats(artifact);
            const estimate = artifact.type === selectedSlot ? selectedEstimate : estimateReshape(artifact, selectedFilterStats, pair, guarantee);
            return `<tr><th scope="row">${escapeHtml(artifactLabel(artifact))}<small>${estimate ? escapeHtml([...pair].join(' + ')) : text('choosePair')}</small></th>
                <td>${estimate ? escapeHtml(percent(estimate.rolls.gain)) : '—'}</td><td>${estimate ? escapeHtml(rvChance(estimate.rv)) : '—'}</td></tr>`;
        }).join('')}</tbody>
    </table></div>`;
}

export function renderReshape(artifacts) {
    const key = `${currentPlayerId}:${currentSelectedChar.avatarId}:${currentSelectedChar.skillDepotId ?? ''}`;
    if (key !== characterKey) {
        characterKey = key;
        selectedSlot = undefined;
        guarantee = RESHAPE_GUARANTEES[0];
        chosenPairs.clear();
    }
    eligibleArtifacts = artifacts.filter(artifact => artifact.type && reshapeUpgradeCount(artifact));
    const artifact = selectedArtifact() ?? eligibleArtifacts[0];
    selectedSlot = artifact?.type;

    return `<div class="reshape-simulator">
        <p class="reshape-note">${text('scope')}</p>
        <div class="reshape-controls">
            <div class="reshape-piece-picker">
                <span id="reshape-piece-label">${text('piece')}</span>
                <div class="reshape-pieces" role="group" aria-labelledby="reshape-piece-label">${pieceButtons(artifacts)}</div>
            </div>
            ${guaranteeControl(!artifact)}
        </div>
        ${artifact ? `<fieldset class="reshape-priorities" aria-describedby="reshape-priority-help">
            <legend>${text('priority')}</legend>
            <p class="reshape-note" id="reshape-priority-help">${text('priorityHelp')}</p>
            <div class="reshape-substats" id="reshape-substats">${substatOptions(artifact)}</div>
        </fieldset>
        <div class="reshape-results" id="reshape-results" aria-live="polite" aria-atomic="true"></div>
        ${eligibleArtifacts.length > 1 ? `<details class="reshape-comparison" id="reshape-comparison"><summary>${text('compare')}</summary><div id="reshape-comparison-results"></div></details>` : ''}
        <p class="reshape-note">${text('model')}</p>` : `<p class="reshape-note">${text('empty')}</p>`}
    </div>`;
}

export function refreshReshape() {
    const results = document.getElementById('reshape-results');
    if (!results || results.closest('[role="tabpanel"]').hidden) return;

    const artifact = selectedArtifact();
    const pair = priorityStats(artifact);
    for (const button of document.querySelectorAll('[data-reshape-slot]')) {
        button.setAttribute('aria-pressed', String(button.dataset.reshapeSlot === selectedSlot));
    }
    for (const input of document.querySelectorAll('#reshape-substats input')) {
        const useful = selectedFilterStats.has(input.value);
        input.checked = pair.has(input.value);
        input.disabled = pair.size === 2 && !input.checked;
        input.closest('label').classList.toggle('is-useful', useful);
        if (useful) input.setAttribute('aria-description', text('useful'));
        else input.removeAttribute('aria-description');
    }
    const estimate = estimateReshape(artifact, selectedFilterStats, pair, guarantee);
    results.innerHTML = renderEstimate(artifact, estimate);
    const comparison = document.getElementById('reshape-comparison');
    if (comparison?.open) document.getElementById('reshape-comparison-results').innerHTML = renderComparison(estimate);
}

export function initReshapeEvents() {
    document.addEventListener('click', ({ target }) => {
        const button = target.closest('[data-reshape-slot]');
        if (!button || button.disabled || button.dataset.reshapeSlot === selectedSlot) return;
        selectedSlot = button.dataset.reshapeSlot;
        document.getElementById('reshape-substats').innerHTML = substatOptions(selectedArtifact());
        refreshReshape();
    });
    document.addEventListener('input', ({ target }) => {
        if (target.id !== 'reshape-guarantee') return;
        guarantee = Number(target.value);
        target.setAttribute('aria-valuetext', enhancementLabel(guarantee));
        for (const tick of document.querySelectorAll('[data-reshape-tick]')) {
            tick.classList.toggle('active', Number(tick.dataset.reshapeTick) === guarantee);
        }
        refreshReshape();
    });
    document.addEventListener('change', ({ target }) => {
        if (!target.matches('#reshape-substats input')) return;
        const inputs = document.querySelectorAll('#reshape-substats input:checked');
        chosenPairs.set(selectedSlot, new Set([...inputs].map(input => input.value)));
        refreshReshape();
    });
    document.addEventListener('error', ({ target }) => {
        if (!(target instanceof HTMLImageElement)) return;
        const { reshapeIconUrl, reshapeIconFallback } = target.dataset;
        if (!reshapeIconFallback) return;
        delete target.dataset.reshapeIconUrl;
        if (!reshapeIconUrl) delete target.dataset.reshapeIconFallback;
        target.src = reshapeIconUrl || reshapeIconFallback;
    }, true);
    document.addEventListener('toggle', ({ target }) => {
        if (target.id === 'reshape-comparison' && target.open) refreshReshape();
    }, true);
}
