import { accountRequest } from '../api/account-client.js';
import { accountScope, activeAccount, accountData, onAccountEvent, setLinkedProfile, signedRequest } from '../domain/account-store.js';
import { characters, currentPlayerId, currentPlayer } from '../state.js';
import { accountErrorText, accountText } from './account-copy.js';
import { onLanguageChange } from './language.js';
import { setProfilePlans } from './plan-sharing.js';
import { closeBuildManager, initBuildManager, openBuildManager } from './build-manager.js';

const byId = id => document.getElementById(id);
let view;
let timer;

export function initProfileLink(onBuildChanged) {
    initBuildManager(onBuildChanged);
    const dialog = byId('profile-link-confirm');
    byId('profile-link-button').addEventListener('click', () => {
        if (!view || view.challenge || view.busy) return;
        if (view.profile) {
            openBuildManager(view.uid, currentPlayer.nickname, characters, view.context);
            return;
        }
        if (view.linked) return;
        if (!view.context) {
            byId('reshape-account-trigger').click();
            return;
        }
        byId('profile-link-player').textContent = `${currentPlayer.nickname} · UID ${view.uid}`;
        dialog.showModal();
    });
    byId('profile-link-start').addEventListener('click', () => {
        dialog.close();
        void requestLink(view, 'challenge');
    });
    byId('profile-link-copy').addEventListener('click', async () => {
        const target = view;
        if (!target?.challenge) return;
        try {
            await navigator.clipboard.writeText(target.challenge.code);
            target.message = '';
        } catch {
            target.message = accountText('copyManually');
        }
        if (target === view) render();
    });
    byId('profile-link-verify').addEventListener('click', () => void requestLink(view, 'verify'));
    onAccountEvent('scope', () => void loadProfileLink());
    onAccountEvent('links', ({ profile, remove }) => {
        if (profile.uid === currentPlayerId && remove) void loadProfileLink();
    });
    onLanguageChange(render);
}

export async function loadProfileLink({ refreshed = false } = {}) {
    const uid = currentPlayerId;
    const context = activeAccount();
    view?.controller.abort();
    byId('profile-link-confirm').close();
    closeBuildManager();
    view = undefined;
    render();
    setProfilePlans(uid);
    if (!uid || (accountScope() && !context?.ready)) return;
    const target = { uid, context, controller: new AbortController(), loading: true };
    view = target;
    try {
        const path = context ? `/account/profiles/${uid}` : `/public-plans/${uid}`;
        const data = await accountRequest(path, { user: context?.user, signal: target.controller.signal });
        if (view !== target) return;
        target.loading = false;
        target.linked = data.linked;
        target.profile = data.profile;
        target.challenge = data.challenge;
        if (context && Boolean(data.profile) !== accountData().profiles.some(item => item.uid === uid)) {
            setLinkedProfile(data.profile ?? { uid }, !data.profile, context);
        }
        setProfilePlans(uid, data.plans);
        render();
        if (refreshed && target.challenge) await requestLink(target, 'verify');
    } catch (error) {
        if (view !== target) return;
        target.message = accountErrorText(error);
        render();
    }
}

async function requestLink(target, action) {
    if (!target?.context || target !== view || target.busy || target.linked) return;
    target.busy = true;
    target.message = accountText('working');
    render();
    try {
        const result = await signedRequest(`/account/profiles/${target.uid}/${action}`, { method: 'POST' }, target.context);
        if (action === 'verify') {
            setLinkedProfile(result, false, target.context);
            target.profile = result;
            target.linked = true;
            target.challenge = undefined;
            target.message = accountText('linked');
        } else {
            target.challenge = result;
            target.message = '';
        }
    } catch (error) {
        if (view !== target) return;
        if (['linked-elsewhere', 'already-linked'].includes(error.message)) {
            await loadProfileLink();
            return;
        }
        if (error.message === 'challenge-expired') target.challenge = undefined;
        target.message = accountErrorText(error);
    } finally {
        target.busy = false;
        if (view === target) render();
    }
}

function tick() {
    const seconds = Math.ceil((Date.parse(view.challenge.expiresAt) - Date.now()) / 1000);
    if (!(seconds > 0)) {
        view.challenge = undefined;
        view.message = accountText('challenge-expired');
        render();
        return;
    }
    const hours = Math.floor(seconds / 3600);
    const minutes = String(Math.floor(seconds / 60) % 60).padStart(2, '0');
    byId('profile-link-time').textContent = `${hours}:${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

function render() {
    clearInterval(timer);
    const button = byId('profile-link-button');
    const challenge = view?.challenge;
    const manage = Boolean(view?.profile);
    button.hidden = !view || view.loading || Boolean(challenge) || (view.linked && !manage);
    button.disabled = Boolean(view?.busy);
    button.dataset.mode = manage ? 'manage' : 'link';
    button.setAttribute('aria-label', accountText(manage ? 'manage' : 'link'));
    button.querySelector('span').textContent = button.getAttribute('aria-label');
    byId('profile-link-banner').hidden = !challenge;
    byId('profile-link-code').textContent = challenge?.code ?? '';
    byId('profile-link-time').textContent = '';
    byId('profile-link-status').hidden = !view?.message;
    byId('profile-link-status').textContent = view?.message ?? '';
    if (!view) return;
    for (const label of document.querySelectorAll('[data-link-label]')) {
        label.textContent = accountText(label.dataset.linkLabel);
    }
    if (!challenge) return;
    byId('profile-link-copy').setAttribute('aria-label', accountText('copyCode'));
    byId('profile-link-copy').title = accountText('copyCode');
    byId('profile-link-verify').disabled = view.busy;
    timer = setInterval(tick, 1000);
    tick();
}
