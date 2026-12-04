import { playerServer } from './player-profile.js';

export const PLAYER_REGIONS = ['CN', 'NA', 'EU', 'ASIA', 'TW/HK/MO'];
export const isPlayerUid = uid => /^[1-9]\d{8,}$/.test(uid);

export function playerLookupQuery(input) {
    const value = input.trim();
    if (/^\d+$/.test(value)) return isPlayerUid(value) ? { type: 'uid', value } : null;
    if (value && Array.from(value).length <= 14) return { type: 'name', value };
    return null;
}

export function playerSummary(id, player) {
    const level = Number(player?.level);
    return {
        id,
        name: player?.nickname || id,
        level: Number.isInteger(level) && level > 0 ? level : null,
        profilePicture: player?.profilePicture ?? {},
    };
}

export function filterPlayers(players, { region, operator, rank }) {
    return players.filter(player => {
        if (region && playerServer(player.id) !== region) return false;
        if (rank === '') return true;
        if (player.level == null) return false;
        if (operator === '>') return player.level > Number(rank);
        if (operator === '<') return player.level < Number(rank);
        return player.level === Number(rank);
    });
}

export function latestPlayerVisit(visits, player, visitedAt = Date.now()) {
    return [{ ...player, visitedAt }, ...visits.filter(visit => visit.id !== player.id)];
}
