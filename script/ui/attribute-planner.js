import { catalog } from '../catalog/store.js';
import { currentPlayerId, currentSelectedChar, elementalCupEnabled, selectedFilterStats } from '../state.js';
import { getCurrentLanguage, t } from './language.js';
import { escapeHtml } from './html.js';
import { activeRollGoals, assignRolls, FLAT_STATS, initialPlan, MAIN_VALUES, plannerCharacter, plannerStatTotal, planSetCounts, reconcileRolls, rollBudget, rollLimits, rollValue, simulatePlan, SLOT_OPTIONS } from '../domain/attribute-planner.js';
import { compareRollGoals } from '../domain/roll-goals.js';
import { guestPlannerPreferences, restorePlan, snapshotPlan } from '../domain/planner-preferences.js';
import { accountPlan, accountScope, planAddress, queuePlan } from '../domain/account-store.js';
import { protectPreviewControls, publicPlanPreview } from './plan-sharing.js';

const messages = {
    es: {
        title: 'Planificador de Atributos', equipment: 'Equipamiento', distribution: 'Distribución de sub atributos',
        none: 'Ninguno', level: 'Nivel', ascension: 'Ascensión', refinement: 'Refinamiento', weapon: 'Arma',
        sets: 'Combinación de sets', set1: 'Primer set', set2: 'Segundo set', quality: 'Control de Valor de Atributo',
        qualities: ['Mínimo', 'Bajo', 'Promedio', 'Alto', 'Máximo'], points: 'Puntos de Rolls',
        remaining: 'disponibles', perRoll: 'por roll', empty: 'Selecciona atributos en el maximizador para distribuir rolls.',
        mains: 'Atributos principales · 5★ al máximo', reset: 'Restablecer equipamiento y rolls',
        scope: 'Simulación con la base del personaje, el arma y los artefactos de este panel. Los sliders parten de tus rolls equipados; al moverlos defines las metas de substats.',
        missing: 'Faltan {count} rolls', excess: 'Sobran {count} rolls', comparison: 'Tienes {current} · Meta {target}',
        statColumn: 'Atributo', sliderColumn: 'Distribución', rollsColumn: 'Rolls', equippedColumn: 'Equipados', bonusColumn: 'Bonificación', totalColumn: 'Total personaje',
        note: 'Los rolls disponibles dependen del atributo y de los principales de cada pieza. Los valores usan las cifras visibles del juego; «Promedio» es la media de los cuatro valores. Sin atributo principal, la pieza sigue disponible para distribuir substats.',
        rollLimit: 'Máximo con esta distribución: {count} rolls.',
        effects: 'Bonificaciones y alcance', effectsNote: 'Se suman los bonos permanentes a atributos generales. Las pasivas de personaje, constelaciones, buffs de equipo y efectos condicionados de combate no se simulan.',
        notAdded: 'No sumado a los atributos generales', applied: 'Bono permanente aplicado',
        limited: 'Distribución ajustada al presupuesto disponible.', error: 'No hay datos suficientes para calcular esta combinación de nivel y ascensión.',
        passiveMissing: 'Selecciona el refinamiento para incluir la pasiva del arma.',
        weaponIncomplete: 'Selecciona el nivel y la ascensión para incluir el arma en los atributos.',
        flower: 'Flor', plume: 'Pluma', sands: 'Reloj', goblet: 'Copa', circlet: 'Tiara', healing: 'Bono de Curación',
    },
    en: {
        title: 'Attribute Planner', equipment: 'Equipment', distribution: 'Substat distribution',
        none: 'None', level: 'Level', ascension: 'Ascension', refinement: 'Refinement', weapon: 'Weapon',
        sets: 'Set combination', set1: 'First set', set2: 'Second set', quality: 'Roll value control',
        qualities: ['Minimum', 'Low', 'Average', 'High', 'Maximum'], points: 'Roll Points',
        remaining: 'available', perRoll: 'per roll', empty: 'Select stats in the maximizer to allocate rolls.',
        mains: 'Main stats · Max-level 5★', reset: 'Reset equipment and rolls',
        scope: 'Simulation using the character’s base, weapon and artifacts in this panel. Sliders start with your equipped rolls; move them to set your substat goals.',
        missing: '{count} rolls missing', excess: '{count} excess rolls', comparison: 'Equipped {current} · Target {target}',
        statColumn: 'Stat', sliderColumn: 'Distribution', rollsColumn: 'Rolls', equippedColumn: 'Equipped', bonusColumn: 'Bonus', totalColumn: 'Character total',
        note: 'Available rolls depend on the stat and each piece’s main stat. Values use the figures displayed in game; Average is the mean of all four tiers. A slot without a main stat still contributes to the substat budget.',
        rollLimit: 'Maximum with this allocation: {count} rolls.',
        effects: 'Bonuses and scope', effectsNote: 'Permanent general-stat bonuses are included. Character passives, constellations, team buffs and conditional combat effects are not simulated.',
        notAdded: 'Not added to general stats', applied: 'Permanent bonus applied',
        limited: 'Allocation adjusted to the available budget.', error: 'Insufficient data for this level and ascension combination.',
        passiveMissing: 'Select a refinement to include the weapon passive.',
        weaponIncomplete: 'Select a level and ascension to include the weapon in the stats.',
        flower: 'Flower', plume: 'Plume', sands: 'Sands', goblet: 'Goblet', circlet: 'Circlet', healing: 'Healing Bonus',
    },
};
const words = () => messages[getCurrentLanguage()] ?? messages.es;
const g = catalog.generated;
let plan;
let hasSimulationEdits = false;
let equippedArtifacts = [];
export const PLANNER_CHANGE_EVENT = 'reshape-planner-change';
const filterKeys = { 'HP%': 'hp', 'ATK%': 'attack', 'DEF%': 'defense', CR: 'critRate', CD: 'critDamage', EM: 'mastery', ER: 'recharge', HP: 'HP', ATK: 'ATK', DEF: 'DEF' };
const number = value => Number(value.toFixed(2)).toLocaleString(getCurrentLanguage(), { maximumFractionDigits: 2 });
const nameOf = item => item?.names?.[getCurrentLanguage()] ?? item?.names?.es ?? '';

