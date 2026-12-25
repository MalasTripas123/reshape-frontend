import { calculateArtifactRv, calculateCritValue } from './maximizer-calculator.js';

export function sortArtifacts(artifacts, order, language, selectedStats) {
    if (!order) return artifacts;
    const collator = new Intl.Collator(language);
    const key = {
        name: artifact => artifact.name,
        set: artifact => artifact.set,
        character: artifact => artifact.character?.name,
        addedAt: artifact => artifact.addedAt ? Date.parse(artifact.addedAt) : null,
        main: artifact => artifact.mainStat || artifact.mainPropId,
        sub: artifact => artifact.subStats.find(stat => stat.propId === order.prop)?.totalValue,
        cv: calculateCritValue,
        rv: artifact => calculateArtifactRv(artifact, selectedStats),
    }[order.key];
    const direction = order.direction === 'ascending' ? 1 : -1;
    const missing = value => value == null || Number.isNaN(value);
    return artifacts.map(artifact => ({ artifact, value: key(artifact) })).sort((a, b) => {
        if (missing(a.value) || missing(b.value)) return Number(missing(a.value)) - Number(missing(b.value));
        const comparison = typeof a.value === 'string' ? collator.compare(a.value, b.value) : a.value - b.value;
        return direction * comparison;
    }).map(({ artifact }) => artifact);
}
