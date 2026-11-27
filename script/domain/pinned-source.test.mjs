import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceValue } from '../../../tools/pinned-game-source.mjs';

test('pinned game values support reviewed 7.1 and 7.2 schemas without guessing fields', () => {
    assert.equal(sourceValue({ propType: 'FIGHT_PROP_ATTACK_PERCENT', GGKIEIJLCJJ: 0.18 }), 0.18);
    assert.equal(sourceValue({ propType: 'FIGHT_PROP_ATTACK_PERCENT', value: 0.18 }), 0.18);
    assert.equal(sourceValue({}), 0);
    assert.throws(() => sourceValue({ value: 1, GGKIEIJLCJJ: 2 }), /schema changed/);
    assert.throws(() => sourceValue({ unknownValue: 1 }), /schema changed/);
    assert.throws(() => sourceValue({ value: '1' }), /Invalid/);
});
