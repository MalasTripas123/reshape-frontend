import { getApiBaseUrls } from './api-endpoints.js';

const STARTUP_TIMEOUT_MS = 90_000;
const HEALTH_TIMEOUT_MS = 65_000;
const LOCAL_HEALTH_TIMEOUT_MS = 3000;

async function checkHealth(baseUrl, signal, timeout) {
    const response = await fetch(`${baseUrl}/health`, {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        credentials: 'omit',
        signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
    });
    const health = response.ok && await response.json();
    if (health?.ok !== true || health.db?.ok !== true) throw new Error('backend-not-ready');
}

export async function waitForServer(restoreSession, {
    canUsePublicFallback = async () => false, signal: cancellation,
} = {}) {
    const timeout = AbortSignal.timeout(STARTUP_TIMEOUT_MS);
    const signal = cancellation ? AbortSignal.any([cancellation, timeout]) : timeout;
    const [primary, fallback] = getApiBaseUrls();
    let retryDelay = 1500;
    while (true) {
        signal.throwIfAborted();
        try {
            try {
                await checkHealth(primary, signal, fallback ? LOCAL_HEALTH_TIMEOUT_MS : HEALTH_TIMEOUT_MS);
            } catch (error) {
                if (signal.aborted || !fallback || !(await canUsePublicFallback())) throw error;
                await checkHealth(fallback, signal, HEALTH_TIMEOUT_MS);
            }
            await restoreSession(signal);
            return;
        } catch (error) {
            signal.throwIfAborted();
            if (globalThis.navigator?.onLine === false
                || (error.status >= 400 && error.status < 500 && ![408, 429].includes(error.status))) throw error;
            await waitToRetry(retryDelay, signal);
            retryDelay = Math.min(retryDelay * 2, 5000);
        }
    }
}

function waitToRetry(delay, signal) {
    return new Promise((resolve, reject) => {
        const abort = () => {
            clearTimeout(timer);
            reject(signal.reason);
        };
        const timer = setTimeout(() => {
            signal.removeEventListener('abort', abort);
            resolve();
        }, delay);
        signal.addEventListener('abort', abort, { once: true });
    });
}