function statName(stat) {
    if (filterKeys[stat]) return t('maximizer.filters.' + filterKeys[stat]);
    if (stat === 'Healing%') return words().healing;
    const key = stat.replace('%', '').toLowerCase();
    return t('character.stats.' + (key === 'physical' ? 'physicalDamage' : `${key}Damage`));
}
const option = (value, label, chosen) => `<option value="${escapeHtml(value)}"${String(value) === String(chosen) ? ' selected' : ''}>${escapeHtml(label)}</option>`;
const field = (label, id, content, attrs = '') => `<label class="planner-field"><span>${escapeHtml(label)}</span><select id="${id}" ${attrs}>${content}</select></label>`;
const none = chosen => option('', words().none, chosen);

export function plannerTitle() { return words().title; }

export function loadPlannerSettings() {
    const address = planAddress(currentPlayerId, currentSelectedChar);
    return publicPlanPreview(address) ?? (accountScope()
        ? accountPlan(address) : guestPlannerPreferences.load(currentPlayerId, currentSelectedChar));
}

export function savePlannerSettings() {
    const buildSelect = document.getElementById('build-presets');
    const address = planAddress(currentPlayerId, currentSelectedChar);
    if (!buildSelect || publicPlanPreview(address)) return;
    const settings = {
        selection: { stats: [...selectedFilterStats], elementalCup: elementalCupEnabled, preset: buildSelect.value },
        simulation: hasSimulationEdits ? snapshotPlan(plan) : null,
    };
    if (accountScope()) queuePlan(address, settings);
    else guestPlannerPreferences.save(currentPlayerId, currentSelectedChar, settings);
}

export function initializePlanner(artifacts, savedSimulation) {
    equippedArtifacts = artifacts;
    plan = initialPlan(currentSelectedChar, g, artifacts);
    hasSimulationEdits = Boolean(savedSimulation && typeof savedSimulation === 'object');
    if (hasSimulationEdits) restorePlan(plan, savedSimulation, g, currentSelectedChar);
    reconcileRolls(plan, selectedFilterStats);
}

export function clearPlanner() {
    plan = undefined;
    hasSimulationEdits = false;
    equippedArtifacts = [];
    selectedFilterStats.clear();
}

