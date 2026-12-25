import { syncCharacterTheme } from './theme.js';
import {
    characters,
    gearInitialStats,
    selectedFilterStats,
    elementalCupEnabled,
    setElementalCupEnabled,
    setCurrentSelectedChar,
    currentSelectedChar,
    setEqViewMode,
    eqViewMode
} from '../state.js';
import { renderArtifactSummary, renderMaximizerSection } from './maximizer.js';
import { parseArtifacts } from '../parcing/artifact-properties.js';
import {
    analyzeArtifact,
    artifactCvStars,
    artifactRvStars,
    calculateCritValue,
} from '../domain/maximizer-calculator.js';
import { requestSectionNavigationSync, scrollToNavTarget } from './navigation.js';
import { t } from './language.js';
import { equippedSets } from '../domain/artifact-summary.js';
import { refreshPlanner, getPlannerRollGoals } from './attribute-planner.js';
import { applyRollGoals } from '../domain/roll-goals.js';
import { syncCharacterGridSelection } from './character-grid.js';
import { localCharacterBanner } from '../domain/character-banner.js';
import { showPlanSharing } from './plan-sharing.js';
import { refreshArtifactRegistryRv } from './artifact-registry.js';

function escapeHtml(value) {
    return String(value)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

function getArtifactImageStyle(image) {
    return image ? ` style="--artifact-image: url('${escapeHtml(image)}')"` : '';
}

export function initCharacterEvents() {
    document.addEventListener('click', (event) => {
        const button = event.target.closest('#eq-section .view-toggle-btn');
        if (button) toggleView(button);
    });
}

// muestra a un personaje
export function showCharacter(id, shouldScroll = true) {
    const char = characters.find(c => c.avatarId === id);
    if (!char) return;

    setCurrentSelectedChar(char);
    syncCharacterGridSelection();
    syncCharacterTheme();
    selectedFilterStats.clear();
    setElementalCupEnabled(false);
    const detail = document.getElementById('character-detail');
    const activeMaximizerTab = shouldScroll ? undefined : detail.querySelector('[data-maximizer-tab][aria-selected="true"]')?.dataset.maximizerTab;
    detail.style.display = 'block';
    
    char.equipList.forEach((element, i) => {
        if (element.reliquary) {
            const initialStatsAmmount = element.reliquary.appendPropIdList?.length == 8 ? 3 : 4;
            if (!gearInitialStats[id]) {
                gearInitialStats[id] ??= {};
            }
            gearInitialStats[id][i] = initialStatsAmmount;
        }
        
    });
    
    const stats = [
        { label: t('character.stats.hp'), val: Math.round(char.fightPropMap['2000']), base: Math.round(char.fightPropMap['1']), bonus: Math.round(char.fightPropMap['2']), icon: `url('./assets/attributes/HP.webp')`, special: true, isPercent: false },
        { label: t('character.stats.attack'), val: Math.round(char.fightPropMap['2001']), base: Math.round(char.fightPropMap['4']), bonus: Math.round((char.fightPropMap['2001']) - Math.round(char.fightPropMap['4'])), icon: `url('./assets/attributes/ATK.webp')`, special: true, isPercent: false },
        { label: t('character.stats.defense'), val: Math.round(char.fightPropMap['2002']), base: Math.round(char.fightPropMap['7']), bonus: Math.round((char.fightPropMap['2002']) - Math.round(char.fightPropMap['7'])), icon: `url('./assets/attributes/DEF.webp')`, special: true, isPercent: false },
        { label: t('character.stats.energyRecharge'), val: Math.round((Math.round(char.fightPropMap['23']*10000)/100)*10)/10, icon: `url('./assets/attributes/ER.webp')`, special: false, isPercent: true },
        { label: t('character.stats.elementalMastery'), val: Math.round(char.fightPropMap['28']), icon: `url('./assets/attributes/EM.webp')`, special: false, isPercent: false },
        { label: t('character.stats.critRate'), val: Math.round((Math.round(char.fightPropMap['20']*10000)/100)*10)/10, icon: `url('./assets/attributes/CR.webp')`, special: false, isPercent: true },
        { label: t('character.stats.critDamage'), val: Math.round((Math.round(char.fightPropMap['22']*10000)/100)*10)/10, icon: `url('./assets/attributes/CD.webp')`, special: false, isPercent: true },
        { label: t('character.stats.pyroDamage'), val: Math.round((Math.round(char.fightPropMap['40']*10000)/100)*10)/10, icon: `url('./assets/attributes/pyro.png')`, special: false, isPercent: true },
        { label: t('character.stats.electroDamage'), val: Math.round((Math.round(char.fightPropMap['41']*10000)/100)*10)/10, icon: `url('./assets/attributes/electro.png')`, special: false, isPercent: true },
        { label: t('character.stats.hydroDamage'), val: Math.round((Math.round(char.fightPropMap['42']*10000)/100)*10)/10, icon: `url('./assets/attributes/hydro.png')`, special: false, isPercent: true },
        { label: t('character.stats.dendroDamage'), val: Math.round((Math.round(char.fightPropMap['43']*10000)/100)*10)/10, icon: `url('./assets/attributes/dendro.png')`, special: false, isPercent: true },
        { label: t('character.stats.anemoDamage'), val: Math.round((Math.round(char.fightPropMap['44']*10000)/100)*10)/10, icon: `url('./assets/attributes/anemo.png')`, special: false, isPercent: true },
        { label: t('character.stats.geoDamage'), val: Math.round((Math.round(char.fightPropMap['45']*10000)/100)*10)/10, icon: `url('./assets/attributes/geo.png')`, special: false, isPercent: true },
        { label: t('character.stats.cryoDamage'), val: Math.round((Math.round(char.fightPropMap['46']*10000)/100)*10)/10, icon: `url('./assets/attributes/cryo.png')`, special: false, isPercent: true },
        { label: t('character.stats.physicalDamage'), val: Math.round((Math.round(char.fightPropMap['30']*10000)/100)*10)/10, icon: `url('./assets/attributes/phys.png')`, special: false, isPercent: true },
    ];

    detail.innerHTML = `
        <div class="detail-header" id="char-header">
            <img class="character-banner" decoding="async" alt="">
            <div class="detail-icon" id="element-icon"></div>
            <div class="character-heading">
                <div class="character-progress">
                    <p>${t('character.level')} ${char.level} / 90</p>
                    <p class="character-constellation">${t('character.constellation')} ${char.constellation}</p>
                </div>
                <h2 class="character-name-stacked" aria-label="${escapeHtml(char.name)}">${char.name.split(/\s+/).map(word => `<span>${escapeHtml(word)}</span>`).join(' ')}</h2>
                ${!char.metadataAvailable ? `<p>${t('character.metadataPending')}</p>` : ''}
                ${char.buildStatus === 'pending' ? `<p>${t('maximizer.noPresets')}</p>` : ''}
            </div>
            ${char.equippedWeapon ? `
                <div class="character-weapon" aria-label="${t('character.weapon')}" title="${escapeHtml(char.equippedWeapon.name)}">
                    <div class="weapon-icon">${char.equippedWeapon.icon ? `<img src="${escapeHtml(char.equippedWeapon.icon)}" alt="">` : '<span aria-hidden="true">—</span>'}</div>
                    <div class="weapon-copy">
                        <strong>${escapeHtml(char.equippedWeapon.name)}</strong>
                        <span class="weapon-level">${t('character.level')} ${char.equippedWeapon.level ?? '—'} · <span class="weapon-refinement" aria-label="${t('character.refinement')} ${char.equippedWeapon.refinement ?? '—'}">${char.equippedWeapon.refinement ? '★'.repeat(char.equippedWeapon.refinement) : '—'}</span></span>
                    </div>
                </div>
            ` : ''}
            <div class="character-talents" aria-label="${t('character.talents')}">
                ${(char.talents ?? []).map(talent => `
                    <div class="character-talent${talent.extra > 0 ? ' boosted' : ''}" title="${escapeHtml(t(`character.${talent.kind}`))}${talent.level !== null && talent.extra > 0 ? ` · ${talent.base} + ${talent.extra}` : ''}">
                        <span class="talent-label">${t(`character.${talent.kind}Short`)}</span>
                        <div class="talent-icon">${talent.icon ? `<img src="${escapeHtml(talent.icon)}" alt="${escapeHtml(t(`character.${talent.kind}`))}">` : '<span aria-hidden="true">—</span>'}</div>
                        <span class="talent-level"><span class="talent-level-prefix">${t('character.level')} </span>${talent.level ?? '—'}</span>
                    </div>
                `).join('')}
            </div>
        </div>

        <div class="detail-stats">
            <div class="panel-frame" aria-hidden="true"><span></span><span></span><span></span></div>
            <h3 class="section-title">${t('sections.attributes')}</h3>
            <div class="stats-list">
                ${stats.map(s => {
                    if (s.val != 0) {
                        return `<div class="stat-item">
                            <div class="stat-icon" style="background-image: ${s.icon}"></div>
                            <div class="stat-content">
                                <div class="stat-top-row">
                                    <span class="stat-label"><b>${s.label}</b></span>
                                    <div class="stat-value-group">
                                        <span class="stat-value">${s.val}${s.isPercent ? '%' : ''}</span>
                                        ${s.special ? `<div class="stat-breakdown">${s.base} <span style="opacity:0.6">+${s.bonus}</span></div>` : ''}
                                    </div>
                                </div>
                            </div>
                        </div>`
                    }
                }).join('')}
            </div>
        </div>

        <div class="section-divider" aria-hidden="true"></div>

        <div class="detail-equipment" id="eq-section">
            <div class="panel-frame" aria-hidden="true"><span></span><span></span><span></span></div>
            <div class="eq-controls">
                <div style="display: flex; flex-direction: row;">
                    <div class="artif-header-icon" style="background-image: ${`url('./assets/artifacts/artifacts.webp')`}"></div>
                    <div><h3 class="section-title" id="artifacts-section-title" style="margin-bottom:0">${t('sections.artifacts')}</h3>
                    <p class="equipped-sets">${equippedSets(getArtifacts()).map(set => `×${set.pieces} ${escapeHtml(set.name)}`).join(' · ') || t('character.noSetBonus')}</p></div>
                </div>
                <button type="button" class="view-toggle-btn" aria-controls="equipment-row-container" aria-pressed="${eqViewMode === 'list'}">${t('character.toggleView')}</button>
            </div>
            <div class="equipment-row ${eqViewMode}" id="equipment-row-container">
                ${renderGears()}
            </div>
            ${renderArtifactSummary()}
        </div>

        <div class="section-divider" aria-hidden="true"></div>

        ${renderMaximizerSection(activeMaximizerTab)}
        <div class="section-divider" aria-hidden="true"></div>
    `;
    const banner = detail.querySelector('.character-banner');
    const localBanner = localCharacterBanner(char.assets.banner);
    banner.addEventListener('error', () => {
        if (localBanner && banner.getAttribute('src') === localBanner) {
            banner.src = char.assets.banner;
        } else {
            banner.hidden = true;
        }
    });
    banner.src = localBanner || char.assets.banner;
    detail.querySelectorAll('.talent-icon img, .weapon-icon img').forEach(image => {
        image.addEventListener('error', () => {
            image.replaceWith(document.createTextNode('—'));
        }, { once: true });
    });

    refreshPlanner();
    applyRVValues();
    showPlanSharing();

    const elementIcon = document.getElementById('element-icon');
    if (char.assets.elementIcon) {
        elementIcon.style.backgroundImage = `url('${char.assets.elementIcon}')`;
    } else {
        elementIcon.style.display = 'none';
    }

    requestSectionNavigationSync();
    if (shouldScroll) scrollToRenderedCharacter(char, detail);
}

async function scrollToRenderedCharacter(char, detail) {
    const characterHeader = detail.firstElementChild;
    const pageHeader = document.getElementById('header-section');
    const headerTransitions = pageHeader.getAnimations({ subtree: true })
        .filter(animation => animation instanceof CSSTransition);

    // Both the shrinking page header and the detail entrance can move the scroll target.
    await Promise.allSettled([...headerTransitions, ...detail.getAnimations()].map(animation => animation.finished));

    if (currentSelectedChar === char && detail.firstElementChild === characterHeader) {
        scrollToNavTarget('character');
    }
}

export function getArtifacts(character = currentSelectedChar){
    return parseArtifacts(character?.equipList ?? []);
}

// crea los artefactos del personaje en pantalla
function renderGears() {
    const artifacts = getArtifacts();
    const usefulMainStat = escapeHtml(t('artifacts.usefulMainStat'));
    return artifacts.map((artifact, i) => {
        const critValue = calculateCritValue(artifact);
        return `
        <div class="equipment-card">
            <div class="eq-artifact-visual"${getArtifactImageStyle(artifact.image)}>
                <div class="eq-header" style="font-size:0.80rem;"><span>${artifact.typeLabel}</span><span>+${artifact.level}</span></div>
                <div class="eq-header"><span>${artifact.set}</span></div>
                <div class="eq-main-box">
                    <b style="font-size:1.1rem">${artifact.mainStatValue}${
                        artifact.mainStat === 'HP'||
                        artifact.mainStat === 'ATK'||
                        artifact.mainStat === 'DEF' ||
                        artifact.mainStat === 'EM'
                         ? '' : '%'}</b>
                    <div style="font-size:0.65rem; color:var(--text-muted)">${artifact.mainStat}<span class="artifact-main-stat-star" id="main-stat-star-${i}" hidden role="img" aria-label="${usefulMainStat}" title="${usefulMainStat}">✦</span></div>
                </div>
            </div>
            <div class="substats-list">
                ${artifact.subStats.map(sub => renderSub(sub.subStatName, sub.upgrades, sub.subStatName)).join('')}
            </div>
            <div class="eq-metrics">
                ${renderArtifactMetric(`rv-${i}`, 'RV: - %', 1)}
                ${renderArtifactMetric(`cv-${artifact.type}`, `CV: ${critValue.toFixed(1)}`, artifactCvStars(artifact, critValue))}
            </div>
        </div>`}).join('');
}

function artifactRatingLabel(stars) {
    return t('artifacts.rating', { count: stars });
}

function renderArtifactMetric(id, value, stars) {
    return `
        <span class="eq-metric-value" id="${id}">${value}</span>
        <span id="${id}-stars" class="eq-metric-stars" role="img" aria-label="${escapeHtml(artifactRatingLabel(stars))}">${'✦'.repeat(stars)}</span>
    `;
}

// crea los substats de cada artefaco
function renderSub(name, rollsWithValue, type) {
    const rolls = [];
    for (const roll of rollsWithValue) {
        rolls.push(roll.value);
    }
    
    const sum = rolls.reduce((a, b) => a + b, 0);
    const total = Number.isInteger(sum) ? sum : sum.toFixed(1);
    return `
        <div class="substat" data-stat="${escapeHtml(type)}">
            <div style="display:flex; justify-content:space-between"><span>${name}</span><b>${total}${
                    type === 'HP'||
                    type === 'ATK'||
                    type === 'DEF'|| type === 'EM'
                     ? '' : '%'}</b></div>
            <div class="substat-upgrades">
                ${[1, 2, 3, 4, 5].map(j => `<div class="upgrade-dot ${j <= rolls.length ? '' : 'empty'}"></div>`).join('')}
                <div class="upgrade-tooltip">${rolls.join(' + ')} = ${total}</div>
            </div>
        </div>
    `;
}

export function applyRVValues(){
    document.querySelectorAll('.substat[data-stat]').forEach(row => {
        row.classList.toggle('selected-substat', selectedFilterStats.has(row.dataset.stat));
    });
    const artifacts = applyRollGoals(getArtifacts(), getPlannerRollGoals());

    artifacts.forEach((artifact, i) => {
        const analysis = analyzeArtifact(artifact, selectedFilterStats, elementalCupEnabled);
        const stars = artifactRvStars(analysis.theoreticalTotalPercent);
        const rating = document.getElementById(`rv-${i}-stars`);
        rating.textContent = '✦'.repeat(stars);
        rating.setAttribute('aria-label', artifactRatingLabel(stars));
        document.getElementById(`rv-${i}`).textContent = `RV: ${analysis.currentRv}%`;
        document.getElementById(`main-stat-star-${i}`).hidden = !analysis.mainStatUseful;
    });
    refreshArtifactRegistryRv();
}

// alterna la vista de los artefactos
function toggleView(button) {
    const row = document.getElementById('equipment-row-container');
    const showList = eqViewMode !== 'list';
    const nextView = showList ? 'list' : 'grid';
    row.classList.replace(eqViewMode, nextView);
    setEqViewMode(nextView);
    button.setAttribute('aria-pressed', String(showList));
}
