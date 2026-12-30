const buildStatKeys = {
    HP: 'hp', 'HP%': 'hp', ATK: 'attack', 'ATK%': 'attack', DEF: 'defense', 'DEF%': 'defense',
    EM: 'elementalMastery', ER: 'energyRecharge', CR: 'critRate', CD: 'critDamage',
};

export function characterCardElement(element) {
    return element === 'Cryo-abyss' ? 'Cryo' : element;
}

export function characterCardStats(card, { buildStats, elementalCup, highlightBuild, damageMode, specificElements }) {
    const selected = new Set([...buildStats].map(stat => buildStatKeys[stat]));
    const visible = card.stats.filter(stat => {
        if (!stat.element) return stat.value !== 0 || selected.has(stat.key);
        if (damageMode === 'all') return true;
        if (damageMode === 'specific') return specificElements.has(stat.element);
        return stat.element === card.element;
    });
    const cupElement = visible.some(stat => stat.element && stat.element === card.cupElement)
        ? card.cupElement : card.element;
    return visible.map(stat => ({
        ...stat,
        highlighted: highlightBuild && (stat.element
            ? elementalCup && stat.element === cupElement
            : selected.has(stat.key)),
    }));
}
