import { plannerCharacter, ROLL_TIERS, SLOT_OPTIONS } from './attribute-planner.js';

const storagePrefix = 'attribute-minmaxing:planner:v1:';

function storageKey(uid, character) {
    if (!uid || !character?.avatarId) return null;
    return storagePrefix + JSON.stringify([String(uid), String(character.avatarId), String(character.skillDepotId ?? '')]);
}

export function createPlannerPreferences(getStorage = () => globalThis.localStorage) {
    const fallback = new Map();
    return {
        load(uid, character) {
            const key = storageKey(uid, character);
            if (!key) return null;
            if (fallback.has(key)) return fallback.get(key);
            try {
                return JSON.parse(getStorage().getItem(key));
            } catch {
                return null;
            }
        },
        save(uid, character, settings) {
            const key = storageKey(uid, character);
            if (!key) return;
            try {
                getStorage().setItem(key, JSON.stringify(settings));
                fallback.delete(key);
            } catch {
                fallback.set(key, settings);
            }
        },
    };
}

export function snapshotPlan({ weaponId, weaponLevel, weaponAscension, refinement, setMode, set1, set2, mains, quality, rolls, goals }) {
    return { weaponId, weaponLevel, weaponAscension, refinement, setMode, set1, set2, mains: { ...mains }, quality, rolls: { ...rolls }, goals: { ...goals } };
}

const isIntBetween = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const isRollStat = stat => Object.hasOwn(ROLL_TIERS, stat);
const validRollCounts = counts => Object.fromEntries(Object.entries(counts ?? {})
    .filter(([stat, count]) => isRollStat(stat) && isIntBetween(count, 0, 30)));

export function restorePlan(plan, saved, generated, character) {
    if (!saved) return;

    const weaponId = saved.weaponId;
    const weapon = typeof weaponId === 'string' && Object.hasOwn(generated.weapons, weaponId) ? generated.weapons[weaponId] : null;
    if (weaponId === '' || (weapon?.progression && weapon.weaponType === plannerCharacter(generated, character)?.weaponType)) {
        plan.weaponId = weaponId;
        const stages = weapon?.progression.ascensions ?? {};
        plan.weaponAscension = isIntBetween(saved.weaponAscension, 0, 6) && (!weapon || Object.hasOwn(stages, saved.weaponAscension))
            ? saved.weaponAscension : null;
        const stage = stages[plan.weaponAscension];
        plan.weaponLevel = isIntBetween(saved.weaponLevel, stage?.minLevel ?? 1, stage?.maxLevel ?? weapon?.maxLevel ?? 90) ? saved.weaponLevel : null;
        plan.refinement = isIntBetween(saved.refinement, 1, weapon?.maxRefinement ?? 5) ? saved.refinement : null;
    }

    if (['', '2', '4', '2+2'].includes(saved.setMode)) plan.setMode = saved.setMode;
    for (const field of ['set1', 'set2']) {
        const id = saved[field];
        if (id === '' || (typeof id === 'string' && Object.hasOwn(generated.artifactSets ?? {}, id))) plan[field] = id;
    }
    if (plan.set2 === plan.set1) plan.set2 = '';

    for (const [slot, stats] of Object.entries(SLOT_OPTIONS)) {
        const stat = saved.mains?.[slot];
        if (stat === '' || stats.includes(stat)) plan.mains[slot] = stat;
    }
    if (isIntBetween(saved.quality, 1, 5)) plan.quality = saved.quality;
    plan.rolls = validRollCounts(saved.rolls);
    plan.goals = validRollCounts(saved.goals);
}
