import { accountRequest, getAccountConfiguration } from '../api/account-client.js';
import { accountData, activeAccount, flushAccountPlans, onAccountEvent, restoreAccountScope, setAccountUser, setLinkedProfile, signedRequest } from '../domain/account-store.js';
import { currentPlayerId } from '../state.js';
import { accountErrorText, accountText } from './account-copy.js';
import { clearGuestData, prepareImport, renderImport, runImport } from './account-import.js';
import { escapeHtml } from './html.js';
import { onLanguageChange } from './language.js';
import { reportPlanSaveError } from './plan-sharing.js';

const version = '13.4.0';
const tokenKey = 'reshape:auth:token';
const rememberedKey = 'reshape:auth:remembered';
const googleRedirectKey = 'reshape:auth:google-redirect';
const byId = id => document.getElementById(id);
const label = key => escapeHtml(accountText(key));
let firebase;
let configuration;
let configLoading = false;
let configError;
let googleLoading = false;
let googleError;
let googleNavigating = false;
let authUser;
let authRevision = 0;
let operation = 0;
let mode = 'signin';
let emailDraft = '';
let rememberDraft = false;
let importData;
let challenge;
let emailLink;
let busy = false;
let status;
let openProfile;

function readToken() {
    try {
        const temporary = sessionStorage.getItem(tokenKey);
        if (temporary) return temporary;
        const id = localStorage.getItem(rememberedKey);
        return id?.startsWith('rm_') ? id : null;
    } catch { return null; }
}

function clearToken(value) {
    try {
        const remembered = value.startsWith('rm_');
        const storage = remembered ? localStorage : sessionStorage;
        const key = remembered ? rememberedKey : tokenKey;
        if (storage.getItem(key) === value) storage.removeItem(key);
    } catch { /* Storage may be blocked. */ }
}

function saveToken(value) {
    try {
        if (value.startsWith('rm_')) {
            sessionStorage.removeItem(tokenKey);
            localStorage.setItem(rememberedKey, value);
        } else {
            sessionStorage.setItem(tokenKey, value);
            localStorage.removeItem(rememberedKey);
        }
    } catch {
        if (value.startsWith('rm_')) status = accountText('auth-remember-unavailable');
    }
}

function takeGoogleRedirect() {
    try {
        const pending = sessionStorage.getItem(googleRedirectKey);
        if (!pending) return null;
        sessionStorage.removeItem(googleRedirectKey);
        const { owner } = JSON.parse(pending);
        return owner === null || (typeof owner === 'string' && owner) ? { owner } : null;
    } catch { return null; }
}

export function initAccountEvents(selectProfile) {
    openProfile = selectProfile;
    const dialog = byId('reshape-account');
    byId('reshape-account-trigger').addEventListener('click', () => {
        byId('settings-panel').hidePopover();
        render();
        dialog.showModal();
        if (!configError) void prepareConfiguration();
    });
    dialog.addEventListener('click', event => {
        const button = event.target.closest('[data-account-action]');
        if (button) void clickAction(button);
    });
    dialog.addEventListener('submit', event => {
        event.preventDefault();
        void submitForm(event.target);
    });
    dialog.addEventListener('input', event => {
        if (event.target.matches('#account-auth-form input[name="email"]')) emailDraft = event.target.value;
        if (event.target.name === 'rememberMe') rememberDraft = event.target.checked;
        if (event.target.form?.id === 'account-confirm-form' && byId('password-mismatch').textContent) {
            checkPasswords(event.target.form);
        }
    });
    dialog.addEventListener('close', () => {
        importData = undefined;
        rememberDraft = false;
        if (!authUser) mode = 'signin';
    });
    onAccountEvent('scope', render);
    onAccountEvent('error', error => {
        reportPlanSaveError(error);
        const notice = byId('reshape-account-notice');
        notice.textContent = accountErrorText(error);
        notice.hidden = false;
    });
    onLanguageChange(() => {
        if (!busy) render();
    });
    render();
    const existingToken = readToken();
    const googleRedirect = takeGoogleRedirect();
    window.addEventListener('storage', event => {
        if (event.key !== rememberedKey && event.key !== null) return;
        const token = authUser?.token ?? existingToken;
        if (token?.startsWith('rm_') && readToken() !== token) void updateSession(null);
    });
    let restoration;
    if (existingToken) {
        restoreAccountScope();
        restoration = restoreSession(existingToken);
    }
    window.addEventListener('pageshow', event => {
        if (event.persisted && googleNavigating) location.reload();
    });
    if (googleRedirect) {
        dialog.showModal();
        void resumeGoogleRedirect(googleRedirect.owner, restoration);
    }
    function openEmailAction() {
        const link = readEmailLink();
        if (!link) return;
        emailLink = link;
        status = undefined;
        render();
        if (!dialog.open) dialog.showModal();
        void prepareConfiguration();
    }
    window.addEventListener('hashchange', openEmailAction);
    openEmailAction();
}