export function getPlannerRollGoals() { return activeRollGoals(plan, selectedFilterStats); }
export function getPlannerComparisons() { return compareRollGoals(plan?.equippedRolls ?? {}, getPlannerRollGoals()); }
function formatMessage(key, values) {
    return Object.entries(values).reduce((text, [name, value]) => text.replaceAll(`{${name}}`, value), words()[key]);
}
export function rollGoalLabel(comparison) {
    return comparison ? formatMessage(comparison.missing ? 'missing' : 'excess', { count: comparison.missing || comparison.excess }) : '';
}

export function renderPlanner() {
    return `<div class="attribute-planner" id="attribute-planner">
        <p class="planner-help">${words().scope}</p>
        <section aria-labelledby="planner-attributes-title">
            <h4 id="planner-attributes-title">${t('sections.attributes')}</h4>
            <div id="planner-stats" class="stats-list"></div>
        </section>
        <details class="planner-equipment">
            <summary>${words().equipment}</summary>
            <div id="planner-equipment-fields">${equipmentFields()}</div>
        </details>
        <section class="planner-distribution" aria-labelledby="planner-distribution-title">
            <h4 id="planner-distribution-title">${words().distribution}</h4>
            <div class="planner-roll-toolbar">
                <label class="planner-quality" for="planner-quality"><span>${words().quality}: <strong id="planner-quality-name">${words().qualities[plan.quality - 1]}</strong></span>
                    <input id="planner-quality" type="range" min="1" max="5" step="1" value="${plan.quality}">
                    <span class="planner-quality-labels" aria-hidden="true">${words().qualities.map(q => `<span>${q}</span>`).join('')}</span>
                </label>
                <div class="planner-budget"><span>${words().points}</span><strong id="planner-points"></strong><small id="planner-remaining"></small></div>
            </div>
            <div class="planner-roll-table-wrap"><div id="planner-sliders" role="table" aria-label="${words().distribution}">${renderSliders()}</div></div>
            <p id="planner-status" class="planner-help" role="status"></p>
            <p class="planner-help">${words().note}</p>
            <p id="planner-goal-summary" class="planner-help planner-goal-summary" role="status"></p>
        </section>
        <details class="planner-effects"><summary>${words().effects}</summary><p class="planner-help">${words().effectsNote}</p><div id="planner-effects"></div></details>
        <button type="button" class="view-toggle-btn" id="planner-reset">${words().reset}</button>
    </div>`;
}

function equipmentFields() {
    const w = words();
    const characterData = plannerCharacter(g, currentSelectedChar);
    const weapon = g.weapons[plan.weaponId];
    const weapons = Object.entries(g.weapons).filter(([, item]) => item.progression && item.availability !== 'source-placeholder' && item.weaponType === characterData?.weaponType)
        .sort((a, b) => nameOf(a[1]).localeCompare(nameOf(b[1]), getCurrentLanguage()));
    const stage = weapon?.progression.ascensions[plan.weaponAscension];
    const sets = Object.entries(g.artifactSets ?? {}).filter(([, item]) => item.bonuses.some(b => b.pieces === 2))
        .sort((a, b) => nameOf(a[1]).localeCompare(nameOf(b[1]), getCurrentLanguage()));
    const setOptions = (chosen, excluded = '') => none(chosen) + sets.filter(([id]) => id !== excluded).map(([id, data]) => option(id, nameOf(data), chosen)).join('');
    return `<div class="planner-equipment-grid">
        ${field(w.weapon, 'planner-weapon', none(plan.weaponId) + weapons.map(([id, item]) => option(id, nameOf(item), plan.weaponId)).join(''), 'class="planner-weapon-select"')}
        ${field(w.ascension, 'planner-ascension', none(plan.weaponAscension ?? '') + Object.entries(weapon?.progression.ascensions ?? {}).map(([id, s]) => option(id, `${id} · ${s.minLevel}–${s.maxLevel}`, plan.weaponAscension)).join(''), weapon ? '' : 'disabled')}
        ${field(w.level, 'planner-level', none(plan.weaponLevel ?? '') + Array.from({ length: (stage?.maxLevel ?? weapon?.maxLevel ?? 90) - (stage?.minLevel ?? 1) + 1 }, (_, i) => { const level = i + (stage?.minLevel ?? 1); return option(level, level, plan.weaponLevel); }).join(''), weapon ? '' : 'disabled')}
        ${field(w.refinement, 'planner-refinement', option('', w.none, plan.refinement ?? '') + Array.from({ length: weapon?.maxRefinement ?? 1 }, (_, i) => option(i + 1, `R${i + 1}`, plan.refinement)).join(''), weapon ? '' : 'disabled')}
        ${field(w.sets, 'planner-set-mode', [['', w.none], ['2', '×2'], ['4', '×4'], ['2+2', '×2 + ×2']].map(([id, label]) => option(id, label, plan.setMode)).join(''))}
        ${field(w.set1, 'planner-set1', setOptions(plan.set1), plan.setMode ? '' : 'disabled')}
        ${field(w.set2, 'planner-set2', setOptions(plan.set2, plan.set1), plan.setMode === '2+2' ? '' : 'disabled')}
    </div><h5>${w.mains}</h5><div class="planner-mains">
        ${Object.entries(SLOT_OPTIONS).map(([slot, stats]) => field(w[slot], `planner-main-${slot}`, none(plan.mains[slot]) + stats.map(stat => option(stat, `${statName(stat)} · ${number(MAIN_VALUES[stat])}${FLAT_STATS.has(stat) ? '' : '%'}`, plan.mains[slot])).join(''))).join('')}
    </div>`;
}

