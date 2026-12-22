import { catalog, getCharacter } from '../catalog/store.js';
import { activeAccount, importDirectory, importPlan, refreshAccountViews, writePreference } from '../domain/account-store.js';
import { guestPlannerPreferences } from '../domain/planner-preferences.js';
import { accountText } from './account-copy.js';
import { escapeHtml } from './html.js';
import { getCurrentLanguage, getStoredLanguage } from './language.js';
import { getGuestBackground } from './page-atmosphere.js';
import { FAVORITES_KEY, guestDirectory, HISTORY_KEY } from './player-directory.js';
import { getStoredTheme, readGuestThemePreference } from './theme.js';

const label = key => escapeHtml(accountText(key));
const autoThemeKey = 'artifactMinmaxingAutoTheme';
const guestKeys = [FAVORITES_KEY, HISTORY_KEY, 'artifactMinmaxingTheme', autoThemeKey, 'artifactMinmaxingNeutralTheme',
    'artifactMinmaxingBackground', 'artifactMinmaxingLanguage', 'reshapePlayerSearchFilters'];

function browserData() {
    const auto = readGuestThemePreference('AutoTheme');
    const preferences = Object.fromEntries(Object.entries({
        theme: getStoredTheme(), neutralTheme: readGuestThemePreference('NeutralTheme'),
        autoTheme: auto === null ? null : auto !== 'false', background: getGuestBackground(), language: getStoredLanguage(),
    }).filter(([, value]) => value != null));
    return { ...guestDirectory(), preferences, plans: guestPlannerPreferences.list() };
}

export function clearGuestData() {
    for (const name of ['localStorage', 'sessionStorage']) {
        try { for (const key of guestKeys) window[name].removeItem(key); } catch { /* Browser storage may be blocked. */ }
    }
    guestPlannerPreferences.clear();
    document.cookie = 'artifactMinmaxingTheme=; Max-Age=0; path=/; SameSite=Lax';
    try {
        const state = JSON.parse(window.name || '{}');
        if (state.artifactMinmaxing) {
            delete state.artifactMinmaxing.theme;
            window.name = JSON.stringify(state);
        }
    } catch { /* Other pages may have used a non-JSON window name. */ }
    try {
        const state = history.state;
        if (state?.artifactMinmaxing) {
            delete state.artifactMinmaxing.theme;
            history.replaceState(state, '', location.href);
        }
    } catch { /* The browser may disallow changing the current history entry. */ }
    refreshAccountViews();
}

const statList = value => Object.entries(value ?? {}).map(([stat, count]) => `${stat} ${count}`).join(', ');
const localizedName = (items, id) => items[id]?.names?.[getCurrentLanguage()] ?? id ?? '';

export function describePlan(plan = {}) {
    const { selection, simulation } = plan;
    const { weapons = {}, artifactSets = {} } = catalog.generated;
    const rows = [
        selection?.stats?.join(', '), selection?.preset,
        simulation?.weaponId && `${localizedName(weapons, simulation.weaponId)} ${simulation.weaponLevel ?? ''} R${simulation.refinement ?? '—'}`,
        simulation && [simulation.setMode, localizedName(artifactSets, simulation.set1), localizedName(artifactSets, simulation.set2)].filter(Boolean).join(' · '),
        statList(simulation?.mains), statList(simulation?.goals ?? simulation?.rolls),
    ];
    return rows.filter(Boolean).map(escapeHtml).join('<br>') || '—';
}

export function prepareImport() {
    const context = activeAccount();
    if (!context?.ready) return null;
    const local = browserData();
    const plans = local.plans.map(plan => ({
        ...plan,
        existing: context.data.plans.find(item => item.uid === plan.uid && item.key === plan.key),
    }));
    return { context, local, plans };
}

export function renderImport({ context, local, plans }) {
    const email = context.user.email || '';
    const groups = ['favorites', 'history', 'preferences'].filter(kind => Object.keys(local[kind]).length);
    const preferences = groups.includes('preferences') ? `<label><input type="checkbox" name="overwritePreferences"> ${label('overwritePreferences')}</label>` : '';
    const chooseGroup = kind => `<label><input type="checkbox" name="${kind}"> ${label(kind)} (${Object.keys(local[kind]).length})</label>`;
    const choosePlan = ({ key, uid, value, existing }, index) => {
        const [avatar, variant] = key.split('_');
        const name = getCharacter(avatar, getCurrentLanguage(), variant === 'base' ? null : variant).nombre;
        const summary = `<details><summary>${escapeHtml(name || avatar)} · ${escapeHtml(uid)}</summary>
            <div class="account-plan-versions"><div><strong>${label('localVersion')}</strong><p>${describePlan(value)}</p></div>
            ${existing ? `<div><strong>${label('cloudVersion')}</strong><p>${describePlan(existing.value)}</p></div>` : ''}</div></details>`;
        return `<div class="account-import-plan">${summary}${existing ? `<small>${label('keepAccount')}</small>` : ''}<label><input type="checkbox" name="plan-${index}">
            ${label(existing ? 'replacePlan' : 'importSubmit')}</label></div>`;
    };
    return `<form id="account-import-form" class="account-form">
        <p>${escapeHtml(accountText('importHelp', { email }))}</p>
        ${groups.length || plans.length ? `${groups.map(chooseGroup).join('')}${preferences}
        ${plans.length ? `<h3>${label('plans')}</h3>${plans.map(choosePlan).join('')}` : ''}
        <button type="submit" class="view-toggle-btn account-primary">${label('importSubmit')}</button>` : `<p>${label('importNone')}</p>`}
    </form>`;
}

export async function runImport({ context, local, plans }, form) {
    try {
        for (const kind of ['favorites', 'history']) {
            if (form.has(kind)) await importDirectory(kind, local[kind], context);
        }
        if (form.has('preferences')) {
            for (const [key, value] of Object.entries(local.preferences)) {
                await writePreference(key, value, { context, onlyIfMissing: !form.has('overwritePreferences') });
            }
        }
        for (const [index, plan] of plans.entries()) {
            if (form.has(`plan-${index}`)) await importPlan(plan, plan.value, plan.existing?.revision ?? null, context);
        }
    } finally {
        if (activeAccount() === context) refreshAccountViews();
    }
}
