import { accountRequest } from '../api/account-client.js';

const emptyData = () => ({ favorites: [], history: [], preferences: {}, plans: [], profiles: [] });
let account = null;
let restoring = false;

function notify(name, detail) {
    document.dispatchEvent(new CustomEvent(`reshape-account-${name}`, { detail }));
}

export function onAccountEvent(name, listener) {
    document.addEventListener(`reshape-account-${name}`, event => listener(event.detail));
}

export const accountScope = () => Boolean(restoring || account);
export const activeAccount = () => account;
export const accountData = () => account?.data ?? emptyData();

function createAccount(user) {
    const controller = new AbortController();
    return {
        user, controller, data: emptyData(), ready: false, queue: Promise.resolve(),
        pendingPlans: new Map(), conflicts: new Map(),
    };
}

export function restoreAccountScope() {
    restoring = true;
}

export async function setAccountUser(user, { signal } = {}) {
    restoring = false;
    if (user?.uid && user.uid === account?.user.uid && user.token === account.user.token && account.ready) return;
    if (account) {
        account.controller.abort();
        for (const pending of account.pendingPlans.values()) clearTimeout(pending.timer);
    }
    account = user ? createAccount(user) : null;
    notify('scope');
    if (!account) return;
    const context = account;
    const data = await request(context, '/account', { signal });
    if (!current(context)) return;
    if (!Array.isArray(data.favorites) || !Array.isArray(data.history)) throw new Error('accounts-unavailable');
    context.data = data;
    context.ready = true;
    notify('scope');
}

const current = context => context === account && !context.controller.signal.aborted;
const request = (context, path, options) => accountRequest(path, {
    ...options, user: context.user,
    signal: options?.signal ? AbortSignal.any([context.controller.signal, options.signal]) : context.controller.signal,
});

function handleFailure(context, error) {
    if (current(context)) notify('error', error);
}

function enqueue(context, action) {
    const operation = context.queue.then(() => {
        if (!current(context)) throw new DOMException('Account changed', 'AbortError');
        return action();
    });
    context.queue = operation.catch(() => {});
    return operation;
}

export function signedRequest(path, options, context = account) {
    if (!context?.ready || !current(context)) return Promise.reject(new Error('accounts-unavailable'));
    return enqueue(context, () => request(context, path, options));
}

export function setLinkedProfile(profile, remove = false, context = account) {
    if (!context || !current(context)) return;
    const profiles = context.data.profiles.filter(item => item.uid !== profile.uid);
    if (!remove) profiles.push(profile);
    context.data.profiles = profiles;
    notify('links', { profile, remove });
}

export function accountPreference(key, guestValue, accountDefault) {
    return accountScope() ? accountData().preferences[key] ?? accountDefault : guestValue;
}

export async function writePreference(key, value, { onlyIfMissing = false, context = account } = {}) {
    if (!context?.ready || !current(context)) return;
    const preferences = context.data.preferences;
    if (onlyIfMissing && Object.hasOwn(preferences, key)) return;
    const previous = preferences[key];
    if (!onlyIfMissing) preferences[key] = value;
    try {
        const result = await signedRequest(`/account/preferences/${key}`, { method: 'PUT', body: { value, onlyIfMissing } }, context);
        if (!current(context)) return;
        if (onlyIfMissing && !Object.hasOwn(preferences, key)) preferences[key] = result.value;
    } catch (error) {
        if (!onlyIfMissing && preferences[key] === value) {
            if (previous === undefined) delete preferences[key];
            else preferences[key] = previous;
        }
        handleFailure(context, error);
        throw error;
    }
}

export function updatePreference(key, value) {
    return writePreference(key, value).catch(() => {});
}

export function updateDirectory(kind, next) {
    const context = account;
    if (!context?.ready) return;
    const previous = context.data[kind];
    context.data[kind] = next;
    const before = new Map(previous.map(entry => [entry.id, entry]));
    const after = new Map(next.map(entry => [entry.id, entry]));
    for (const [id, value] of before) {
        if (!after.has(id)) void saveDirectory(context, kind, id, null, value).catch(() => {});
    }
    for (const [id, value] of after) {
        if (JSON.stringify(before.get(id)) !== JSON.stringify(value)) {
            void saveDirectory(context, kind, id, value, before.get(id)).catch(() => {});
        }
    }
}

async function saveDirectory(context, kind, id, value, previous) {
    const path = `/account/directory/${kind}/${id}`;
    try {
        const result = await signedRequest(path, value ? { method: 'PUT', body: value } : { method: 'DELETE' }, context);
        if (!current(context)) return;
        const latest = context.data[kind].find(item => item.id === id);
        if (latest === value && result.value && kind === 'history' && result.value.visitedAt !== value.visitedAt) {
            storeDirectory(context, kind, id, result.value);
        }
        return result.value;
    } catch (error) {
        const latest = context.data[kind].find(item => item.id === id);
        if (current(context) && latest === (value ?? undefined)) storeDirectory(context, kind, id, previous);
        handleFailure(context, error);
        throw error;
    }
}

