import { waitForServer } from './api/server-readiness.js';
import { t } from './ui/language.js';
import { hideLoading, showLoading } from './ui/loading.js';

let mustReload = false;
const appReady = import('./main.js?v=server-startup').then(({ prepareApp }) => prepareApp()).catch(error => {
    mustReload = true;
    throw error;
});
const retryButton = document.getElementById('loading-retry');

async function start() {
    const controller = new AbortController();
    const showWait = () => showLoading({ title: t('loading.starting'), waitingKey: 'loading.startupWaiting' });
    const retrying = document.getElementById('loading-overlay').classList.contains('show');
    const spinnerTimer = retrying ? undefined : setTimeout(showWait, 300);
    retryButton.hidden = true;
    if (retrying) showWait();

    try {
        const server = waitForServer(async signal => (await appReady).account.restore(signal), {
            signal: controller.signal,
            canUsePublicFallback: async () => !(await appReady).account.needsAccountBackend(),
        });
        const [app] = await Promise.all([appReady, server]);
        clearTimeout(spinnerTimer);
        hideLoading();
        document.body.classList.remove('is-starting');
        mustReload = true;
        app.start();
    } catch (error) {
        document.body.classList.add('is-starting');
        console.warn('Reshape could not start:', error);
        showLoading({
            title: t('loading.startupErrorTitle'),
            message: t(mustReload ? 'loading.applicationError' : 'loading.startupError'),
            retry: true,
        });
        retryButton.focus();
    } finally {
        clearTimeout(spinnerTimer);
        controller.abort();
    }
}

retryButton.addEventListener('click', () => {
    if (mustReload) location.reload();
    else void start();
});
void start();