function renderSliders() {
    const stats = Object.keys(plan.rolls);
    const limits = rollLimits(plan, selectedFilterStats);
    if (!stats.length) return `<p class="planner-help">${words().empty}</p>`;
    return `<div class="planner-roll-header" role="row">${['statColumn', 'sliderColumn', 'rollsColumn', 'equippedColumn', 'bonusColumn', 'totalColumn'].map(key => `<span role="columnheader">${words()[key]}</span>`).join('')}</div>` + stats.map(stat => `<div class="planner-roll-row" role="row">
        <label role="cell" for="planner-roll-${stat}">${statName(stat)}</label>
        <div role="cell"><input id="planner-roll-${stat}" type="range" data-roll-stat="${stat}" min="0" max="${limits[stat]}" step="1" value="${plan.rolls[stat]}"></div>
        <div role="cell" class="planner-roll-count"><output data-roll-count="${stat}" for="planner-roll-${stat}">${plan.rolls[stat]}</output></div>
        <span role="cell" class="planner-roll-equipped" data-roll-equipped="${stat}">${plan.equippedRolls?.[stat] ?? 0}</span>
        <span role="cell" class="planner-roll-value" data-roll-value="${stat}"></span>
        <strong role="cell" class="planner-roll-total" data-roll-total="${stat}">—</strong>
    </div>`).join('');
}

