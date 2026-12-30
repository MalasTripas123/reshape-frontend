import { initializePlanner, initPlannerEvents, renderPlanner, refreshPlanner, plannerTitle, getPlannerRollGoals, getPlannerComparisons, rollGoalLabel, PLANNER_CHANGE_EVENT, loadPlannerSettings, savePlannerSettings } from './attribute-planner.js';
import { ROLL_TIERS } from '../domain/attribute-planner.js';
import { applyRollGoals } from '../domain/roll-goals.js';
import {
    currentSelectedChar,
    selectedFilterStats,
    elementalCupEnabled,
    setElementalCupEnabled
} from '../state.js';
import { getArtifacts, applyRVValues } from './character.js';
import {
    analyzeArtifact,
    calculateMaxRolls,
    countArtifactStats,
} from '../domain/maximizer-calculator.js';
import { t } from './language.js';
import { escapeHtml } from './html.js';
import { statRollCounts, statValueTotals } from '../domain/artifact-summary.js';
import { initReshapeEvents, refreshReshape, renderReshape } from './artifact-reshape.js';

function getStatFilters() {
    return [
        { name: t('maximizer.filters.hp'), id: 'HP%' },
        { name: t('maximizer.filters.attack'), id: 'ATK%' },
        { name: t('maximizer.filters.defense'), id: 'DEF%' },
        { name: t('maximizer.filters.critRate'), id: 'CR' },
        { name: t('maximizer.filters.critDamage'), id: 'CD' },
        { name: t('maximizer.filters.mastery'), id: 'EM' },
        { name: t('maximizer.filters.recharge'), id: 'ER' }
    ];
}

function renderStatFilterTotal(id, total, unit = '') {
    const icon = id.replace(/%$/, '');
    return `<span class="stat-filter-total">
        <img src="./assets/attributes/${icon}.webp" alt="" width="16" height="16">
        ${total ?? 0}${unit}
    </span>`;
}

const artifactIcons = {
    Flor: 'flower',
    Pluma: 'plume',
    Reloj: 'sands',
    Copa: 'goblet',
    Corona: 'circlet',
};

export let selectedBuild;

function setSummaryHelp(button, open) {
    button.setAttribute('aria-expanded', String(open));
    if (button.matches('.artifact-summary-perfection')) button.toggleAttribute('data-help-dismissed', !open);
}

function hoverStatFrom(target) {
    if (!(target instanceof Element)) return null;
    const source = target.closest('.substat[data-stat], .toggle-stat-btn[data-id]');
    const stat = source?.dataset.stat ?? source?.dataset.id;
    return stat && stat !== 'goblet' ? stat : null;
}

function highlightMatchingSubstats(stat) {
    document.querySelectorAll('.substat[data-stat]').forEach(row => {
        row.classList.toggle('hovered-substat', row.dataset.stat === stat);
    });
}

export function initMaximizerEvents() {
    initPlannerEvents();
    initReshapeEvents();
    document.addEventListener(PLANNER_CHANGE_EVENT, () => {
        refreshGoalAnalysis();
        refreshReshape();
    });
    // Delegation also covers artifact cards and filters rendered after a character change.
    document.addEventListener('mouseover', event => {
        highlightMatchingSubstats(hoverStatFrom(event.target));
        const trigger = event.target.closest('.artifact-summary-perfection');
        if (trigger && !trigger.contains(event.relatedTarget)) {
            trigger.removeAttribute('data-help-dismissed');
        }
    });
    document.addEventListener('mouseout', event => {
        highlightMatchingSubstats(hoverStatFrom(event.relatedTarget));
    });
    window.addEventListener('blur', () => highlightMatchingSubstats(null));
    document.addEventListener('focusin', event => {
        event.target.closest('.artifact-summary-perfection')?.removeAttribute('data-help-dismissed');
    });
    document.addEventListener('click', (e) => {
        const help = e.target.closest('.artifact-summary-help');
        const popup = e.target.closest('.artifact-summary-popup');
        document.querySelectorAll('.artifact-summary-help[aria-expanded="true"]').forEach(button => {
            if (button !== help && button.getAttribute('aria-controls') !== popup?.id) {
                setSummaryHelp(button, false);
            }
        });
        if (help) {
            setSummaryHelp(help, help.getAttribute('aria-expanded') !== 'true');
            return;
        }

        const tab = e.target.closest('[data-maximizer-tab]');
        if (tab) {
            activateMaximizerTab(tab);
            return;
        }

        const statButton = e.target.closest('.toggle-stat-btn');
        if (!statButton) return;

        const stat = statButton.dataset.id;
        if (stat === 'goblet') {
            toggleCup();
            return;
        }

        toggleFilter(stat);
    });

    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
            document.querySelectorAll('.artifact-summary-metric:is(:hover, :focus-within) .artifact-summary-perfection, .artifact-summary-help[aria-expanded="true"]')
                .forEach(button => setSummaryHelp(button, false));
        }
        const tab = event.target.closest('[data-maximizer-tab]');
        if (!tab || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();

        const tabs = maximizerTabs(tab);
        const direction = event.key === 'ArrowLeft' ? -1 : 1;
        const adjacentIndex = (tabs.indexOf(tab) + direction + tabs.length) % tabs.length;
        const target = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs.at(-1) : tabs[adjacentIndex];
        activateMaximizerTab(target);
        target.focus();
    });

    document.addEventListener('change', (e) => {
        if (e.target.closest('.build-select')) {
            selectBuild();
        }
    });
}

