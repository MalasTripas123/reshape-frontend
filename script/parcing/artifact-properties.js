// Mapa liviano de localizaciones publicado por Enka para resolver hashes de nombres.
import { generatedArtifactSetsById, generatedArtifactSetsByLocale } from './generated-game-data.js';
import { getCurrentLanguage, t } from '../ui/language.js';
import { catalog } from '../catalog/store.js';

const textMaps = catalog.generated.localizations;

// tipo artefacto
const artifactTypes = {
    EQUIP_BRACER: 'Flor',
    EQUIP_NECKLACE: 'Pluma',
    EQUIP_SHOES: 'Reloj',
    EQUIP_RING: 'Copa',
    EQUIP_DRESS: 'Corona',
}
export const getArtifactTypeParced = (equipType) => artifactTypes[equipType] ?? '';
export const getArtifactTypeLabel = (equipType) => t(`artifacts.types.${equipType}`) || getArtifactTypeParced(equipType);

// set
export const getSetName = (setNameTextMapHash, artifactFlat = {}) => {
    const textMap = getCurrentTextMap();
    const directName = textMap[setNameTextMapHash];
    if (directName) return directName;

    const numericHash = Number(setNameTextMapHash);
    if (Number.isFinite(numericHash)) {
        const shiftedName = textMap[String(numericHash + 512)];
        if (shiftedName) return shiftedName;
    }

    const setId = getSetIdFromArtifactIcon(artifactFlat.icon);
    const localizedGeneratedName = generatedArtifactSetsByLocale[getCurrentLanguage()]?.[setId];
    if (setId && localizedGeneratedName) return localizedGeneratedName;
    if (setId && generatedArtifactSetsById[setId]) return generatedArtifactSetsById[setId];

    return t('artifacts.unknown');
};

export const getArtifactPieceImage = (icon = '') => {
    const iconName = getArtifactIconName(icon);
    return /^[\w-]+$/.test(iconName) ? `https://enka.network/ui/${iconName}.png` : '';
};

function getSetIdFromArtifactIcon(icon = '') {
    return String(icon).match(/UI_RelicIcon_(\d+)_/)?.[1] ?? '';
}

function getArtifactIconName(icon = '') {
    return String(icon).split('/').pop()?.replace(/\.png$/i, '') ?? '';
}

function getCurrentTextMap() {
    return textMaps[getCurrentLanguage()] ?? textMaps.es;
}

// nombres stats
const statNames = {
    FIGHT_PROP_CHARGE_EFFICIENCY: 'ER',
    FIGHT_PROP_ELEMENT_MASTERY: 'EM',
    FIGHT_PROP_HP: 'HP',
    FIGHT_PROP_HP_PERCENT: 'HP%',
    FIGHT_PROP_ATTACK: 'ATK',
    FIGHT_PROP_ATTACK_PERCENT: 'ATK%',
    FIGHT_PROP_DEFENSE: 'DEF',
    FIGHT_PROP_DEFENSE_PERCENT: 'DEF%',
    FIGHT_PROP_CRITICAL_HURT: 'CD',
    FIGHT_PROP_CRITICAL: 'CR',
    
    FIGHT_PROP_ELEC_ADD_HURT: 'Electro%',
    FIGHT_PROP_FIRE_ADD_HURT: 'Pyro%',
    FIGHT_PROP_ICE_ADD_HURT: 'Cryo%',
    FIGHT_PROP_WATER_ADD_HURT: 'Hydro%',
    FIGHT_PROP_GRASS_ADD_HURT: 'Dendro%',
    FIGHT_PROP_WIND_ADD_HURT: 'Anemo%',
    FIGHT_PROP_ROCK_ADD_HURT: 'Geo%',
    FIGHT_PROP_PHYSICAL_ADD_HURT: () => t('artifacts.stats.physicalDamage'),

    FIGHT_PROP_ELEC_SUB_HURT: 'ElectroRes',
    FIGHT_PROP_FIRE_SUB_HURT: 'PyroRes',
    FIGHT_PROP_ICE_SUB_HURT: 'CryoRes',
    FIGHT_PROP_WATER_SUB_HURT: 'HydroRes',
    FIGHT_PROP_GRASS_SUB_HURT: 'DendroRes',
    FIGHT_PROP_WIND_SUB_HURT: 'AnemoRes',
    FIGHT_PROP_ROCK_SUB_HURT: 'GeoRes',
    FIGHT_PROP_PHYSICAL_SUB_HURT: () => t('artifacts.stats.physicalResistance'),

    FIGHT_PROP_HEAL_ADD: () => t('artifacts.stats.healBonus'),
    FIGHT_PROP_HEALED_ADD: () => t('artifacts.stats.healedBonus'),

}
export const getStatNameParced = (statName) => {
    const parsedName = statNames[statName];
    return typeof parsedName === 'function' ? parsedName() : parsedName ?? '';
};

