import assert from 'node:assert/strict';
import test from 'node:test';
import { currentUsefulRolls, estimateReshape, reshapeUpgradeCount } from './artifact-reshape.js';

function piece(rolls) {
    const subStats = Object.entries(rolls).map(([subStatName, qualities]) => ({
        subStatName, upgrades: qualities.map(rv => ({ rv })),
    }));
    return { rarity: 5, level: 20, totalRolls: subStats.reduce((sum, stat) => sum + stat.upgrades.length, 0), subStats };
}

const crit = new Set(['CR', 'CD']);
const four = piece({ CR: [70, 90], CD: [80, 100], ATK: [70, 90], DEF: [70, 80] });
const five = piece({ CR: [70, 90, 100], CD: [80, 100], ATK: [70, 90], DEF: [70, 80] });

test('only complete 5-star pieces at +20 are eligible, with four or five movable rolls', () => {
    assert.equal(reshapeUpgradeCount(four), 4);
    assert.equal(reshapeUpgradeCount(five), 5);
    for (const artifact of [null, { ...four, level: 16 }, { ...four, rarity: 4 }, { ...four, totalRolls: 9 }]) {
        assert.equal(reshapeUpgradeCount(artifact), 0);
    }
    assert.equal(reshapeUpgradeCount(piece({ CR: [70, 90], CD: [80, 100], ATK: [70, 90], DEF: [70, 75] })), 0);
    assert.equal(reshapeUpgradeCount({ ...four, subStats: [...four.subStats.slice(0, 3), four.subStats[0]] }), 0);
});

test('a late guarantee of two leaves the five in sixteen winning outcomes above two crit upgrades', () => {
    assert.deepEqual(currentUsefulRolls(four, crit), { upgrades: 2, rv: 340, minBaseRv: 150, maxBaseRv: 190 });
    assert.deepEqual(estimateReshape(four, crit, crit, 2).rolls, { gain: 5 / 16, tie: 11 / 16, loss: 0 });
    assert.deepEqual(estimateReshape(four, crit, crit, 3).rolls, { gain: 1, tie: 0, loss: 0 });
    assert.deepEqual(estimateReshape(five, crit, crit, 2).rolls, { gain: 6 / 32, tie: 10 / 32, loss: 16 / 32 });
});

test('a useful unprioritized line still counts, and the guarantee is shared by the pair', () => {
    const priority = new Set(['CR', 'ATK']);
    const fourForced = estimateReshape(four, crit, priority, 4);
    assert.deepEqual(fourForced.rolls, { gain: 5 / 16, tie: 6 / 16, loss: 5 / 16 });
    const withUsefulUnprioritized = estimateReshape(four, new Set(['CR', 'CD', 'ATK']), priority, 4);
    assert.deepEqual(withUsefulUnprioritized.rolls, { gain: 1, tie: 0, loss: 0 });
    const onlyUsefulUnprioritized = estimateReshape(four, crit, new Set(['ATK', 'DEF']), 2);
    assert.deepEqual(onlyUsefulUnprioritized.rolls, { gain: 0, tie: 11 / 16, loss: 5 / 16 });
    const noUseful = estimateReshape(four, new Set(), priority, 4);
    assert.deepEqual(noUseful, { rolls: { gain: 0, tie: 1, loss: 0 }, rv: { min: 0, max: 0 } });
    assert.equal(estimateReshape(four, crit, new Set(['CR']), 2), null);
    assert.equal(estimateReshape(four, crit, new Set(['CR', 'EM']), 2), null);
});

test('equal upgrade counts can improve RV and ambiguous base rolls give conservative bounds', () => {
    const ambiguous = piece({ CR: [70, 100, 100], CD: [100, 70, 100], ATK: [80], DEF: [80] });
    const result = estimateReshape(ambiguous, crit, crit, 4);
    assert.deepEqual(result, { rolls: { gain: 0, tie: 1, loss: 0 }, rv: { min: 0, max: 106 / 256 } });
    const reordered = { ...ambiguous, subStats: ambiguous.subStats.map(stat => ({ ...stat, upgrades: [...stat.upgrades].reverse() })) };
    assert.deepEqual(estimateReshape(reordered, crit, crit, 4), result);

    const exactBase = piece({ CR: [70, 70, 70], CD: [70, 70, 70], ATK: [80], DEF: [80] });
    assert.deepEqual(estimateReshape(exactBase, crit, crit, 4).rv, { min: 255 / 256, max: 255 / 256 });
});
