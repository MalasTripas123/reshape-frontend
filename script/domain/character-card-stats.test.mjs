import { test } from 'node:test';
import assert from 'node:assert/strict';
import { characterCardElement, characterCardStats } from './character-card-stats.js';
import { observedCharacterStats } from './character-stats.js';

const stats = observedCharacterStats({
    2000: 28244, 2001: 1543, 2002: 978, 20: .602, 22: 2.307, 23: 1, 28: 280,
    40: .466, 41: .12, 42: .12, 43: .12, 44: .12, 45: .12, 46: .12, 30: .2,
}, { includeZero: true });
const options = {
    buildStats: ['HP%', 'EM', 'CR', 'CD'], elementalCup: true, highlightBuild: true,
    damageMode: 'character', specificElements: new Set(),
};
const highlighted = rows => rows.filter(row => row.highlighted).map(row => row.key);
const bonuses = rows => rows.flatMap(row => row.element ? [row.element] : []);

test('character cards highlight the selected build and its elemental bonus', () => {
    const card = { stats, element: 'Pyro', cupElement: 'Pyro' };
    const rows = characterCardStats(card, options);
    assert.deepEqual(highlighted(rows), ['hp', 'elementalMastery', 'critRate', 'critDamage', 'pyroDamage']);
    assert.deepEqual(bonuses(rows), ['Pyro']);
    assert(rows.some(row => row.key === 'physicalDamage'));
    assert.deepEqual(highlighted(characterCardStats(card, { ...options, highlightBuild: false })), []);
    assert.deepEqual(highlighted(characterCardStats(card, { ...options, buildStats: ['ATK'], elementalCup: false })), ['attack']);
});

test('element filters use Cryo for Skirk and can include a different goblet element', () => {
    const skirk = { stats, element: characterCardElement('Cryo-abyss'), cupElement: 'Cryo' };
    assert.deepEqual(bonuses(characterCardStats(skirk, options)), ['Cryo']);
    assert.equal(bonuses(characterCardStats(skirk, { ...options, damageMode: 'all' })).length, 7);

    const varka = { stats, element: 'Anemo', cupElement: 'Pyro' };
    const specific = characterCardStats(varka, {
        ...options, buildStats: [], damageMode: 'specific', specificElements: new Set(['Anemo', 'Pyro']),
    });
    assert.deepEqual(bonuses(specific), ['Pyro', 'Anemo']);
    assert.deepEqual(highlighted(specific), ['pyroDamage']);
    assert.deepEqual(highlighted(characterCardStats(varka, { ...options, buildStats: [] })), ['anemoDamage']);
});
