import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { linkedCharacterId } from './character-link.js';

const catalog = JSON.parse(await readFile(new URL('../../data/catalog.json', import.meta.url), 'utf8'));
const characters = [10000106, 10000052, 10000046, 10000130, 999999999].map(avatarId => ({ avatarId }));

test('links by ID and by name resolve to the same character in the profile', () => {
    assert.equal(linkedCharacterId(catalog, characters, '10000106'), 10000106);
    assert.equal(linkedCharacterId(catalog, characters, 'mavuika'), 10000106);
    assert.equal(linkedCharacterId(catalog, characters, '999999999'), 999999999);
});

test('name links work in both site languages and normalize accents and separators', () => {
    assert.equal(linkedCharacterId(catalog, characters, 'raiden-shogun'), 10000052);
    assert.equal(linkedCharacterId(catalog, characters, 'Shogun Raiden'), 10000052);
    assert.equal(linkedCharacterId(catalog, characters, ' HU-TAO '), 10000046);
    assert.equal(linkedCharacterId(catalog, characters, 'linnea'), 10000130);
});

test('missing or ambiguous characters leave the profile without a selection', () => {
    for (const reference of [null, '', '---', 'furina', '10000089', 'unknown-character-999999999']) {
        assert.equal(linkedCharacterId(catalog, characters, reference), null);
    }
    const overriddenCatalog = {
        ...catalog,
        curated: { ...catalog.curated, overrides: { 10000046: { nombre: 'Mavuika' } } },
    };
    assert.equal(linkedCharacterId(overriddenCatalog, characters, 'mavuika'), null);
    assert.equal(linkedCharacterId(overriddenCatalog, characters, '10000106'), 10000106);
});