export function refreshPlanner(rebuildSliders = true) {
    if (!plan || !document.getElementById('attribute-planner')) return;
    const before = Object.values(plan.rolls).reduce((a, b) => a + b, 0);
    reconcileRolls(plan, selectedFilterStats);
    const used = Object.values(plan.rolls).reduce((a, b) => a + b, 0);
    const budget = rollBudget(selectedFilterStats, plan.mains);
    document.getElementById('planner-status').textContent = before > used ? words().limited : '';
    if (rebuildSliders) document.getElementById('planner-sliders').innerHTML = renderSliders();
    const counter = document.getElementById('planner-points');
    counter.textContent = `${used} / ${budget.total}`;
    counter.title = Object.entries(budget.pieces).map(([slot, count]) => `${words()[slot]}: ${count}`).join(' · ');
    document.getElementById('planner-remaining').textContent = `${budget.total - used} ${words().remaining}`;
    document.getElementById('planner-quality-name').textContent = words().qualities[plan.quality - 1];
    document.getElementById('planner-quality').setAttribute('aria-valuetext', words().qualities[plan.quality - 1]);
    const comparisons = getPlannerComparisons();
    const goals = Object.values(comparisons);
    const goalSummary = document.getElementById('planner-goal-summary');
    const missing = goals.reduce((sum, stat) => sum + stat.missing, 0);
    const excess = goals.reduce((sum, stat) => sum + stat.excess, 0);
    goalSummary.textContent = goals.length
        ? t('maximizer.rollGoalSummary', { missing, excess }) + (excess ? ` ${t('maximizer.rollGoalQuality')}` : '')
        : '';
    const limits = rollLimits(plan, selectedFilterStats);
    document.querySelectorAll('[data-roll-stat]').forEach(input => {
        const stat = input.dataset.rollStat;
        input.max = limits[stat];
        input.title = formatMessage('rollLimit', { count: limits[stat] });
        input.value = plan.rolls[stat];
        const row = input.closest('.planner-roll-row');
        row.querySelector('output').textContent = plan.rolls[stat];
        const value = rollValue(stat, plan.quality);
        const suffix = FLAT_STATS.has(stat) ? '' : '%';
        row.querySelector('[data-roll-value]').innerHTML = `<strong>+${number(value * plan.rolls[stat])}${suffix}</strong><small>${number(value)}${suffix} ${words().perRoll}</small>`;
        const comparison = comparisons[stat];
        const equipped = row.querySelector('[data-roll-equipped]');
        equipped.textContent = plan.equippedRolls?.[stat] ?? 0;
        equipped.title = comparison ? `${rollGoalLabel(comparison)} · ${formatMessage('comparison', comparison)}` : '';
        equipped.classList.toggle('goal-excess', Boolean(comparison?.excess));
        equipped.classList.toggle('goal-missing', Boolean(comparison?.missing));
        row.classList.toggle('has-roll-goal', Boolean(comparison));
    });
    try {
        const result = simulatePlan(g, currentSelectedChar, plan);
        document.getElementById('planner-stats').innerHTML = renderAttributes(result.stats);
        document.querySelectorAll('[data-roll-total]').forEach(cell => {
            const total = plannerStatTotal(result.stats, cell.dataset.rollTotal);
            cell.textContent = `${number(total.value)}${total.percent ? '%' : ''}`;
        });
        document.getElementById('planner-effects').innerHTML = renderEffects(result);
    } catch {
        document.querySelectorAll('[data-roll-total]').forEach(cell => { cell.textContent = '—'; });
        document.getElementById('planner-stats').innerHTML = `<p class="planner-help" role="status">${words().error}</p>`;
        document.getElementById('planner-effects').textContent = '';
    }
    protectPreviewControls();
    document.dispatchEvent(new CustomEvent(PLANNER_CHANGE_EVENT));
}

function renderAttributes(stats) {
    const entries = [
        ['MAX_HP', 'hp', 'HP.webp', false, 'BASE_HP'], ['CUR_ATTACK', 'attack', 'ATK.webp', false, 'BASE_ATTACK'],
        ['CUR_DEFENSE', 'defense', 'DEF.webp', false, 'BASE_DEFENSE'], ['CHARGE_EFFICIENCY', 'energyRecharge', 'ER.webp', true],
        ['ELEMENT_MASTERY', 'elementalMastery', 'EM.webp', false], ['CRITICAL', 'critRate', 'CR.webp', true], ['CRITICAL_HURT', 'critDamage', 'CD.webp', true],
        ...[['FIRE', 'pyro'], ['ELEC', 'electro'], ['WATER', 'hydro'], ['GRASS', 'dendro'], ['WIND', 'anemo'], ['ROCK', 'geo'], ['ICE', 'cryo'], ['PHYSICAL', 'physical']]
            .map(([prop, element]) => [`${prop}_ADD_HURT`, `${element}Damage`, `${element === 'physical' ? 'phys' : element}.png`, true]),
        ['HEAL_ADD', 'healing', null, true],
    ];
    return entries.map(([prop, label, icon, percent, base]) => {
        const value = stats[`FIGHT_PROP_${prop}`] ?? 0;
        const shown = percent ? Math.round(value * 1000) / 10 : Math.round(value);
        if (!shown && !(prop === 'ELEMENT_MASTERY' && selectedFilterStats.has('EM'))) return '';
        const baseValue = stats[`FIGHT_PROP_${base}`] ?? 0;
        return `<div class="stat-item">${icon ? `<div class="stat-icon" style="background-image:url('./assets/attributes/${icon}')"></div>` : ''}
            <div class="stat-content"><div class="stat-top-row"><span class="stat-label"><b>${label === 'healing' ? words().healing : t('character.stats.' + label)}</b></span>
            <div class="stat-value-group"><span class="stat-value">${number(shown)}${percent ? '%' : ''}</span>${base ? `<div class="stat-breakdown">${number(Math.round(baseValue))} <span>+${number(Math.round(value - baseValue))}</span></div>` : ''}</div></div></div></div>`;
    }).join('');
}

