export const ELEMENTAL_DAMAGE_STATS = [
    ['Pyro', 40, 'FIRE'], ['Electro', 41, 'ELEC'], ['Hydro', 42, 'WATER'],
    ['Dendro', 43, 'GRASS'], ['Anemo', 44, 'WIND'], ['Geo', 45, 'ROCK'], ['Cryo', 46, 'ICE'],
].map(([element, id, prop]) => ({
    element, id, key: `${element.toLowerCase()}Damage`, icon: `${element.toLowerCase()}.png`,
    mainPropId: `FIGHT_PROP_${prop}_ADD_HURT`,
}));

const observedStats = [
    ['hp', 2000, 'HP.webp', 1, 2],
    ['attack', 2001, 'ATK.webp', 4],
    ['defense', 2002, 'DEF.webp', 7],
    ['energyRecharge', 23, 'ER.webp', null, null, true],
    ['elementalMastery', 28, 'EM.webp'],
    ['critRate', 20, 'CR.webp', null, null, true],
    ['critDamage', 22, 'CD.webp', null, null, true],
    ...ELEMENTAL_DAMAGE_STATS.map(({ key, id, icon, element }) => [key, id, icon, null, null, true, element]),
    ['physicalDamage', 30, 'phys.png', null, null, true],
];

export function observedCharacterStats(properties = {}, { includeZero = false } = {}) {
    return observedStats.flatMap(([key, id, icon, baseId, bonusId, isPercent = false, element]) => {
        const raw = properties[id] ?? (includeZero && element ? 0 : undefined);
        const value = isPercent ? Math.round(Math.round(raw * 10000) / 10) / 10 : Math.round(raw);
        if (!Number.isFinite(value) || (!includeZero && value === 0)) return [];
        const base = Math.round(properties[baseId]);
        const bonus = bonusId ? Math.round(properties[bonusId]) : Math.round(raw - base);
        return [{ key, value, icon: `./assets/attributes/${icon}`, isPercent, element,
            breakdown: Number.isFinite(base) && Number.isFinite(bonus) ? { base, bonus } : null }];
    });
}

// Pure catalog query: does not read or overwrite Enka values or UI state.
export function characterStatsAtLevel(character, curves, level, ascension) {
    const p = character?.progression;
    if (!p) throw new Error('Character progression unavailable');
    const stage = p.ascensions[ascension];
    const extra = p.extraLevels.some(row => row.level === level && row.ascension === ascension);
    if (!Number.isInteger(level) || !Number.isInteger(ascension) || !stage || (!extra && (level < stage.minLevel || level > stage.maxLevel))) throw new RangeError('Invalid character level / ascension combination');
    const growth = {};
    for (const stat of p.baseStats) {
        const multiplier = curves?.[stat.curve]?.[level];
        if (!Number.isFinite(multiplier)) throw new Error(`Missing character curve ${stat.curve}/${level}`);
        growth[stat.prop] = stat.initial * multiplier;
    }
    const total = {};
    for (const group of [growth, stage.addStats, p.innateStats]) for (const [prop, value] of Object.entries(group)) total[prop] = (total[prop] ?? 0) + value;
    return { growth, ascension: { ...stage.addStats }, innate: { ...p.innateStats }, total, scope: p.scope };
}
