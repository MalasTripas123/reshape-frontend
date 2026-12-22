import { accountRequest } from '../api/account-client.js';
import { currentPlayerId, currentSelectedChar } from '../state.js';
import { accountData, accountPlan, accountPlanVersion, accountScope, activeAccount, flushPlan, onAccountEvent, planAddress, planConflict, resolvePlanConflict, setPublication } from '../domain/account-store.js';
import { accountErrorText, accountText } from './account-copy.js';
import { describePlan } from './account-import.js';
import { escapeHtml } from './html.js';

let profile;
let preview;
let renderCharacter;
let operation;
let feedback;

const currentAddress = () => planAddress(currentPlayerId, currentSelectedChar);
const sameAddress = (a, b) => a?.uid === b?.uid && a?.key === b?.key;
const element = () => document.getElementById('planner-account-actions');

export function publicPlanPreview(address) {
    return sameAddress(preview, address) && address ? profile?.plans[address.key]?.value : null;
}

export function initPlanSharing(refreshCharacter) {
    renderCharacter = refreshCharacter;
    onAccountEvent('scope', () => {
        preview = null;
        feedback = null;
        if (currentSelectedChar) renderCharacter();
    });
    onAccountEvent('links', ({ profile: link, remove }) => {
        if (link.uid !== currentPlayerId) return;
        if (remove) {
            profile?.controller.abort();
            profile = undefined;
            if (preview) {
                preview = null;
                renderCharacter();
            }
        }
        showPlanSharing();
    });
    onAccountEvent('plan', address => {
        if (!sameAddress(address, currentAddress())) return;
        const pending = activeAccount()?.pendingPlans.has(`${address.uid}/${address.key}`);
        if (!pending && feedback?.retry && sameAddress(feedback.address, address)) feedback = null;
        renderActions(address);
    });
    document.addEventListener('click', event => {
        const button = event.target.closest('[data-plan-action]');
        const address = currentAddress();
        if (button && address) void handleAction(button.dataset.planAction, address);
    });
}

export function showPlanSharing() {
    const address = currentAddress();
    if (!address) return;
    if (profile?.uid !== address.uid) {
        profile?.controller.abort();
        preview = null;
        const request = { uid: address.uid, plans: {}, controller: new AbortController() };
        profile = request;
        void accountRequest(`/public-plans/${address.uid}`, { signal: request.controller.signal }).then(({ plans }) => {
            if (profile !== request) return;
            request.plans = plans ?? {};
            renderActions(currentAddress());
        }).catch(() => { /* The public character panel remains available during API errors. */ });
    }
    protectPreviewControls();
    renderActions(address);
}

export function protectPreviewControls() {
    if (!publicPlanPreview(currentAddress()) && !(accountScope() && !activeAccount()?.ready)) return;
    document.querySelectorAll('#build-presets, .maximizer-section .toggle-stat-btn, #attribute-planner :is(input, select, button)')
        .forEach(control => { control.disabled = true; });
}

function renderActions(address) {
    const node = element();
    if (!node || !address) return;
    const session = activeAccount();
    const showing = Boolean(publicPlanPreview(address));
    const published = profile?.uid === address.uid && profile.plans[address.key];
    const linked = accountData().profiles.some(link => link.uid === address.uid);
    const pending = session?.pendingPlans.has(`${address.uid}/${address.key}`);
    const conflict = planConflict(address);
    const draft = accountPlan(address);
    const disabled = sameAddress(operation, address) ? 'disabled' : '';
    const label = key => escapeHtml(accountText(key));
    const button = (action, key) => `<button type="button" class="view-toggle-btn" data-plan-action="${action}" ${disabled}>${label(key)}</button>`;
    const messages = [];
    const buttons = [];
    if (published) {
        if (showing) messages.push(label('ownerPlan'));
        buttons.push(button('preview', showing ? 'backToPlan' : 'showOwnerPlan'));
    }
    if (!showing && accountScope() && !session?.ready) messages.push(label('working'));
    if (!showing && session?.ready && draft) {
        messages.push(label(conflict ? 'conflict' : pending ? 'saving' : linked ? 'privateDraft' : 'saved'));
        if (conflict) buttons.push(button('keep', 'keepRemote'), button('replace', 'saveMine'));
        else if (linked) buttons.push(button('publish', published ? 'publishUpdate' : 'publish'));
    }
    if (linked && published) buttons.push(button('unpublish', 'unpublish'));
    if (sameAddress(feedback?.address, address)) {
        messages.push(escapeHtml(feedback.text));
        if (feedback.retry && pending && !conflict) buttons.push(button('retry', 'retry'));
    }
    node.hidden = !messages.length && !buttons.length;
    const versions = conflict && !showing ? `<div class="account-plan-versions"><div><strong>${label('saveMine')}</strong><p>${describePlan(draft)}</p></div>
        <div><strong>${label('cloudVersion')}</strong><p>${describePlan(accountPlanVersion(address))}</p></div></div>` : '';
    node.innerHTML = `<span role="status">${messages.join(' · ')}</span>${buttons.join('')}${versions}`;
}

export function reportPlanSaveError(error) {
    const address = error.address;
    if (!address || !sameAddress(address, currentAddress())) return;
    feedback = { address, text: accountText(error.message === 'plan-conflict' ? 'conflict' : 'saveFailed'), retry: true };
    renderActions(address);
}

async function handleAction(action, address) {
    if (action === 'preview') {
        preview = publicPlanPreview(address) ? null : address;
        renderCharacter();
        document.getElementById('maximizer-tab-planner')?.click();
        element()?.querySelector('[data-plan-action="preview"]')?.focus();
        return;
    }
    if (operation || (action === 'publish' && !window.confirm(accountText('confirmPublish')))) return;
    const context = activeAccount();
    const request = profile;
    operation = address;
    feedback = null;
    renderActions(address);
    try {
        if (action === 'retry') await flushPlan(address);
        if (action === 'keep' || action === 'replace') await resolvePlanConflict(address, action === 'replace');
        if (action === 'publish' || action === 'unpublish') {
            const publish = action === 'publish';
            const result = await setPublication(address, publish);
            if (request === profile) {
                if (publish) request.plans[address.key] = result;
                else delete request.plans[address.key];
            }
            if (context === activeAccount()) feedback = { address, text: accountText(publish ? 'published' : 'unpublished') };
            if (!publish && sameAddress(preview, address)) {
                preview = null;
                renderCharacter();
            }
        }
    } catch (error) {
        if (context === activeAccount()) feedback = { address, text: accountErrorText(error), retry: true };
    } finally {
        operation = null;
        renderActions(currentAddress());
    }
}
