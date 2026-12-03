const ROLL_QUALITY = [70, 80, 90, 100];
export const RESHAPE_GUARANTEES = [2, 3, 4];

export function reshapeUpgradeCount(artifact) {
    if (artifact?.rarity !== 5 || artifact.level !== 20 || ![8, 9].includes(artifact.totalRolls)) return 0;

    const stats = artifact.subStats ?? [];
    const names = new Set(stats.map(stat => stat.subStatName));
    if (stats.length !== 4 || names.size !== 4 || [...names].some(name => typeof name !== 'string' || !name)) return 0;

    const complete = stats.every(stat => stat.upgrades?.length && stat.upgrades.every(roll => ROLL_QUALITY.includes(roll.rv)));
    const total = stats.reduce((sum, stat) => sum + (stat.upgrades?.length ?? 0), 0);
    return complete && total === artifact.totalRolls ? total - stats.length : 0;
}

export function currentUsefulRolls(artifact, usefulStats) {
    const useful = artifact.subStats.filter(stat => usefulStats.has(stat.subStatName));
    let upgrades = 0;
    let rv = 0;
    let minBaseRv = 0;
    let maxBaseRv = 0;
    for (const stat of useful) {
        const qualities = stat.upgrades.map(roll => roll.rv);
        // One value belongs to the base line even if the artifact gained it at +4.
        upgrades += qualities.length - 1;
        rv += qualities.reduce((sum, quality) => sum + quality, 0);
        minBaseRv += Math.min(...qualities);
        maxBaseRv += Math.max(...qualities);
    }
    return { upgrades, rv, minBaseRv, maxBaseRv };
}

function rollDistribution(upgrades, guarantee, stats) {
    const prioritized = stats.filter(stat => stat.prioritized);
    let outcomes = new Map([['0:0:0', { hits: 0, useful: 0, rv: 0, chance: 1 }]]);

    for (let remaining = upgrades; remaining > 0; remaining--) {
        const next = new Map();
        for (const state of outcomes.values()) {
            // Use the guarantee only when every remaining upgrade must hit the pair.
            const targets = guarantee - state.hits === remaining ? prioritized : stats;
            for (const stat of targets) {
                const hits = state.hits + Number(stat.prioritized);
                const useful = state.useful + Number(stat.useful);
                const qualities = stat.useful ? ROLL_QUALITY : [0];
                const chance = state.chance / (targets.length * qualities.length);
                for (const quality of qualities) {
                    const rv = state.rv + quality;
                    const key = `${hits}:${useful}:${rv}`;
                    const existing = next.get(key);
                    if (existing) existing.chance += chance;
                    else next.set(key, { hits, useful, rv, chance });
                }
            }
        }
        outcomes = next;
    }
    return outcomes.values();
}

export function estimateReshape(artifact, usefulStats, priorityStats, guarantee) {
    const upgrades = reshapeUpgradeCount(artifact);
    if (!upgrades || priorityStats.size !== 2 || !RESHAPE_GUARANTEES.includes(guarantee)) return null;

    const stats = artifact.subStats.map(({ subStatName }) => ({
        prioritized: priorityStats.has(subStatName), useful: usefulStats.has(subStatName),
    }));
    if (stats.filter(stat => stat.prioritized).length !== 2) return null;

    const current = currentUsefulRolls(artifact, usefulStats);
    const rolls = { gain: 0, tie: 0, loss: 0 };
    const rv = { min: 0, max: 0 };
    for (const outcome of rollDistribution(upgrades, guarantee, stats)) {
        const result = Math.sign(outcome.useful - current.upgrades);
        rolls[result > 0 ? 'gain' : result < 0 ? 'loss' : 'tie'] += outcome.chance;

        // The base RV is retained under this model. The extrema cover every
        // possible choice of one base roll per useful line in the Enka data.
        if (outcome.rv + current.minBaseRv > current.rv) rv.min += outcome.chance;
        if (outcome.rv + current.maxBaseRv > current.rv) rv.max += outcome.chance;
    }
    return { rolls, rv };
}
