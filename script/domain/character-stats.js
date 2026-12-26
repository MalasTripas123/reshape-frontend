const observedStats = [
    ['hp', 2000, 'HP.webp', 1, 2],
    ['attack', 2001, 'ATK.webp', 4],
    ['defense', 2002, 'DEF.webp', 7],
    ['energyRecharge', 23, 'ER.webp', null, null, true],
    ['elementalMastery', 28, 'EM.webp'],
    ['critRate', 20, 'CR.webp', null, null, true],
    ['critDamage', 22, 'CD.webp', null, null, true],
    ['pyroDamage', 40, 'pyro.png', null, null, true],
    ['electroDamage', 41, 'electro.png', null, null, true],
    ['hydroDamage', 42, 'hydro.png', null, null, true],
    ['dendroDamage', 43, 'dendro.png', null, null, true],
    ['anemoDamage', 44, 'anemo.png', null, null, true],
    ['geoDamage', 45, 'geo.png', null, null, true],
    ['cryoDamage', 46, 'cryo.png', null, null, true],
    ['physicalDamage', 30, 'phys.png', null, null, true],
];

export function observedCharacterStats(properties = {}) {
    return observedStats.flatMap(([key, id, icon, baseId, bonusId, isPercent = false]) => {
        const raw = properties[id];
        const value = isPercent ? Math.round(Math.round(raw * 10000) / 10) / 10 : Math.round(raw);
        if (!Number.isFinite(value) || value === 0) return [];
        const base = Math.round(properties[baseId]);
        const bonus = bonusId ? Math.round(properties[bonusId]) : Math.round(raw - base);
        return [{ key, value, icon: `./assets/attributes/${icon}`, isPercent,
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
