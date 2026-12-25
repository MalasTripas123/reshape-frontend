import assert from 'node:assert/strict';
import test from 'node:test';
import {
    analyzeArtifact,
    artifactCvStars,
    artifactRvStars,
    calculateArtifactRv,
    calculateCritValue,
    calculateMaxRolls,
    calculateRolls,
    countArtifactStats,
    getMaxUsefulSubstats,
    isMainStatUseful,
} from './maximizer-calculator.js';

const dpsStats = new Set(['CR', 'CD', 'ATK%', 'ER']);

assert.equal(calculateRolls(4, 4), 9);
assert.equal(calculateRolls(4, 3), 8);
assert.equal(calculateRolls(0, 4), 0);

assert.equal(getMaxUsefulSubstats('copa', dpsStats, true), 4);
assert.equal(getMaxUsefulSubstats('copa', dpsStats, false), 3);
assert.equal(getMaxUsefulSubstats('reloj', dpsStats, true), 3);
assert.equal(calculateMaxRolls(dpsStats, true).totalRollsMaximos, 43);
assert.equal(calculateMaxRolls(dpsStats, false).totalRollsMaximos, 42);

const electroGoblet = {
    type: 'Copa',
    mainStat: 'Electro%',
    mainStatValue: 46.6,
    isElemental: true,
    totalRolls: 9,
    subStats: [
        {
            subStatName: 'CR',
            value: 6.2,
            upgrades: [
                { value: 3.1, rv: 80 },
                { value: 3.1, rv: 80 },
            ],
        },
        {
            subStatName: 'CD',
            value: 13.2,
            upgrades: [
                { value: 6.6, rv: 90 },
                { value: 6.6, rv: 90 },
            ],
        },
        {
            subStatName: 'ATK%',
            value: 5.8,
            upgrades: [
                { value: 5.8, rv: 100 },
            ],
        },
        {
            subStatName: 'DEF',
            value: 23,
            upgrades: [
                { value: 23, rv: 100 },
            ],
        },
    ],
};

assert.equal(isMainStatUseful(electroGoblet, dpsStats, true), true);
assert.equal(isMainStatUseful(electroGoblet, dpsStats, false), false);
assert.equal(calculateArtifactRv(electroGoblet, dpsStats), 440);
assert.equal(calculateCritValue(electroGoblet), 25.6);

test('artifact RV ratings use the theoretical percentage and the requested boundaries', () => {
    const cases = [[0, 1], [39.9, 1], [40, 2], [49.9, 2], [50, 3], [69.9, 3], [70, 4], [85.9, 4], [86, 5], [100, 5]];
    for (const [percent, stars] of cases) assert.equal(artifactRvStars(percent), stars);
    assert.equal(artifactRvStars(analyzeArtifact(electroGoblet, dpsStats, true).theoreticalTotalPercent), 2);
});

test('crit ratings lower the maximum only for a crown with a critical main stat', () => {
    const cases = [[0, 1], [10.88, 1], [10.9, 2], [21.76, 2], [21.8, 3], [32.64, 3], [32.7, 4], [43.52, 4], [43.6, 5], [54.4, 5]];
    for (const [cv, stars] of cases) assert.equal(artifactCvStars(electroGoblet, cv), stars);
    assert.equal(artifactCvStars({ type: 'Corona', mainStat: 'CR' }, 37.28), 4);
    assert.equal(artifactCvStars({ type: 'Corona', mainStat: 'CR' }, 37.3), 5);
    assert.equal(artifactCvStars({ type: 'Corona', mainStat: 'CD' }, 46.6), 5);
    assert.equal(artifactCvStars({ type: 'Corona', mainStat: 'HP%' }, 37.3), 4);
});

const analysis = analyzeArtifact(electroGoblet, dpsStats, true);
assert.equal(analysis.currentRv, 440);
assert.equal(analysis.currentRolls, 5);
assert.equal(analysis.initialSubstats, 4);
assert.equal(analysis.currentMaxRolls, 8);
assert.equal(analysis.theoreticalMaxRolls, 9);
assert.equal(analysis.usefulSubstats.length, 3);

const summary = countArtifactStats([electroGoblet], dpsStats, true);
assert.equal(summary.count, 5);
assert.equal(summary.rollQuality, 440);
assert.equal(summary.principalStatsCount, 1);
assert.equal(summary.artifactBreakDown.Copa.artifRV, 440);

console.log('maximizer-calculator tests passed');

// Flat stats are independent, capped at four substats and excluded by fixed mains.
assert.equal(getMaxUsefulSubstats('flor', new Set(['HP'])), 0);
assert.equal(getMaxUsefulSubstats('pluma', new Set(['ATK'])), 0);
assert.equal(getMaxUsefulSubstats('reloj', new Set(['DEF'])), 1);
assert.equal(getMaxUsefulSubstats('corona', new Set(['ATK', 'DEF'])), 2);
assert.equal(getMaxUsefulSubstats('copa', new Set(['HP%', 'ATK%', 'DEF%', 'CR', 'CD', 'EM', 'ER', 'HP', 'ATK', 'DEF'])), 4);
assert.equal(countArtifactStats([electroGoblet], new Set(['DEF%'])).count, 0);
assert.equal(countArtifactStats([electroGoblet], new Set(['DEF'])).count, 1);

// Includes each useful base roll and each upgrade. A fourth selected substat
// unlocks its base roll; three-start pieces have four upgrades instead of five.
const flower = {
    type: 'Flor', mainStat: 'HP', totalRolls: 9,
    subStats: [['CR', 3], ['CD', 2], ['EM', 2], ['ER', 2]].map(([subStatName, count]) => ({
        subStatName, upgrades: Array.from({ length: count }, () => ({ value: 1, rv: 100 })),
    })),
};
const mityaStats = new Set(['CR', 'CD', 'EM']);
const flowerAnalysis = analyzeArtifact(flower, mityaStats);
assert.equal(flowerAnalysis.currentRolls, 7);
assert.equal(flowerAnalysis.currentMaxRolls, 8);
assert.equal(flowerAnalysis.currentRolls, countArtifactStats([flower], mityaStats).count);
const withRecharge = analyzeArtifact(flower, new Set([...mityaStats, 'ER']));
assert.equal(withRecharge.currentRolls, 9);
assert.equal(withRecharge.currentMaxRolls, 9);
const threeStart = { ...flower, totalRolls: 8, subStats: flower.subStats.map(stat => stat.subStatName === 'ER' ? { ...stat, upgrades: stat.upgrades.slice(0, 1) } : stat) };
const threeStartAnalysis = analyzeArtifact(threeStart, mityaStats);
assert.equal(threeStartAnalysis.initialSubstats, 3);
assert.equal(threeStartAnalysis.currentRolls, 7);
assert.equal(threeStartAnalysis.currentMaxRolls, 7);
assert.equal(analyzeArtifact(threeStart, new Set([...mityaStats, 'ER'])).currentMaxRolls, 8);
assert.equal(analyzeArtifact(flower, []).currentRolls, 0);
assert.equal(analyzeArtifact(flower, []).currentMaxRolls, 0);