function maximizerTabs(tab) {
    return [...tab.closest('[role="tablist"]').querySelectorAll('[data-maximizer-tab]')];
}

function activateMaximizerTab(selected) {
    for (const tab of maximizerTabs(selected)) {
        const active = tab === selected;
        tab.setAttribute('aria-selected', String(active));
        tab.tabIndex = active ? 0 : -1;
        document.getElementById(tab.getAttribute('aria-controls')).hidden = !active;
    }
    if (selected.dataset.maximizerTab === 'planner') refreshPlanner();
    if (selected.dataset.maximizerTab === 'reshape') refreshReshape();
}

export function renderMaximizerSection(activeTab = 'analysis') {
    const artifacts = getArtifacts();
    const saved = loadPlannerSettings();
    const buildOptions = fillBuilds(saved?.selection);
    initializePlanner(artifacts, saved?.simulation);
    const rollCounts = statRollCounts(artifacts);
    const totals = statValueTotals(artifacts);
    const tabs = [
        ['analysis', t('maximizer.efficiencyTitle')],
        ['planner', plannerTitle()],
        ['reshape', t('maximizer.reshapeTitle')],
    ];
    return `
        <div class="maximizer-section">
            <div class="panel-frame" aria-hidden="true"><span></span><span></span><span></span></div>
            <div style="display: flex; flex-direction: row;">
                <div class="artif-header-icon" style="background-image: url('./assets/artifacts/artifacts.webp')"></div>
                <h3 class="section-title" id="maximizer-section-title">${t('sections.maximizer')}</h3>
            </div>
            <div id="planner-account-actions" class="planner-account-actions" hidden></div>

            <div class="build-selector-container">
                <label for="build-presets">${t('maximizer.presets')}</label>
                <select id="build-presets" class="build-select">
                    ${buildOptions}
                </select>
            </div>
            
            <div class="maximizer-grid">
                ${getStatFilters().map(s => `
                    <div class="stat-filter-option">
                    <button class="toggle-stat-btn ${selectedFilterStats.has(s.id) ? 'active' : ''}" data-id="${s.id}">
                        <span class="stat-filter-heading">${s.name}<span class="stat-roll-count">×${rollCounts[s.id] ?? 0}</span></span>
                        ${renderStatFilterTotal(s.id, totals[s.id], s.id === 'EM' ? '' : '%')}
                    </button>
                    <span class="stat-goal-indicator" data-stat-goal="${s.id}" hidden></span>
                    </div>
                `).join('')}
            </div>
            
            <div class="maximizer-secondary-controls">
                ${['HP', 'ATK', 'DEF'].map(id => `
                    <div class="stat-filter-option">
                    <button class="toggle-stat-btn flat-stat-btn ${selectedFilterStats.has(id) ? 'active' : ''}" data-id="${id}">
                        <span class="stat-filter-heading">${t('maximizer.filters.' + id)}<span class="stat-roll-count">×${rollCounts[id] ?? 0}</span></span>
                        ${renderStatFilterTotal(id, totals[id])}
                    </button>
                    <span class="stat-goal-indicator" data-stat-goal="${id}" hidden></span>
                    </div>`).join('')}
                <button class="toggle-stat-btn ${elementalCupEnabled ? 'active' : ''}" data-id="goblet">${t('maximizer.elementalGoblet')}</button>
            </div>
        </div>

        <div class="maximizer-tabs" role="tablist" aria-label="${t('sections.maximizer')}">
            ${tabs.map(([id, title]) => `<button type="button" role="tab" id="maximizer-tab-${id}" data-maximizer-tab="${id}" aria-controls="maximizer-panel-${id}" aria-selected="${activeTab === id}" tabindex="${activeTab === id ? 0 : -1}">${title}</button>`).join('')}
        </div>
        <div class="maximizer-workspace">
            <div class="panel-frame" aria-hidden="true"><span></span><span></span><span></span></div>
            <div id="maximizer-panel-analysis" class="breakdown-column" role="tabpanel" aria-labelledby="maximizer-tab-analysis" ${activeTab === 'analysis' ? '' : 'hidden'}>
                <div id="vertical-breakdown-container">${renderVerticalBreakdown()}</div>
            </div>
            <div id="maximizer-panel-planner" role="tabpanel" aria-labelledby="maximizer-tab-planner" ${activeTab === 'planner' ? '' : 'hidden'}>${renderPlanner()}</div>
            <div id="maximizer-panel-reshape" role="tabpanel" aria-labelledby="maximizer-tab-reshape" tabindex="0" ${activeTab === 'reshape' ? '' : 'hidden'}>
                ${renderReshape(artifacts)}
            </div>
        </div>
    `;
}

