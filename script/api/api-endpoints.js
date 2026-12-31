const REMOTE_API_BASE_URL = 'https://reshape-backend-api.onrender.com';
export const LOCAL_API_BASE_URL = 'http://127.0.0.1:3000';

export function getApiBaseUrls() {
    const configured = globalThis.APP_CONFIG?.apiBaseUrl;
    const baseUrl = typeof configured === 'string' && configured.trim().replace(/\/+$/, '');
    if (baseUrl) return [baseUrl];

    const hostname = globalThis.location?.hostname;
    if (['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {
        return [LOCAL_API_BASE_URL, REMOTE_API_BASE_URL];
    }
    return [REMOTE_API_BASE_URL];
}