function renderEffects(result) {
    const lang = getCurrentLanguage();
    const weapon = g.weapons[plan.weaponId];
    const descriptions = (weapon?.passives ?? []).map(passive => passive.refinements[plan.refinement]?.descriptions?.[lang]).filter(Boolean);
    const weaponText = descriptions.map(text => `<p><b>${escapeHtml(nameOf(weapon))}</b> · ${escapeHtml(text)}</p>`).join('');
    const sets = Object.entries(planSetCounts(plan)).flatMap(([id, count]) => g.artifactSets[id].bonuses.filter(b => b.pieces <= count).map(b => {
        const applied = b.effects.some(effect => effect.kind === 'stat' && effect.activation === 'always');
        return `<p><b>${escapeHtml(nameOf(g.artifactSets[id]))} ×${b.pieces}</b> · ${escapeHtml(b.descriptions[lang])}<small>${applied ? words().applied : words().notAdded}</small></p>`;
    })).join('');
    return `${plan.weaponId && !result.weapon ? `<p>${words().weaponIncomplete}</p>` : ''}${result.weapon?.issues.some(issue => issue.code === 'refinement-unavailable') ? `<p>${words().passiveMissing}</p>` : ''}${weaponText}${sets}`;
}

export function initPlannerEvents() {
    document.addEventListener('input', event => {
        if (!event.target.closest('#attribute-planner')) return;
        if (event.target.id === 'planner-quality') plan.quality = Number(event.target.value);
        else if (event.target.dataset.rollStat) assignRolls(plan, selectedFilterStats, event.target.dataset.rollStat, event.target.value);
        else return;
        hasSimulationEdits = true;
        savePlannerSettings();
        refreshPlanner(false);
    });
    document.addEventListener('change', event => {
        const id = event.target.id;
        if (!event.target.closest('#planner-equipment-fields')) return;
        const value = event.target.value;
        if (id.startsWith('planner-main-')) plan.mains[id.replace('planner-main-', '')] = value;
        else if (id === 'planner-weapon') {
            plan.weaponId = value;
            const weapon = g.weapons[value];
            if (weapon) {
                plan.weaponAscension = Math.min(plan.weaponAscension ?? 0, Math.max(...Object.keys(weapon.progression.ascensions).map(Number)));
                const stage = weapon.progression.ascensions[plan.weaponAscension];
                plan.weaponLevel = Math.max(stage.minLevel, Math.min(stage.maxLevel, plan.weaponLevel ?? stage.minLevel));
                plan.refinement = Math.min(plan.refinement ?? 1, weapon.maxRefinement);
            }
        } else if (id === 'planner-ascension') {
            plan.weaponAscension = value ? Number(value) : null;
            const stage = g.weapons[plan.weaponId].progression.ascensions[value];
            if (stage && plan.weaponLevel !== null) plan.weaponLevel = Math.max(stage.minLevel, Math.min(stage.maxLevel, plan.weaponLevel));
        } else if (id === 'planner-level') {
            const stage = g.weapons[plan.weaponId].progression.ascensions[plan.weaponAscension];
            plan.weaponLevel = value ? Math.max(stage?.minLevel ?? 1, Math.min(stage?.maxLevel ?? g.weapons[plan.weaponId].maxLevel, Math.floor(Number(value)))) : null;
        } else if (id === 'planner-refinement') plan.refinement = value ? Number(value) : null;
        else if (id === 'planner-set-mode') plan.setMode = value;
        else if (id === 'planner-set1') { plan.set1 = value; if (plan.set2 === value) plan.set2 = ''; }
        else if (id === 'planner-set2') plan.set2 = value;
        else return;
        document.getElementById('planner-equipment-fields').innerHTML = equipmentFields();
        refreshPlanner();
        hasSimulationEdits = true;
        savePlannerSettings();
        document.getElementById(id)?.focus();
    });
    document.addEventListener('click', event => {
        if (event.target.closest('#planner-reset')) {
            initializePlanner(equippedArtifacts);
            document.getElementById('planner-quality').value = plan.quality;
            document.getElementById('planner-equipment-fields').innerHTML = equipmentFields();
            refreshPlanner();
            savePlannerSettings();
        }
    });
}