function readEmailLink() {
    const url = new URL(location.href);
    const params = new URLSearchParams(url.hash.slice(1));
    const purpose = params.get('reshapeAuth');
    const code = params.get('code');
    if (!['register', 'reset', 'add'].includes(purpose) || !/^[A-Za-z0-9_-]{43}$/.test(code ?? '')) return null;
    url.hash = '';
    history.replaceState(history.state, '', url);
    return { purpose, code };
}

async function prepareConfiguration() {
    if (configuration || configLoading) return;
    configLoading = true;
    configError = undefined;
    render();
    try {
        configuration = await getAccountConfiguration();
    } catch (error) {
        configError = error;
    } finally {
        configLoading = false;
        render();
    }
    if (configuration?.firebase) await prepareGoogle();
}

async function prepareGoogle() {
    if (firebase || googleLoading || !configuration?.firebase) return;
    googleLoading = true;
    googleError = undefined;
    syncGoogleControls();
    try {
        const { firebase: config, emulator } = configuration;
        const base = `https://www.gstatic.com/firebasejs/${version}`;
        const [app, sdk] = await Promise.all([import(`${base}/firebase-app.js`), import(`${base}/firebase-auth.js`)]);
        const auth = sdk.initializeAuth(app.getApps().length ? app.getApp() : app.initializeApp(config), {
            persistence: sdk.inMemoryPersistence,
            popupRedirectResolver: sdk.browserPopupRedirectResolver,
        });
        // The API supplies this only to loopback development clients.
        if (emulator && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
            sdk.connectAuthEmulator(auth, `http://${emulator}`);
        }
        await auth.authStateReady();
        firebase = { sdk, auth };
    } catch (error) {
        googleError = error.code ? error : new Error('auth-google-sdk-unavailable');
    } finally {
        googleLoading = false;
        syncGoogleControls();
    }
}

async function restoreSession(existingToken) {
    const revision = authRevision;
    try {
        const { user } = await accountRequest('/account/auth/session', { user: { token: existingToken }, signal: AbortSignal.timeout(12_000) });
        if (revision === authRevision) await updateSession({ ...user, token: existingToken }, false);
    } catch (error) {
        if (revision !== authRevision) return;
        await setAccountUser(null);
        if (error.status === 401) clearToken(existingToken);
    }
}

async function updateSession(user, persist = true) {
    const revision = ++authRevision;
    if (authUser?.uid !== user?.uid) {
        importData = undefined;
        challenge = undefined;
        status = undefined;
        mode = 'signin';
        emailDraft = '';
        rememberDraft = false;
    }
    if (!user && authUser) clearToken(authUser.token);
    authUser = user;
    if (user && persist) saveToken(user.token);
    const notice = byId('reshape-account-notice');
    notice.textContent = '';
    notice.hidden = true;
    try {
        await setAccountUser(user);
    } catch (error) {
        if (revision === authRevision) status = accountErrorText(error);
    }
    if (revision === authRevision) render();
}

function action(name, text, options = '') {
    return `<button type="button" class="view-toggle-btn" data-account-action="${name}" ${options}>${label(text)}</button>`;
}