export function renderArtifactSummary() {
    return `
        <div class="artifact-summary" id="artifact-summary">
            <div class="artifact-summary-metric">
                <span class="artifact-summary-label">${t('maximizer.substats')}
                    <button class="artifact-summary-help artifact-summary-info" type="button" aria-label="${t('maximizer.calculationHelp')}" aria-controls="artifact-summary-calculation-help" aria-expanded="false">ⓘ</button>
                </span>
                <span class="artifact-summary-value"><strong data-summary-value="substats"></strong> / <span data-summary-value="maxSubstats"></span></span>
                <div class="artifact-summary-popup" id="artifact-summary-calculation-help">
                    <p>${t('maximizer.rollEfficiencyHelp')}</p>
                    <p>${t('maximizer.fourStatsHelp')}</p>
                    <p>${t('maximizer.balanceHelp')}</p>
                </div>
            </div>
            <div class="artifact-summary-metric">
                <span class="artifact-summary-label">${t('maximizer.efficiency')}</span>
                <span class="artifact-summary-value"><strong data-summary-value="efficiency"></strong> / <span data-summary-value="maxEfficiency"></span></span>
            </div>
            <div class="artifact-summary-metric">
                <button class="artifact-summary-help artifact-summary-perfection" type="button" aria-labelledby="artifact-summary-perfection-label artifact-summary-perfection-value" aria-describedby="artifact-summary-perfection-help" aria-controls="artifact-summary-perfection-help" aria-expanded="false">
                    <span class="artifact-summary-label" id="artifact-summary-perfection-label">${t('maximizer.perfection')}</span>
                    <strong class="artifact-summary-value" id="artifact-summary-perfection-value" data-summary-value="perfection"></strong>
                </button>
                <div class="artifact-summary-popup" id="artifact-summary-perfection-help" role="tooltip">
                    <p>${t('maximizer.perfectionWithQuality')}: <strong data-summary-value="perfection"></strong></p>
                    <p>${t('maximizer.perfectionNoQuality')}: <strong data-summary-value="perfectionNoQuality"></strong></p>
                </div>
            </div>
        </div>
    `;
}

export function artifactSummaryValues() {
    const maxRolls = calculateMaxRolls(selectedFilterStats, elementalCupEnabled).totalRollsMaximos;
    const { count, rollQuality } = countStats();
    const percent = value => `${maxRolls ? Number((value / maxRolls).toFixed(1)) : 0}%`;
    return {
        substats: count,
        maxSubstats: maxRolls,
        efficiency: `${rollQuality}%`,
        maxEfficiency: `${maxRolls * 100}%`,
        perfection: percent(rollQuality),
        perfectionNoQuality: percent(count * 100),
    };
}

