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

const artifactIcons = {
    Flor: 'flower',
    Pluma: 'plume',
    Reloj: 'sands',
    Copa: 'goblet',
    Corona: 'circlet',
};

export let selectedBuild;
const expandedSummaries = new Set();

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
    });
    document.addEventListener('mouseout', event => {
        highlightMatchingSubstats(hoverStatFrom(event.relatedTarget));
    });
    window.addEventListener('blur', () => highlightMatchingSubstats(null));
    document.addEventListener('click', (e) => {
        const tab = e.target.closest('[data-maximizer-tab]');
        if (tab) {
            activateMaximizerTab(tab);
            return;
        }

        const summaryToggle = e.target.closest('.summary-toggle');
        if (summaryToggle) {
            const card = summaryToggle.closest('[data-summary-card]');
            const expanded = card.classList.toggle('expanded');
            if (expanded) expandedSummaries.add(card.dataset.summaryCard);
            else expandedSummaries.delete(card.dataset.summaryCard);
            document.getElementById(summaryToggle.getAttribute('aria-controls')).hidden = !expanded;
            summaryToggle.textContent = expanded ? '−' : '+';
            summaryToggle.setAttribute('aria-expanded', String(expanded));
            summaryToggle.setAttribute('aria-label', `${t(expanded ? 'maximizer.collapseSummary' : 'maximizer.expandSummary')}: ${card.querySelector('h4').textContent}`);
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
            <div style="display: flex; flex-direction: row;">
                <div class="artif-header-icon" style="background-image: url('./assets/artifacts/artifacts.webp')"></div>
                <h3 class="section-title" id="maximizer-section-title">${t('sections.maximizer')}</h3>
            </div>
            
            <p style="font-size:0.8rem; color:var(--text-muted); margin-bottom:15px">${t('maximizer.description')}</p>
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
                        <span class="stat-filter-total">${totals[s.id] ?? 0}${s.id === 'EM' ? '' : '%'}</span>
                    </button>
                    <span class="stat-goal-indicator" data-stat-goal="${s.id}" hidden></span>
                    </div>
                `).join('')}
            </div>
            
            <div class="maximizer-secondary-row">
                <button class="toggle-stat-btn ${elementalCupEnabled ? 'active' : ''}" data-id="goblet">${t('maximizer.elementalGoblet')}</button>
                <div class="flat-stat-filters">
                    ${['HP', 'ATK', 'DEF'].map(id => `
                        <div class="stat-filter-option">
                        <button class="toggle-stat-btn flat-stat-btn ${selectedFilterStats.has(id) ? 'active' : ''}" data-id="${id}">
                            <span class="stat-filter-heading">${t('maximizer.filters.' + id)}<span class="stat-roll-count">×${rollCounts[id] ?? 0}</span></span>
                            <span class="stat-filter-total">${totals[id] ?? 0}</span>
                        </button>
                        <span class="stat-goal-indicator" data-stat-goal="${id}" hidden></span>
                        </div>`).join('')}
                </div>

            </div>

            <div class="summary-panel" id="maximizer-output">
                ${renderMaximizerData()}
            </div>

            <div class="maximizer-workspace">
                <div class="maximizer-tabs" role="tablist" aria-label="${t('sections.maximizer')}">
                    ${tabs.map(([id, title]) => `<button type="button" role="tab" id="maximizer-tab-${id}" data-maximizer-tab="${id}" aria-controls="maximizer-panel-${id}" aria-selected="${activeTab === id}" tabindex="${activeTab === id ? 0 : -1}">${title}</button>`).join('')}
                </div>
                <div id="maximizer-panel-analysis" class="breakdown-column" role="tabpanel" aria-labelledby="maximizer-tab-analysis" ${activeTab === 'analysis' ? '' : 'hidden'}>
                    <div id="vertical-breakdown-container">${renderVerticalBreakdown()}</div>
                </div>
                <div id="maximizer-panel-planner" role="tabpanel" aria-labelledby="maximizer-tab-planner" ${activeTab === 'planner' ? '' : 'hidden'}>${renderPlanner()}</div>
                <div id="maximizer-panel-reshape" role="tabpanel" aria-labelledby="maximizer-tab-reshape" tabindex="0" ${activeTab === 'reshape' ? '' : 'hidden'}>
                    ${renderReshape(artifacts)}
                </div>
            </div>
        </div>
    `;
}

function summaryHeader(key, titleKey) {
    const expanded = expandedSummaries.has(key);
    const title = t(titleKey);
    return `<div class="summary-card-header">
        <h4 id="summary-${key}-title">${escapeHtml(title)}</h4>
        <button class="summary-toggle" type="button" aria-controls="summary-${key}-details" aria-expanded="${expanded}" aria-label="${escapeHtml(`${t(expanded ? 'maximizer.collapseSummary' : 'maximizer.expandSummary')}: ${title}`)}">${expanded ? '−' : '+'}</button>
    </div>`;
}

function summaryMetric(labelKey, value) {
    return `<div class="summary-metric"><span class="label">${t(labelKey)}</span><span class="value">${value}</span></div>`;
}

function renderMaximizerData() {
    const theoreticalMax = calculateMaxRolls(selectedFilterStats, elementalCupEnabled).totalRollsMaximos;
    const foundSubs = countStats();
    const comparisons = Object.values(getPlannerComparisons());
    const excess = comparisons.reduce((sum, stat) => sum + stat.excess, 0);
    const missing = comparisons.reduce((sum, stat) => sum + stat.missing, 0);

    return `
        <div class="info-tile summary-card ${expandedSummaries.has('theoretical') ? 'expanded' : ''}" data-summary-card="theoretical" aria-labelledby="summary-theoretical-title">
            ${summaryHeader('theoretical', 'maximizer.theoreticalTitle')}
            <div class="summary-metrics">
                ${summaryMetric('maximizer.maxSubstats', theoreticalMax || 0)}
                ${summaryMetric('maximizer.maxEfficiency', `${theoreticalMax * 100}%`)}
            </div>
            <div class="summary-details summary-help" id="summary-theoretical-details" ${expandedSummaries.has('theoretical') ? '' : 'hidden'}>
                <span class="label">${t('maximizer.rollEfficiencyHelp')}</span>
                <span class="label">${t('maximizer.fourStatsHelp')}</span>
                <span class="label">${t('maximizer.balanceHelp')}</span>
            </div>
        </div>
        <div class="info-tile summary-card ${expandedSummaries.has('current') ? 'expanded' : ''}" data-summary-card="current" aria-labelledby="summary-current-title">
            ${summaryHeader('current', 'maximizer.currentTitle')}
            <div class="summary-metrics">
                ${summaryMetric('maximizer.currentSubstats', foundSubs.count)}
                ${summaryMetric('maximizer.currentEfficiency', `${foundSubs.rollQuality}%`)}
                ${summaryMetric('maximizer.perfectionWithQuality', theoreticalMax === 0 ? '0%' : Number(((foundSubs.rollQuality * 100) / (theoreticalMax * 100)).toFixed(1)) + '%')}
            </div>
            ${comparisons.length ? `<p class="roll-goal-summary" role="status">${t('maximizer.rollGoalCompact', { missing, excess })}</p>` : ''}
            <div class="summary-details" id="summary-current-details" ${expandedSummaries.has('current') ? '' : 'hidden'}>
                ${summaryMetric('maximizer.perfectionNoQuality', theoreticalMax === 0 ? '0%' : Number(((foundSubs.count * 100) / theoreticalMax).toFixed(1)) + '%')}
                ${summaryMetric('maximizer.mainStats', `${foundSubs.principalStatsCount}/3`)}
                ${comparisons.length ? `<p class="roll-goal-summary">${t('maximizer.rollGoalSummary', { missing, excess })}${excess ? ` ${t('maximizer.rollGoalQuality')}` : ''}</p>` : ''}
            </div>
        </div>
    `;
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
        <option class="build-presets-opt" value="custom"${selectedBuild ? '' : ' selected'}>${t(builds.length ? 'maximizer.custom' : 'maximizer.noPresets')}</option>
        ${options}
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
    const output = document.getElementById('maximizer-output');
    if (!output) return;
    output.innerHTML = renderMaximizerData();
    document.getElementById('vertical-breakdown-container').innerHTML = renderVerticalBreakdown();
    applyRVValues();
    const comparisons = getPlannerComparisons();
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