function googleControls(linked = false) {
    return `<div class="account-google">
        <button type="button" class="account-google-btn" data-account-action="${linked ? 'link-google' : 'google'}"
            data-google-auth aria-describedby="account-google-message">
            <img src="./assets/google-g.png" width="18" height="18" alt="">
            ${label(linked ? 'linkGoogle' : 'google')}
        </button>
        <small id="account-google-message" data-google-message role="status"></small>
        ${action('retry-google', 'retryGoogle', 'data-google-retry hidden')}
    </div>`;
}

function syncGoogleControls() {
    const button = byId('reshape-account-content').querySelector('[data-google-auth]');
    if (!button) return;
    button.disabled = busy || !firebase;
    const message = byId('reshape-account-content').querySelector('[data-google-message]');
    const retry = byId('reshape-account-content').querySelector('[data-google-retry]');
    message.textContent = googleError ? accountErrorText(googleError) : googleLoading ? accountText('googleLoading')
        : configuration?.firebase ? '' : accountText('auth-google-not-configured');
    retry.hidden = !googleError;
    retry.disabled = busy || googleLoading;
}

function renderAuth() {
    if (!configuration) return configError ? action('retry-config', 'retry') : '';
    if (!configuration.password) return action('retry-config', 'retry');
    const signingIn = mode === 'signin';
    const password = signingIn ? `${passwordField('current-password')}
        <label class="account-remember">
            <input type="checkbox" name="rememberMe" autocomplete="off" ${rememberDraft ? 'checked' : ''}>
            ${label('rememberMe')}
        </label>` : '';
    return `${signingIn ? `${googleControls()}
        <div class="account-auth-divider">${label('orEmail')}</div>` : ''}
    <form id="account-auth-form" class="account-form">
        <label>${label('email')}<input name="email" type="email" autocomplete="email" maxlength="254" value="${escapeHtml(emailDraft)}" required></label>
        ${password}<button class="view-toggle-btn account-primary">${label(signingIn ? 'signIn' : 'sendLink')}</button>
    </form><div class="account-auth-actions">
        ${signingIn
            ? `<div>${action('register', 'register', 'data-needs-mail')}${action('reset', 'reset', 'data-needs-mail')}</div>`
            : action('signin', 'signIn')}
        ${signingIn && !configuration.mail ? `<small>${label('account-mail-unavailable')}</small>` : ''}
    </div>`;
}

function passwordField(autocomplete, name = 'password') {
    const id = `account-${name}`;
    const confirmation = name === 'confirmation';
    const title = confirmation ? 'repeatPassword' : 'password';
    const show = confirmation ? 'showConfirmation' : 'showPassword';
    const hide = confirmation ? 'hideConfirmation' : 'hidePassword';
    return `<div class="account-password-field">
        <label for="${id}">${label(title)}</label>
        <div class="account-password-control">
            <input id="${id}" name="${name}" type="password" autocomplete="${autocomplete}"
                ${autocomplete === 'new-password' ? 'minlength="12"' : ''} maxlength="256" required
                ${confirmation ? 'aria-describedby="password-mismatch"' : ''}>
            <button type="button" class="account-password-toggle" data-account-action="toggle-password"
                aria-controls="${id}" aria-label="${label(show)}" data-show="${label(show)}" data-hide="${label(hide)}">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M2 12Q5.5 5 12 5T22 12Q18.5 19 12 19T2 12Z"/>
                    <circle cx="12" cy="12" r="3"/>
                    <path class="account-eye-slash" d="M3 3L21 21"/>
                </svg>
            </button>
        </div>
    </div>`;
}

function checkPasswords(form) {
    const { password, confirmation } = form.elements;
    const matches = password.value === confirmation.value;
    confirmation.setAttribute('aria-invalid', String(!matches));
    byId('password-mismatch').textContent = matches ? '' : accountText('passwordMismatch');
    return matches;
}

function renderEmailLink() {
    if (!configuration?.password) {
        return `<div class="account-actions">${configError || configuration ? action('retry-config', 'retry') : ''}${action('close-link', 'cancelLink')}</div>`;
    }
    return `<form id="account-confirm-form" class="account-form">
        <p>${label('passwordLength')}</p>
        ${passwordField('new-password')}
        ${passwordField('new-password', 'confirmation')}
        <small id="password-mismatch" role="alert"></small>
        <button class="view-toggle-btn account-primary">${label('savePassword')}</button>
    </form><div class="account-actions">${action('close-link', 'cancelLink')}</div>`;
}

