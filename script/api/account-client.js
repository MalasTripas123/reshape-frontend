import { getApiBaseUrls } from './api-endpoints.js';

export async function accountRequest(path, { user, signal, method = 'GET', body } = {}) {
    const headers = { Accept: 'application/json' };
    if (user) headers.Authorization = `Bearer ${user.token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    signal?.throwIfAborted();
    const [baseUrl] = getApiBaseUrls();
    const remembered = user?.token?.startsWith('rm_') || (path === '/account/auth/login' && body?.rememberMe === true);
    const response = await fetch(`${baseUrl}${path}`, {
        headers, method, signal, cache: 'no-store', credentials: remembered ? 'include' : 'omit',
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(data.error ?? 'accounts-unavailable'), { status: response.status, data });
    return data;
}

export async function getAccountConfiguration() {
    try {
        const data = await accountRequest('/account/config', { signal: AbortSignal.timeout(12_000) });
        if (typeof data.password !== 'boolean') throw Object.assign(new Error(), { status: 404 });
        return data;
    } catch (error) {
        throw new Error(error.status === 404 ? 'auth-api-missing' : 'auth-api-unreachable', { cause: error });
    }
}
