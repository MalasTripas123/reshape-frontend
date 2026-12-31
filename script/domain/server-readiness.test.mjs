import assert from 'node:assert/strict';
import test from 'node:test';
import { waitForServer } from '../api/server-readiness.js';

const ready = () => Response.json({ ok: true, db: { ok: true } });

test('startup waits for MongoDB, then retries a temporary session restoration failure', async ({ mock }) => {
    let healthChecks = 0;
    let restorationAttempts = 0;
    mock.method(globalThis, 'fetch', async (url, options) => {
        assert.match(url, /\/health$/);
        assert.equal(options.cache, 'no-store');
        assert.equal(options.credentials, 'omit');
        return ++healthChecks === 1 ? Response.json({ ok: true, db: { ok: false } }) : ready();
    });
    await waitForServer(async signal => {
        signal.throwIfAborted();
        if (++restorationAttempts === 1) {
            assert.equal(healthChecks, 2);
            throw Object.assign(new Error('Service unavailable'), { status: 503 });
        }
    });
    assert.equal(healthChecks, 3);
    assert.equal(restorationAttempts, 2);
});

test('a cold-start HTML response never completes startup, and cancellation stops the retry', async ({ mock }) => {
    const controller = new AbortController();
    mock.method(globalThis, 'fetch', async () => new Response('<html>Starting</html>', { status: 502 }));
    const pending = waitForServer(() => assert.fail('server has not started'), { signal: controller.signal });
    controller.abort();
    await assert.rejects(pending, { name: 'AbortError' });
});
