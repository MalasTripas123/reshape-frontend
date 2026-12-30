import { catalog, getCharacter } from '../catalog/store.js';
import { equippedSets } from '../domain/artifact-summary.js';
import { ELEMENTAL_DAMAGE_STATS, observedCharacterStats } from '../domain/character-stats.js';
import { characterCardElement } from '../domain/character-card-stats.js';
import { calculateCritValue } from '../domain/maximizer-calculator.js';
import { artifactStatIsPercent, getArtifactPieceImage, getArtifactTypeLabel, getStatNameParced, parseArtifacts } from '../parcing/artifact-properties.js';
import { localCharacterBanner } from '../domain/character-banner.js';
import { getCurrentLanguage, t } from './language.js';
import { loadTeyvatCloudMask } from './page-atmosphere.js';

const slots = [
    ['EQUIP_BRACER', 'flower'], ['EQUIP_NECKLACE', 'plume'], ['EQUIP_SHOES', 'sands'],
    ['EQUIP_RING', 'goblet'], ['EQUIP_DRESS', 'circlet'],
];
const placeholder = './assets/character-placeholder.svg';
const flowerSlot = slots[0][0];
const flowerPlaceholder = './assets/artifacts/flower.webp';
const statLabels = {
    HP: 'HP', ATK: 'ATK', DEF: 'DEF', 'HP%': 'hp', 'ATK%': 'attack', 'DEF%': 'defense',
    CR: 'critRate', CD: 'critDamage', EM: 'mastery', ER: 'recharge',
};

function statLabel(name, prop) {
    if (Object.hasOwn(statLabels, name)) return t(`maximizer.filters.${statLabels[name]}`);
    if (prop === 'FIGHT_PROP_PHYSICAL_ADD_HURT') return t('character.stats.physicalDamage');
    const element = /^(Anemo|Cryo|Dendro|Electro|Geo|Hydro|Pyro)%$/.exec(name)?.[1];
    return element ? t(`character.stats.${element.toLowerCase()}Damage`) : name || prop;
}

function imageFrom(url, signal) {
    return new Promise((resolve, reject) => {
        const image = new Image();
        image.crossOrigin = 'anonymous';
        const timeout = setTimeout(stop, 4500);
        function finish(value) {
            clearTimeout(timeout);
            signal.removeEventListener('abort', stop);
            image.onload = null;
            image.onerror = null;
            resolve(value);
        }
        function stop() {
            finish(null);
            image.removeAttribute('src');
        }
        image.onload = () => finish(image);
        image.onerror = () => finish(null);
        if (signal.aborted) {
            clearTimeout(timeout);
            reject(signal.reason);
            return;
        }
        signal.addEventListener('abort', stop, { once: true });
        image.src = url;
    });
}

function illustrationBounds(image) {
    if (!image) return null;
    const sample = document.createElement('canvas');
    const { naturalWidth, naturalHeight } = image;
    const scale = Math.min(1, 256 / Math.max(naturalWidth, naturalHeight));
    const width = sample.width = Math.max(1, Math.round(naturalWidth * scale));
    const height = sample.height = Math.max(1, Math.round(naturalHeight * scale));
    const context = sample.getContext('2d');
    context.drawImage(image, 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    let left = width;
    let right = 0;
    let top = height;
    let bottom = 0;
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (data[(y * width + x) * 4 + 3] < 24) continue;
            left = Math.min(left, x);
            right = Math.max(right, x + 1);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y + 1);
        }
    }
    if (right <= left || bottom <= top) return null;

    // Fit to the artwork, allowing room for faint details near its edges.
    const padding = Math.ceil(Math.max(right - left, bottom - top) * .035);
    const x = Math.max(0, left - padding);
    const y = Math.max(0, top - padding);
    return {
        x: x * naturalWidth / width,
        y: y * naturalHeight / height,
        w: (Math.min(width, right + padding) - x) * naturalWidth / width,
        h: (Math.min(height, bottom + padding) - y) * naturalHeight / height,
    };
}