function storeDirectory(context, kind, id, value) {
    const list = context.data[kind].filter(item => item.id !== id);
    if (value) list.push(value);
    context.data[kind] = kind === 'history' ? list.sort((a, b) => b.visitedAt - a.visitedAt) : list;
    notify('directory');
}

export async function importDirectory(kind, entries, context) {
    if (!context?.ready || !current(context)) throw new Error('accounts-unavailable');
    for (const item of entries) {
        const existing = context.data[kind].find(entry => entry.id === item.id);
        if (existing && (kind === 'favorites' || existing.visitedAt >= item.visitedAt)) continue;
        const value = await saveDirectory(context, kind, item.id, item, existing);
        if (!current(context)) return;
        storeDirectory(context, kind, item.id, value);
    }
}

export function planAddress(uid, character) {
    if (!uid || !character?.avatarId) return null;
    const avatar = String(character.avatarId);
    const variant = String(character.skillDepotId ?? '') || 'base';
    return { uid: String(uid), key: `${avatar}_${variant}` };
}

const identity = address => `${address.uid}/${address.key}`;
const planPath = ({ uid, key }) => `/account/plans/${uid}/${key.replace('_', '/')}`;
const samePlan = (a, b) => a.uid === b.uid && a.key === b.key;
const storedPlan = (context, address) => context?.data.plans.find(plan => samePlan(plan, address));

export function accountPlan(address) {
    if (!address || !account) return null;
    return account.pendingPlans.get(identity(address))?.value ?? storedPlan(account, address)?.value ?? null;
}

export function planConflict(address) {
    return address && account?.conflicts.has(identity(address));
}

export function accountPlanVersion(address) {
    return address && storedPlan(account, address)?.value;
}

function storePlan(context, address, plan) {
    const plans = context.data.plans.filter(item => !samePlan(item, address));
    if (plan) plans.push(plan);
    context.data.plans = plans;
}

export function queuePlan(address, value) {
    const context = account;
    if (!address || !context?.ready) return;
    const id = identity(address);
    const pending = context.pendingPlans.get(id);
    if (pending) clearTimeout(pending.timer);
    const timer = setTimeout(() => {
        void flushPlan(address, context).catch(error => handleFailure(context, Object.assign(error, { address })));
    }, 300);
    context.pendingPlans.set(id, { value, timer });
    notify('plan', address);
}

export function flushPlan(address, context = account) {
    if (!address || !context?.ready) return Promise.resolve(null);
    return enqueue(context, async () => {
        const id = identity(address);
        if (context.conflicts.has(id)) throw new Error('plan-conflict');
        const pending = context.pendingPlans.get(id);
        if (!pending) return storedPlan(context, address);
        clearTimeout(pending.timer);
        try {
            const saved = await putPlan(context, address, pending.value, storedPlan(context, address)?.revision ?? null);
            if (context.pendingPlans.get(id) === pending) context.pendingPlans.delete(id);
            return saved;
        } finally {
            if (current(context)) notify('plan', address);
        }
    });
}

async function putPlan(context, address, value, revision, imported = false) {
    try {
        const saved = await request(context, planPath(address), { method: 'PUT', body: { value, revision, imported } });
        if (current(context)) {
            storePlan(context, address, saved);
            if (saved.publishedAt) notify('published', saved);
        }
        return saved;
    } catch (error) {
        if (error.message === 'plan-conflict' && current(context)) storePlan(context, address, error.data.current);
        if (revision === null && JSON.stringify(error.data?.current?.value) === JSON.stringify(value)) return error.data.current;
        if (error.message === 'plan-conflict' && current(context) && context.pendingPlans.has(identity(address))) {
            context.conflicts.set(identity(address), error.data.current);
        }
        throw error;
    }
}

export async function importPlan(address, value, revision, context) {
    const result = await enqueue(context, () => putPlan(context, address, value, revision, true));
    if (current(context)) notify('plan', address);
    return result;
}

export function resolvePlanConflict(address, replace) {
    const context = account;
    const id = identity(address);
    context.conflicts.delete(id);
    if (replace) return flushPlan(address, context);
    clearTimeout(context.pendingPlans.get(id)?.timer);
    context.pendingPlans.delete(id);
    notify('scope');
    return Promise.resolve();
}

export async function flushAccountPlans() {
    const context = account;
    if (!context?.ready) return;
    await Promise.all([...context.pendingPlans.keys()].map(id => {
        const [uid, key] = id.split('/');
        return flushPlan({ uid, key }, context);
    }));
    await context.queue;
}

export async function setPublication(address, publish) {
    const context = account;
    const draft = publish ? await flushPlan(address, context) : null;
    if (publish && !draft) throw new Error('no-plan');
    return signedRequest(`${planPath(address)}/publication`, publish
        ? { method: 'PUT', body: { revision: draft.revision } }
        : { method: 'DELETE' }, context);
}

export function refreshAccountViews() {
    notify('scope');
}
