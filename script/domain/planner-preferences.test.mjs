import test from 'node:test';
import assert from 'node:assert/strict';
import { activeRollGoals, assignRolls, initialPlan, reconcileRolls } from './attribute-planner.js';
import { createPlannerPreferences, restorePlan, snapshotPlan } from './planner-preferences.js';

const first = { avatarId: 10000046, skillDepotId: 4601 };
const second = { avatarId: 10000052, skillDepotId: 5201 };
const generated = {
    characters: { [first.avatarId]: { weaponType: 'WEAPON_POLE' } },
    weapons: { 13501: { weaponType: 'WEAPON_POLE', maxLevel: 90, maxRefinement: 5, progression: { ascensions: { 6: { minLevel: 80, maxLevel: 90 } } } } },
    artifactSets: { 15001: {}, 15019: {} },
};

function storageFixture() {
    const data = new Map();
    return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
}

const equippedWith = count => [{ subStats: [{ subStatName: 'ER', upgrades: Array(count).fill({ rv: 90 }) }] }];

test('switching character, account or variant isolates settings and reopening restores the saved simulation', () => {
    const storage = storageFixture();
    const preferences = createPlannerPreferences(() => storage);
    const plan = initialPlan(first, generated, equippedWith(3));
    Object.assign(plan, { weaponId: '13501', weaponAscension: 6, weaponLevel: null, refinement: 2, quality: 5, setMode: '2+2', set1: '15001', set2: '15019' });
    plan.mains.goblet = 'Hydro%';
    const selection = { stats: ['ER', 'CD'], elementalCup: true, preset: 'custom' };
    assignRolls(plan, selection.stats, 'ER', 0);
    assignRolls(plan, selection.stats, 'CD', 8);
    preferences.save('123', first, { selection, simulation: snapshotPlan(plan) });

    assert.equal(preferences.load('123', second), null);
    preferences.save('123', second, { simulation: { quality: 1 } });
    assert.equal(preferences.load('456', first), null);
    assert.equal(preferences.load('123', { ...first, skillDepotId: 4602 }), null);

    const reopened = createPlannerPreferences(() => storage);
    const saved = reopened.load('123', first);
    assert.deepEqual(saved.selection, selection);
    assert.equal(reopened.load('123', second).simulation.quality, 1);

    const restored = initialPlan(first, generated, equippedWith(6));
    restorePlan(restored, saved.simulation, generated, first);
    reconcileRolls(restored, saved.selection.stats);
    assert.deepEqual(snapshotPlan(restored), snapshotPlan(plan));
    assert.deepEqual(restored.equippedRolls, { ER: 6 });
    assert.deepEqual(activeRollGoals(restored, saved.selection.stats), { ER: 0, CD: 8 });
});

test('reset persists the selection and starts with freshly equipped rolls', () => {
    const preferences = createPlannerPreferences(() => storage);
    const storage = storageFixture();
    const selection = { stats: ['ER'], elementalCup: false, preset: 'custom' };
    preferences.save('123', first, { selection, simulation: { quality: 5, goals: { ER: 10 } } });
    preferences.save('123', first, { selection, simulation: null });

    const saved = preferences.load('123', first);
    const restored = initialPlan(first, generated, equippedWith(4));
    restorePlan(restored, saved.simulation, generated, first);
    reconcileRolls(restored, saved.selection.stats);
    assert.deepEqual(saved.selection, selection);
    assert.equal(restored.quality, 3);
    assert.deepEqual(restored.rolls, { ER: 4 });
    assert.deepEqual(activeRollGoals(restored, saved.selection.stats), {});
});

test('storage restrictions still allow switching characters without losing edits in the open page', () => {
    const preferences = createPlannerPreferences(() => { throw new Error('Storage is disabled'); });
    const plan = initialPlan(first, generated);
    plan.mains.circlet = 'CR';
    preferences.save('123', first, { simulation: snapshotPlan(plan) });
    plan.mains.circlet = 'CD';

    assert.equal(preferences.load('123', second), null);
    assert.equal(preferences.load('123', first).simulation.mains.circlet, 'CR');
});