function renderSignedIn() {
    const user = authUser;
    const context = activeAccount();
    if (!context?.ready) {
        return `<div class="account-actions">${status ? action('retry-session', 'retry') : label('working')}${action('signout', 'signOut')}</div>`;
    }
    const providers = new Set(user.providers);
    const profiles = accountData().profiles;
    return `<section class="account-section" aria-labelledby="account-profiles-title">
        <h3 id="account-profiles-title">${label('profiles')}</h3>
        ${profiles.length ? `<ul class="account-profiles">${profiles.map(item => `<li><div><strong>${escapeHtml(item.name || item.uid)}</strong><small>UID ${escapeHtml(item.uid)}</small></div>
            <div class="account-actions">${action('open-profile', 'viewProfile', `data-uid="${escapeHtml(item.uid)}"`)}${action('unlink', 'unlink', `data-uid="${escapeHtml(item.uid)}"`)}</div></li>`).join('')}</ul>` : `<p>${label('emptyProfiles')}</p>`}
        <form id="account-link-form" class="account-form">
            <label>${label('uid')}<input name="uid" inputmode="numeric" pattern="[1-9][0-9]{8,14}" value="${escapeHtml(challenge?.uid ?? currentPlayerId ?? '')}" required></label>
            <button class="view-toggle-btn">${label('link')}</button>
        </form>
        ${challenge ? `<div class="account-challenge"><p>${label('signature')}</p><code>${escapeHtml(challenge.code)}</code>
            <p>${escapeHtml(accountText('challengeExpiry', { time: new Date(challenge.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }))}</p>
            <div class="account-actions">${action('copy', 'copyCode')}${action('verify', 'verifyUid')}</div></div>` : ''}
    </section><section class="account-section"><h3>${label('importTitle')}</h3>
        ${importData ? renderImport(importData) : action('import', 'loadGuest')}
    </section><section class="account-section"><h3>${label('providers')}</h3>
        <div class="account-actions">${providers.has('google.com') ? 'Google' : googleControls(true)}
        ${providers.has('password') ? label('password') : action('add-password', 'linkPassword', 'data-needs-mail')}</div>
    </section><div class="account-actions">${action('signout', 'signOut')}</div>`;
}

function render() {
    byId('reshape-account').classList.toggle('account-dialog--auth', !authUser || Boolean(emailLink));
    byId('reshape-account-trigger').textContent = accountText(authUser ? 'account' : 'signIn');
    const title = emailLink ? 'newPassword' : authUser ? 'account' : mode === 'register' ? 'register' : mode === 'reset' ? 'reset' : 'signIn';
    byId('reshape-account-title').textContent = accountText(title);
    byId('reshape-account-close').setAttribute('aria-label', accountText('close'));
    byId('reshape-account-email').textContent = authUser?.email ?? '';
    byId('reshape-account-email').hidden = !authUser?.email;
    const opening = configError ? accountErrorText(configError) : configLoading ? accountText('authLoading')
        : configuration && !configuration.password ? accountText('account-storage-unavailable') : '';
    byId('reshape-account-status').textContent = status ?? (busy ? accountText('working') : opening);
    const content = byId('reshape-account-content');
    content.innerHTML = `${emailLink ? renderEmailLink() : authUser ? renderSignedIn() : renderAuth()}
        <div class="account-guest-actions">${action('clear', 'clearGuest')}</div>`;
    content.querySelectorAll('button, input').forEach(control => {
        control.disabled = busy || (control.hasAttribute('data-needs-mail') && !configuration?.mail);
    });
    syncGoogleControls();
}

async function run(task, { preserveForm = false } = {}) {
    if (busy) return;
    const revision = ++operation;
    const user = authUser;
    busy = true;
    status = undefined;
    if (preserveForm) {
        byId('reshape-account-status').textContent = accountText('working');
        byId('reshape-account-content').querySelectorAll('button, input').forEach(control => { control.disabled = true; });
    } else render();
    try {
        await task();
    } catch (error) {
        if (operation === revision && user?.uid === authUser?.uid) status = accountErrorText(error);
    } finally {
        if (operation === revision) {
            busy = false;
            render();
        }
    }
}

async function submitForm(form) {
    const data = new FormData(form);
    if (form.id === 'account-auth-form') {
        if (!configuration?.password) return;
        const email = String(data.get('email')).trim();
        const authMode = mode;
        return run(async () => {
            if (authMode === 'signin') {
                const rememberMe = data.has('rememberMe');
                const result = await accountRequest('/account/auth/login', {
                    method: 'POST', body: { email, password: data.get('password'), rememberMe },
                });
                if (rememberMe) {
                    if (!result.token.startsWith('rm_')) throw new Error('auth-remember-unavailable');
                    // A browser may have refused the cookie even when login succeeded.
                    try {
                        await accountRequest('/account/auth/session', { user: result, signal: AbortSignal.timeout(12_000) });
                    } catch (error) {
                        if (error.status === 401) throw new Error('auth-remember-unavailable');
                        throw error;
                    }
                }
                await updateSession({ ...result.user, token: result.token });
            } else {
                await accountRequest(`/account/auth/${authMode}`, { method: 'POST', body: { email, language: document.documentElement.lang } });
                status = accountText(authMode === 'register' ? 'registrationSent' : 'resetSent');
            }
        }, { preserveForm: true });
    }
    if (form.id === 'account-confirm-form' && emailLink) {
        if (!checkPasswords(form)) {
            form.elements.confirmation.focus();
            return;
        }
        return run(async () => {
            if (authUser) await flushAccountPlans();
            const result = await accountRequest('/account/auth/confirm', { method: 'POST', body: { ...emailLink, password: data.get('password') } });
            emailLink = undefined;
            await updateSession({ ...result.user, token: result.token });
        }, { preserveForm: true });
    }
    if (form.id === 'account-link-form') {
        const uid = String(data.get('uid')).trim();
        return run(async () => {
            const context = activeAccount();
            const issued = await signedRequest(`/account/profiles/${encodeURIComponent(uid)}/challenge`, { method: 'POST' }, context);
            if (activeAccount() === context) challenge = { ...issued, uid };
        }, { preserveForm: true });
    }
    if (form.id === 'account-import-form' && importData) {
        return run(async () => {
            const currentImport = importData;
            try {
                await flushAccountPlans();
                await runImport(currentImport, data);
                if (activeAccount() === currentImport.context) {
                    status = accountText('importDone');
                    importData = undefined;
                }
            } catch (error) {
                if (activeAccount() === currentImport.context) importData = prepareImport();
                throw error;
            }
        });
    }
}

async function continueWithGoogle(link) {
    if (!firebase) return;
    const { auth, sdk } = firebase;
    const owner = link ? authUser.uid : null;
    const provider = new sdk.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    let result;
    try {
        result = await sdk.signInWithPopup(auth, provider);
    } catch (error) {
        if (error.code !== 'auth/popup-blocked') throw error;
        if ((authUser?.uid ?? null) !== owner) throw new Error('sign-in-required');
        // Redirecting reloads the app. Keep track of the Reshape account being linked.
        try {
            sessionStorage.setItem(googleRedirectKey, JSON.stringify({ owner }));
        } catch {
            throw new Error('auth-google-redirect-unavailable');
        }
        googleNavigating = true;
        status = accountText('googleRedirecting');
        render();
        try {
            return await sdk.signInWithRedirect(auth, provider);
        } catch (redirectError) {
            googleNavigating = false;
            takeGoogleRedirect();
            throw redirectError;
        }
    }
    await completeGoogleSignIn(result.user, owner);
}

async function resumeGoogleRedirect(owner, restoration) {
    return run(async () => {
        try {
            await Promise.all([prepareConfiguration(), restoration]);
            if (!firebase) throw googleError ?? configError ?? new Error('auth-google-not-configured');
            const result = await firebase.sdk.getRedirectResult(firebase.auth);
            if (!result) throw new Error('auth-google-redirect-cancelled');
            await completeGoogleSignIn(result.user, owner);
        } catch (error) {
            status = accountErrorText(error);
        }
    });
}

async function completeGoogleSignIn(user, owner) {
    const { auth, sdk } = firebase;
    const previousUser = authUser;
    try {
        const token = await user.getIdToken();
        if (authUser !== previousUser || (previousUser?.uid ?? null) !== owner) throw new Error('sign-in-required');
        if (owner) {
            const { user: account } = await signedRequest('/account/auth/google', { method: 'PUT', body: { token } });
            if (authUser === previousUser) {
                authUser = { ...account, token: previousUser.token };
                status = accountText('linkedProvider');
            }
        } else {
            const session = await accountRequest('/account/auth/google', { method: 'POST', body: { token } });
            if (authUser === previousUser) await updateSession({ ...session.user, token: session.token });
        }
    } finally {
        await sdk.signOut(auth).catch(() => {});
    }
}

async function clickAction(button) {
    const { accountAction, uid } = button.dataset;
    const dialog = byId('reshape-account');
    if (accountAction === 'close') return dialog.close();
    if (busy) return;
    if (accountAction === 'toggle-password') {
        const input = byId(button.getAttribute('aria-controls'));
        const reveal = input.type === 'password';
        input.type = reveal ? 'text' : 'password';
        button.setAttribute('aria-label', reveal ? button.dataset.hide : button.dataset.show);
        return;
    }
    if (['signin', 'register', 'reset'].includes(accountAction)) {
        mode = accountAction;
        status = undefined;
        render();
        byId('reshape-account-content').querySelector('input')?.focus();
        return;
    }
    if (accountAction === 'close-link') {
        emailLink = undefined;
        status = undefined;
        render();
        return;
    }
    if (accountAction === 'retry-config') {
        configuration = undefined;
        return prepareConfiguration();
    }
    if (accountAction === 'retry-google') return prepareGoogle();
    if (accountAction === 'open-profile') {
        dialog.close();
        openProfile(uid);
        return;
    }
    if (accountAction === 'clear') {
        if (window.confirm(accountText('confirmClearGuest'))) {
            importData = undefined;
            clearGuestData();
            status = accountText('guestCleared');
            render();
        }
        return;
    }
    if (accountAction === 'import') {
        importData = prepareImport();
        render();
        return;
    }
    if (accountAction === 'unlink' && !window.confirm(accountText('confirmUnlink'))) return;
    return run(async () => {
        if (accountAction === 'google' || accountAction === 'link-google') await continueWithGoogle(accountAction === 'link-google');
        if (accountAction === 'signout') {
            try { await flushAccountPlans(); } catch { if (!window.confirm(accountText('unsavedExit'))) return; }
            await accountRequest('/account/auth/session', { method: 'DELETE', user: authUser, signal: AbortSignal.timeout(5_000) }).catch(() => {});
            await updateSession(null);
        }
        if (accountAction === 'retry-session') await updateSession(authUser, false);
        if (accountAction === 'add-password') {
            await signedRequest('/account/auth/add-password', { method: 'POST', body: { language: document.documentElement.lang } });
            status = accountText('passwordLinkSent');
        }
        if (accountAction === 'copy' && challenge) {
            await navigator.clipboard.writeText(challenge.code);
            status = accountText('copied');
        }
        if (accountAction === 'verify' && challenge) {
            const context = activeAccount();
            const profile = await signedRequest(`/account/profiles/${challenge.uid}/verify`, { method: 'POST' }, context);
            if (activeAccount() === context) {
                setLinkedProfile(profile, false, context);
                challenge = undefined;
                status = accountText('linked');
            }
        }
        if (accountAction === 'unlink') {
            const context = activeAccount();
            await signedRequest(`/account/profiles/${uid}`, { method: 'DELETE' }, context);
            if (activeAccount() === context) {
                setLinkedProfile({ uid }, true, context);
                status = accountText('unlinked');
            }
        }
    });
}