// subidas
const upgradeValue = {
    501231: { valor: 0.0453, stat: 'ER', RV: 70 },
    501232: { valor: 0.0518, stat: 'ER', RV: 80 },
    501233: { valor: 0.0583, stat: 'ER', RV: 90 },
    501234: { valor: 0.0648, stat: 'ER', RV: 100 },

    501241: { valor: 16.32, stat: 'EM', RV: 70 },
    501242: { valor: 18.65, stat: 'EM', RV: 80 },
    501243: { valor: 20.98, stat: 'EM', RV: 90 },
    501244: { valor: 23.31, stat: 'EM', RV: 100 },

    501021: { valor: 209.13, stat: 'HP', RV: 70 },
    501022: { valor: 239, stat: 'HP', RV: 80 },
    501023: { valor: 268.88, stat: 'HP', RV: 90 },
    501024: { valor: 298.75, stat: 'HP', RV: 100 },

    501031: { valor: 0.0408, stat: 'HP%', RV: 70 },
    501032: { valor: 0.0466, stat: 'HP%', RV: 80 },
    501033: { valor: 0.0525, stat: 'HP%', RV: 90 },
    501034: { valor: 0.0583, stat: 'HP%', RV: 100 },

    501051: { valor: 13.62, stat: 'ATK', RV: 70 },
    501052: { valor: 15.56, stat: 'ATK', RV: 80 },
    501053: { valor: 17.51, stat: 'ATK', RV: 90 },
    501054: { valor: 19.45, stat: 'ATK', RV: 100 },

    501061: { valor: 0.0408, stat: 'ATK%', RV: 70 },
    501062: { valor: 0.0466, stat: 'ATK%', RV: 80 },
    501063: { valor: 0.0525, stat: 'ATK%', RV: 90 },
    501064: { valor: 0.0583, stat: 'ATK%', RV: 100 },

    501081: { valor: 16.2, stat: 'DEF', RV: 70 },
    501082: { valor: 18.52, stat: 'DEF', RV: 80 },
    501083: { valor: 20.83, stat: 'DEF', RV: 90 },
    501084: { valor: 23.15, stat: 'DEF', RV: 100 },

    501091: { valor: 0.051, stat: 'DEF%', RV: 70 },
    501092: { valor: 0.0583, stat: 'DEF%', RV: 80 },
    501093: { valor: 0.0656, stat: 'DEF%', RV: 90 },
    501094: { valor: 0.0729, stat: 'DEF%', RV: 100 },

    501201: { valor: 0.0272, stat: 'CR', RV: 70 },
    501202: { valor: 0.0311, stat: 'CR', RV: 80 },
    501203: { valor: 0.035, stat: 'CR', RV: 90 },
    501204: { valor: 0.0389, stat: 'CR', RV: 100 },

    501221: { valor: 0.0544, stat: 'CD', RV: 70 },
    501222: { valor: 0.0622, stat: 'CD', RV: 80 },
    501223: { valor: 0.0699, stat: 'CD', RV: 90 },
    501224: { valor: 0.0777, stat: 'CD', RV: 100 },
}

const maxRollByStat = new Map(Object.values(upgradeValue).filter(roll => roll.RV === 100).map(roll => [roll.stat, roll.valor]));

export function getUpgradesValue(id) {
    if (Object.hasOwn(upgradeValue, id)) return upgradeValue[id];
    const source = catalog.generated.artifactRollValues?.[id];
    if (!Array.isArray(source)) return undefined;
    const [prop, valor] = source;
    const stat = getStatNameParced(prop);
    const max = maxRollByStat.get(stat);
    return max ? { valor, stat, RV: Math.round(valor * 100 / max) } : undefined;
}

const elementalProps = new Set(['FIRE', 'ELEC', 'WATER', 'GRASS', 'WIND', 'ROCK', 'ICE', 'PHYSICAL']
    .map(element => `FIGHT_PROP_${element}_ADD_HURT`));
const flatProps = new Set(['FIGHT_PROP_HP', 'FIGHT_PROP_ATTACK', 'FIGHT_PROP_DEFENSE', 'FIGHT_PROP_ELEMENT_MASTERY']);
const percentRolls = new Set(['ER', 'HP%', 'ATK%', 'DEF%', 'CR', 'CD']);

export const artifactStatIsPercent = prop => !flatProps.has(prop);

export function parseArtifacts(items = []) {
    const artifacts = [];
    for (const item of items) {
        if (!item?.reliquary || !item.flat?.reliquaryMainstat) continue;
        const { flat, reliquary } = item;
        const { mainPropId, statValue: mainStatValue } = flat.reliquaryMainstat;
        const rollIds = reliquary.appendPropIdList ?? [];
        const rolls = rollIds.map(getUpgradesValue).filter(Boolean);
        const typeLabel = getArtifactTypeLabel(flat.equipType);
        const set = getSetName(flat.setNameTextMapHash, flat);
        const names = catalog.generated.artifactPieceNames?.[getCurrentLanguage()];
        const name = names?.[flat.nameTextMapHash] ?? names?.[getArtifactIconName(flat.icon)]
            ?? getCurrentTextMap()[flat.nameTextMapHash] ?? `${typeLabel} · ${set}`;
        const subStats = (flat.reliquarySubstats ?? []).map(({ appendPropId, statValue }) => {
            const subStatName = getStatNameParced(appendPropId);
            const upgrades = rolls.filter(roll => roll.stat === subStatName).map(({ valor, RV }) => ({
                value: percentRolls.has(subStatName) ? Math.round((Math.round(valor * 10000) / 100) * 10) / 10 : Math.round(valor),
                rv: RV,
            }));
            return { propId: appendPropId, subStatName, totalValue: Number(statValue), value: statValue, upgrades };
        });
        artifacts.push({
            type: getArtifactTypeParced(flat.equipType), typeLabel, slot: flat.equipType,
            set, setId: String(flat.setId || getSetIdFromArtifactIcon(flat.icon) || flat.setNameTextMapHash || ''), name,
            addedAt: item.addedAt, equippedBy: item.equippedBy,
            image: getArtifactPieceImage(flat.icon), level: reliquary.level - 1, rarity: Number(flat.rankLevel),
            mainPropId, mainStat: getStatNameParced(mainPropId), mainStatValue, subStats,
            isElemental: elementalProps.has(mainPropId), totalRolls: rollIds.length,
        });
    }
    return artifacts;
}