export async function loadCharacterCard(character, signal) {
    const language = getCurrentLanguage();
    const numbers = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
    const crit = new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const number = (value, percent = false) => Number.isFinite(Number(value)) && value != null
        ? numbers.format(value) + (percent ? '%' : '') : '—';
    const shortLevel = t('characterCard.shortLevel');
    const empty = t('characterCard.empty');
    const text = {
        attributes: t('characterCard.attributes'), artifacts: t('characterCard.artifacts'), weapon: t('character.weapon'),
        talents: t('character.talents'), piece: t('artifactRegistry.piece'), main: t('characterCard.main'), substats: t('artifactRegistry.substats'),
        constellations: t('backgrounds.constellations'), empty, noSet: t('character.noSetBonus'),
    };
    const source = getCharacter(character.avatarId, 'en', character.skillDepotId);
    const englishName = source.nombre.normalize('NFD').replace(/\p{M}/gu, '');
    const portraitName = { 10000005: 'Aether', 10000007: 'Lumine' }[character.avatarId] ?? source.nombre;
    const artName = englishName.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
    const banner = character.assets.banner;
    const icon = character.assets.profileIcon;

    // All images used on canvas must be readable by the browser. Every
    // external image is requested with CORS, so a fallback cannot taint it.
    const pending = new Map();
    const load = async (...candidates) => {
        for (const url of new Set(candidates.filter(Boolean))) {
            signal.throwIfAborted();
            if (!pending.has(url)) pending.set(url, imageFrom(url, signal));
            const image = await pending.get(url);
            signal.throwIfAborted();
            if (image) return image;
        }
        return null;
    };
    const loadPiece = (src, ...fallbacks) => load(src && `./assets/artifacts/sets/${src.split('/').at(-1)}`, src, ...fallbacks);

    const artifacts = parseArtifacts(character.equipList);
    const element = characterCardElement(character.element);
    const cupProp = artifacts.find(artifact => artifact.slot === 'EQUIP_RING')?.mainPropId;
    const cupElement = ELEMENTAL_DAMAGE_STATS.find(stat => stat.mainPropId === cupProp)?.element;
    const cv = artifacts.reduce((sum, artifact) => sum + calculateCritValue(artifact), 0);
    const sets = equippedSets(artifacts).map(set => {
        const pieces = artifacts.filter(artifact => artifact.set === set.name);
        const flower = pieces.find(artifact => artifact.slot === flowerSlot);
        const iconName = catalog.generated.artifactSets?.[pieces[0].setId]?.iconName;
        const fallback = flower?.image ?? pieces[0].image;
        return { ...set, src: getArtifactPieceImage(iconName) || fallback, fallback };
    });
    const weapon = character.equippedWeapon;
    const weaponStats = weapon?.contributions?.equipment ?? {};
    const weaponDetails = Object.entries(weaponStats).flatMap(([prop, value]) => {
        if (prop === 'FIGHT_PROP_BASE_ATTACK') return t('characterCard.baseAttack', { value: number(Math.round(value)) });
        const name = getStatNameParced(prop);
        if (!name) return [];
        const percent = artifactStatIsPercent(prop);
        return `${number(percent ? value * 100 : Math.round(value), percent)} ${statLabel(name, prop)}`;
    }).join(' · ');

    const info = {
        name: character.name, element, cupElement, sets, text,
        constellation: character.constellation ?? 0,
        progress: [element, `${shortLevel} ${number(character.level || null)}`].filter(Boolean).join(' · '),
        totalCV: artifacts.length ? t('characterCard.totalCV', { value: crit.format(cv) }) : '',
        stats: observedCharacterStats(character.fightPropMap, { includeZero: true }).map(stat => ({
            ...stat, label: t(`character.stats.${stat.key}`), number: number(stat.value, stat.isPercent),
            split: stat.breakdown ? `${number(stat.breakdown.base)} ${stat.breakdown.bonus < 0 ? '−' : '+'} ${number(Math.abs(stat.breakdown.bonus))}` : '',
        })),
        weapon: weapon ? { name: weapon.name, details: weaponDetails,
            progress: [`${shortLevel} ${number(weapon.level)}`, weapon.refinement && `R${weapon.refinement}`].filter(Boolean).join(' · ') } : null,
        talents: (character.talents ?? []).map(talent => ({
            label: t(`character.${talent.kind}Short`), level: talent.level ?? '—', boosted: talent.extra > 0, icon: talent.icon,
        })),
        artifacts: slots.map(([slot, filename]) => {
            const artifact = artifacts.find(item => item.slot === slot);
            const type = getArtifactTypeLabel(slot);
            const fallback = `./assets/artifacts/${filename}.webp`;
            if (!artifact) return { type, fallback };
            return {
                type, fallback, name: artifact.name, set: artifact.set, level: artifact.level,
                src: artifact.image,
                main: statLabel(artifact.mainStat, artifact.mainPropId),
                mainValue: number(artifact.mainStatValue, artifactStatIsPercent(artifact.mainPropId)),
                cv: crit.format(calculateCritValue(artifact)),
                substats: artifact.subStats.map(stat => ({
                    label: statLabel(stat.subStatName, stat.propId), value: number(stat.totalValue, artifactStatIsPercent(stat.propId)),
                    count: stat.upgrades.length,
                })),
            };
        }),
    };

    [info.hero, info.face, info.elementIcon, info.constellationIcons, info.frame, info.water, info.teyvatClouds] = await Promise.all([
        load(source.metadataAvailable && `./assets/gacha-img/full/Character_${artName}_Full_Wish.webp`,
            localCharacterBanner(banner), banner, icon, placeholder),
        load(source.metadataAvailable && `./assets/pfp/${encodeURIComponent(portraitName)}_Icon.webp`, icon, localCharacterBanner(banner), placeholder),
        load(character.assets.elementIcon),
        Promise.all(Array.from({ length: 6 }, (_, index) => load(source.constellations?.[index]))),
        Promise.all(['top', 'center', 'bottom'].map(piece => load(`./assets/borders/${piece}.png`))),
        load('./assets/character-card/water.webp'),
        loadTeyvatCloudMask(),
        document.fonts.load('400 56px "Reshape Title"', character.name).catch(() => []),
        ...info.stats.map(async stat => { stat.image = await load(stat.icon); }),
        ...info.talents.map(async talent => { talent.image = await load(talent.icon); }),
        ...info.artifacts.map(async artifact => { artifact.image = await loadPiece(artifact.src, artifact.fallback); }),
        ...info.sets.map(async set => {
            set.image = await loadPiece(set.src);
            if (!set.image) set.image = await loadPiece(set.fallback, flowerPlaceholder);
        }),
        (async () => { if (info.weapon) info.weapon.image = await load(weapon.icon); })(),
    ]);
    info.heroBounds = illustrationBounds(info.hero);
    return info;
}
