import { resolveCharacter } from '../catalog/model.js';

function nameSlug(name) {
    return name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
}

export function linkedCharacterId(catalog, characters, reference) {
    const value = String(reference ?? '').trim();
    if (!value) return null;
    if (/^\d+$/.test(value)) {
        return characters.find(character => String(character.avatarId) === value)?.avatarId ?? null;
    }

    const slug = nameSlug(value);
    if (!slug) return null;
    const matches = new Set();
    for (const { avatarId, skillDepotId } of characters) {
        if (['es', 'en'].some(language => {
            const character = resolveCharacter(catalog, avatarId, language, skillDepotId);
            return character.metadataAvailable && nameSlug(character.nombre) === slug;
        })) matches.add(avatarId);
    }
    return matches.size === 1 ? matches.values().next().value : null;
}
