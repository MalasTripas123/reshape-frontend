import test from 'node:test';
import assert from 'node:assert/strict';
import { filterPlayers, latestPlayerVisit, playerLookupQuery, playerSummary } from './player-directory.js';
import { fetchPlayerSummary, findPlayersByName } from '../api/enka-client.js';

test('player lookup accepts complete UIDs and names starting at one character', () => {
    assert.deepEqual(playerLookupQuery(' 613448890 '), { type: 'uid', value: '613448890' });
    assert.deepEqual(playerLookupQuery('1800000000'), { type: 'uid', value: '1800000000' });
    for (const input of ['000000001', '61344889', ' ', 'a'.repeat(15)]) assert.equal(playerLookupQuery(input), null);
    assert.deepEqual(playerLookupQuery('m'), { type: 'name', value: 'm' });
    assert.deepEqual(playerLookupQuery('旅行者'), { type: 'name', value: '旅行者' });
});

test('region and AR filters combine and compare ranks numerically', () => {
    const players = [
        playerSummary('613448890', { nickname: 'm', level: '9' }),
        playerSummary('613448891', { nickname: 'M', level: 60 }),
        playerSummary('713448890', { nickname: 'm', level: 60 }),
        playerSummary('613448892', { nickname: 'm' }),
    ];
    assert.deepEqual(filterPlayers(players, { region: 'NA', operator: '=', rank: '60' }), [players[1]]);
    assert.deepEqual(filterPlayers(players, { region: '', operator: '>', rank: '9' }), players.slice(1, 3));
    assert.deepEqual(filterPlayers(players, { region: 'NA', operator: '<', rank: '60' }), [players[0]]);
    assert.deepEqual(filterPlayers(players, { region: '', operator: '=', rank: '' }), players);
});

test('history keeps a single entry per UID at the latest visit with current metadata', () => {
    const first = playerSummary('613448890', { nickname: 'm', level: 59 });
    const second = playerSummary('713448890', { nickname: 'm', level: 60 });
    const visits = latestPlayerVisit(latestPlayerVisit([], first, 1), second, 2);
    const current = { ...first, name: 'M', level: 60 };
    assert.deepEqual(latestPlayerVisit(visits, current, 3), [
        { ...current, visitedAt: 3 },
        { ...second, visitedAt: 2 },
    ]);
});

test('UID previews use the legacy profile route when the summary route is missing', async ({ mock }) => {
    const fetch = mock.method(globalThis, 'fetch', async url => {
        if (url.endsWith('/summary')) return new Response('<html>Cannot GET</html>', { status: 404 });
        return Response.json({ player: { nickname: 'Traveler', level: 60 }, characters: [] });
    });

    const player = await fetchPlayerSummary('613448890');
    assert.equal(player.name, 'Traveler');
    assert.equal(fetch.mock.callCount(), 2);
    assert.match(fetch.mock.calls[1].arguments[0], /\/user\/613448890$/);
});

test('real profile 404s do not trigger a second UID request', async ({ mock }) => {
    const fetch = mock.method(globalThis, 'fetch', async () => Response.json({ error: 'Jugador no encontrado' }, { status: 404 }));

    await assert.rejects(fetchPlayerSummary('613448890'), { status: 404 });
    assert.equal(fetch.mock.callCount(), 1);
});

test('missing name route is distinct from a name search with no matches', async ({ mock }) => {
    const fetch = mock.method(globalThis, 'fetch', async () => new Response('<html>Cannot GET</html>', { status: 404 }));
    await assert.rejects(findPlayersByName('m'), { status: 503 });
    fetch.mock.mockImplementation(async () => Response.json({ players: [] }));
    assert.deepEqual(await findPlayersByName('m'), { players: [], hasMore: false });
});

test('name lookups send filters and report when the server limits the result set', async ({ mock }) => {
    const fetch = mock.method(globalThis, 'fetch', async () => Response.json({
        players: [{ uid: '613448890', player: { nickname: 'Silver', level: 60 } }],
        hasMore: true,
    }));
    const result = await findPlayersByName('sil', undefined, { region: 'NA', operator: '>', rank: '50' });
    assert.deepEqual(Object.fromEntries(new URL(fetch.mock.calls[0].arguments[0]).searchParams), {
        name: 'sil', region: 'NA', operator: '>', rank: '50',
    });
    assert.equal(result.players[0].name, 'Silver');
    assert.equal(result.hasMore, true);
});

function useLocalFrontend(t) {
    const previous = globalThis.location;
    globalThis.location = new URL('http://127.0.0.1:5500/');
    t.after(() => {
        if (previous === undefined) delete globalThis.location;
        else globalThis.location = previous;
    });
    t.mock.method(console, 'warn', () => {});
}

test('a local gateway error sends lookups and profile reads to Render temporarily', async t => {
    useLocalFrontend(t);
    const api = await import('../api/enka-client.js?gateway');
    let now = Date.now();
    t.mock.method(Date, 'now', () => now);
    const profile = { uid: '613448890', player: { nickname: 'Traveler' } };
    const origins = [];
    t.mock.method(globalThis, 'fetch', async url => {
        const { origin, pathname } = new URL(url);
        origins.push(origin);
        if (origins.length === 1) return Response.json({ error: 'Unavailable' }, { status: 502 });
        return Response.json(pathname === '/players/search' ? { players: [profile] } : profile);
    });
    assert.equal((await api.findPlayersByName('Tra')).players[0].name, 'Traveler');
    assert.equal((await api.fetchPlayerProfile(profile.uid)).player.nickname, 'Traveler');
    now += 31000;
    assert.equal((await api.fetchPlayerSummary(profile.uid)).name, 'Traveler');
    const [local, remote] = api.getApiBaseUrls();
    assert.deepEqual(origins, [local, remote, remote, local]);
});

test('local timeout retries a UID on Render but cancelling a search does not', async t => {
    useLocalFrontend(t);
    const api = await import('../api/enka-client.js?timeout');
    const controller = new AbortController();
    const timeout = new AbortController();
    t.mock.method(AbortSignal, 'timeout', () => timeout.signal);
    const fetch = t.mock.method(globalThis, 'fetch', async (url, { signal }) => {
        if (url.startsWith('http://127.0.0.1:3000/')) {
            if (!controller.signal.aborted) controller.abort();
            else timeout.abort(new DOMException('Timeout', 'TimeoutError'));
            signal.throwIfAborted();
        }
        return Response.json({ player: { nickname: 'Traveler' } });
    });
    await assert.rejects(api.fetchPlayerSummary('613448890', controller.signal), { name: 'AbortError' });
    assert.equal(fetch.mock.callCount(), 1);
    assert.equal((await api.fetchPlayerSummary('613448890')).name, 'Traveler');
    assert.equal(fetch.mock.callCount(), 3);
});

test('local 404s, rate limits and failed refresh responses never trigger a remote retry', async t => {
    useLocalFrontend(t);
    const api = await import('../api/enka-client.js?nonretry');
    const errors = [404, 429, 502];
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ error: 'Failed' }, { status: errors.shift() }));
    await assert.rejects(api.fetchPlayerSummary('613448890'), { status: 404 });
    await assert.rejects(api.findPlayersByName('Tra'), { status: 429 });
    await assert.rejects(api.refreshPlayerProfile('613448890'), { status: 502 });
    assert.equal(fetch.mock.callCount(), 3);
});
