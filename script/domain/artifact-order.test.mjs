import assert from 'node:assert/strict';
import test from 'node:test';
import { sortArtifacts } from './artifact-order.js';

const CR = 'FIGHT_PROP_CRITICAL';
const CD = 'FIGHT_PROP_CRITICAL_HURT';
const stat = (propId, subStatName, value, rv) => ({ propId, subStatName, value, totalValue: value, upgrades: [{ rv }] });
const a = { name: 'Copa', set: 'Nómada del Invierno', character: { name: 'Nahida' }, mainStat: 'ATK%', addedAt: '2026-01-03T00:00:00Z', subStats: [stat(CR, 'CR', 10, 260)] };
const b = { name: 'Ánfora', set: 'Cazador Fantasmal', mainStat: 'HP%', addedAt: null, subStats: [stat(CD, 'CD', 24, 400)] };
const c = { name: 'Vasija', set: 'Final del Gladiador', character: { name: 'Ámber' }, mainStat: 'EM', addedAt: '2026-01-01T00:00:00Z', subStats: [stat(CD, 'CD', 6, 80), stat(CR, 'CR', 4, 100)] };
const records = [a, b, c];
const sorted = (key, direction, prop, stats) => sortArtifacts(records, { key, direction, prop }, 'es', stats);

test('artifact sort uses localized text and keeps unknown dates last in both directions', () => {
    assert.deepEqual(sorted('name', 'ascending'), [b, a, c]);
    assert.deepEqual(sorted('main', 'descending'), [b, c, a]);
    assert.deepEqual(sorted('addedAt', 'ascending'), [c, a, b]);
    assert.deepEqual(sorted('addedAt', 'descending'), [a, c, b]);
    assert.deepEqual(sorted('set', 'ascending'), [b, c, a]);
    assert.deepEqual(sorted('set', 'descending'), [a, c, b]);
    assert.deepEqual(sorted('character', 'ascending'), [c, a, b]);
    assert.deepEqual(sorted('character', 'descending'), [a, c, b]);
    assert.deepEqual(records, [a, b, c]);
});

test('substat sort finds the stat in any column and leaves pieces without it at the end', () => {
    assert.deepEqual(sorted('sub', 'ascending', CR), [c, a, b]);
    assert.deepEqual(sorted('sub', 'descending', CR), [a, c, b]);
    assert.deepEqual(sorted('cv', 'descending'), [b, a, c]);
    assert.deepEqual(sorted('rv', 'descending', undefined, new Set(['CD'])), [b, c, a]);
    assert.deepEqual(sorted('rv', 'descending', undefined, new Set(['CR'])), [a, c, b]);
});