function updateArtifactSummary(output) {
    const values = artifactSummaryValues();
    output.querySelectorAll('[data-summary-value]').forEach(element => {
        element.textContent = values[element.dataset.summaryValue];
    });
}

function renderVerticalBreakdown() {
    const artifacts = applyRollGoals(getArtifacts(), getPlannerRollGoals());

    return artifacts.map((artifact) => {
        const analysis = analyzeArtifact(artifact, selectedFilterStats, elementalCupEnabled);
        const statIsUseful = getMainStatMarker(artifact, analysis.mainStatUseful);
        const icon = `url('./assets/artifacts/${artifactIcons[artifact.type]}.webp')`;
        const excluded = artifact.subStats.reduce((sum, stat) => sum + (stat.excludedRolls ?? 0), 0);

        return `
        <div class="gear-row-analisys">
            <div class="gear-section-lateral gear-piece-summary">
                <span class="analysis-subs-count" aria-label="${t('maximizer.usefulRolls', { current: analysis.currentRolls, max: analysis.currentMaxRolls })}">SUBS ${analysis.currentRolls}/${analysis.currentMaxRolls}</span>
                <div class="gear-icon-sm" style="background-image: ${icon}"></div>
                <div class="grid-column align-left">
                    <span class="analysis-label">${artifact.typeLabel ?? artifact.type}</span>
                    <span class="analysis-val">${artifact.mainStat}: ${artifact.mainStatValue} ${statIsUseful}</span>
                    <span class="analysis-label">${t('maximizer.initialSubs')}: ${analysis.initialSubstats}</span>
                    ${excluded ? `<span class="analysis-label goal-excess">${t('maximizer.excludedRolls', { count: excluded })}</span>` : ''}
                </div>
            </div>

            <div class="gear-section-central">
                <div class="analysis-grid">
                    <div class="grid-column align-right">
                        <span class="analysis-label">${t('maximizer.currentRv')}</span>
                        <span class="analysis-val">${analysis.currentRv}%</span>
                        <span class="analysis-label">(${analysis.currentPiecePercent}% ${t('maximizer.piecePercent')})</span>
                        <span class="analysis-label">(${analysis.theoreticalTotalPercent}% ${t('maximizer.totalPercent')})</span>
                    </div>

                    <div class="grid-separator">/</div>

                    <div class="grid-column align-center">
                        <span class="analysis-label">${t('maximizer.maxPieceRv')}</span>
                        <span class="analysis-val">${analysis.currentMaxRolls * 100}%</span>
                        <span class="analysis-label">(${analysis.maxPiecePercentOfTotal}% ${t('maximizer.totalPercent')})</span>
                        <span class="analysis-label">&nbsp;</span>
                    </div>

                    <div class="grid-separator">/</div>

                    <div class="grid-column align-left">
                        <span class="analysis-label">${t('maximizer.theoreticalRv')}</span>
                        <span class="analysis-val">${analysis.theoreticalMaxRolls * 100}%</span>
                        <span class="analysis-label">&nbsp;</span>
                        <span class="analysis-label">&nbsp;</span>
                    </div>
                </div>
            </div>

            <div class="gear-section-lateral">
                <div class="subs-container">
                    <div class="subs-default">
                        ${analysis.usefulSubstats.map(renderSubstatSummary).join('')}
                    </div>

                    <div class="subs-hover">
                        ${analysis.usefulSubstats.map(renderSubstatHover).join('')}
                        <div class="hover-detail-row">
                            <span class="analysis-label">${t('maximizer.totalRv')}</span>
                            <span class="analysis-val" style="font-size: 0.7rem; color: #4ade80;">${analysis.currentRv}%</span>
                        </div>
                    </div>
                </div>
            </div>
        </div>`;
    }).join('');
}

function renderSubstatSummary(subStat) {
    return `<span class="analysis-label r">&#10022; ${subStat.name}: ${subStat.totalValue.toFixed(1)} - RV: ${subStat.totalRollValue}%</span><br>`;
}

function renderSubstatHover(subStat) {
    const upgradesText = subStat.upgrades.map(up => ` +${up.value} (${up.rv}%)`).join('');

    return `
        <div class="hover-detail-row">
            <span class="analysis-label">&#10022; ${subStat.name}: ${subStat.totalValue.toFixed(1)} - RV: ${subStat.totalRollValue}%</span>
            <span class="analysis-val" style="font-size: 0.7rem;">${upgradesText}</span>
        </div>`;
}

function getMainStatMarker(artifact, isUseful) {
    if (artifact.type === 'Flor' || artifact.type === 'Pluma') return '';
    return isUseful ? '&#10003;' : '&#10007;';
}

function applyBuild(build) {
    selectedBuild = build;
    selectedFilterStats.clear();
    build?.stats.filter(stat => !['HP', 'ATK', 'DEF'].includes(stat)).forEach(stat => selectedFilterStats.add(stat));
    setElementalCupEnabled(build?.goblet === '');
}

function fillBuilds(savedSelection) {
    const builds = currentSelectedChar.builds ?? [];
    if (Array.isArray(savedSelection?.stats)) {
        selectedBuild = builds.find(build => build.id === savedSelection.preset);
        selectedFilterStats.clear();
        for (const stat of savedSelection.stats) {
            if (typeof stat === 'string' && Object.hasOwn(ROLL_TIERS, stat)) selectedFilterStats.add(stat);
        }
        setElementalCupEnabled(savedSelection.elementalCup === true);
    } else {
        applyBuild(builds[0]);
    }

    const options = builds
        .map(b => `<option class="build-presets-opt" value="${escapeHtml(b.id)}"${b === selectedBuild ? ' selected' : ''}>${escapeHtml(b.nombre)}</option>`)
        .join('');

    return `
        ${options}
        <option class="build-presets-opt" value="custom"${selectedBuild ? '' : ' selected'}>${t(builds.length ? 'maximizer.custom' : 'maximizer.noPresets')}</option>
    `;
}

function selectBuild() {
    const buildSelect = document.getElementById('build-presets');
    if (!buildSelect) return;
    if (buildSelect.value === 'custom') {
        selectedBuild = undefined;
        savePlannerSettings();
        return;
    }

    applyBuild((currentSelectedChar.builds ?? []).find(b => b.id === buildSelect.value));
    refreshMaximizerSection();
}

function toggleFilter(stat) {
    const buildSelect = document.getElementById('build-presets');
    if (buildSelect) buildSelect.value = 'custom';
    selectedBuild = undefined;

    if (selectedFilterStats.has(stat)) selectedFilterStats.delete(stat);
    else selectedFilterStats.add(stat);

    refreshMaximizerSection();
}

function toggleCup() {
    setElementalCupEnabled(!elementalCupEnabled);
    refreshMaximizerSection();
}

export function countStats() {
    return countArtifactStats(applyRollGoals(getArtifacts(), getPlannerRollGoals()), selectedFilterStats, elementalCupEnabled);
}

function refreshGoalAnalysis() {
    const output = document.getElementById('artifact-summary');
    if (!output) return;
    const comparisons = getPlannerComparisons();
    updateArtifactSummary(output);
    document.getElementById('vertical-breakdown-container').innerHTML = renderVerticalBreakdown();
    applyRVValues();
    document.querySelectorAll('[data-stat-goal]').forEach(badge => {
        const comparison = comparisons[badge.dataset.statGoal];
        badge.hidden = !comparison;
        badge.textContent = rollGoalLabel(comparison);
        badge.classList.toggle('goal-excess', Boolean(comparison?.excess));
        badge.classList.toggle('goal-missing', Boolean(comparison?.missing));
    });
}

function refreshMaximizerSection() {
    refreshPlanner();
    savePlannerSettings();
    const btns = document.querySelectorAll('.toggle-stat-btn');
    btns.forEach(btn => {
        const stat = btn.dataset.id;
        if (stat === 'goblet') {
            btn.classList.toggle('active', elementalCupEnabled);
            return;
        }
        btn.classList.toggle('active', selectedFilterStats.has(stat));
    });
}
