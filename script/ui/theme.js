import { currentSelectedChar } from '../state.js';
import { onLanguageChange, t } from './language.js';
import { accountPreference, accountScope, onAccountEvent, updatePreference } from '../domain/account-store.js';

const THEME_STORAGE_KEY = 'artifactMinmaxingTheme';
const THEME_COOKIE_NAME = 'artifactMinmaxingTheme';
const WINDOW_NAME_KEY = 'artifactMinmaxing';

function getThemeOptions() {
    return Array.from(document.querySelectorAll('.theme-opt'));
}

function getThemeOption(theme) {
    return getThemeOptions().find(option => option.dataset.theme === theme);
}

function getAppliedTheme() {
    return document.body.getAttribute('data-theme') || 'dark';
}

function getThemeText(theme) {
    return t(`themes.${theme}`);
}

export function getStoredTheme() {
    const storedTheme = getPersistentStorageTheme() || getSessionStorageTheme();
    if (storedTheme) return storedTheme;

    return getThemeCookie() || getWindowNameTheme() || getHistoryTheme();
}

function saveTheme(theme) {
    const savedInPersistentStorage = savePersistentStorageTheme(theme);

    saveHistoryTheme(theme);

    if (savedInPersistentStorage) return;

    saveSessionStorageTheme(theme);
    saveThemeCookie(theme);
    saveWindowNameTheme(theme);
}

function getPersistentStorageTheme() {
    try {
        return window.localStorage?.getItem(THEME_STORAGE_KEY) ?? null;
    } catch (error) {
        return null;
    }
}

function savePersistentStorageTheme(theme) {
    try {
        if (!window.localStorage) return false;

        window.localStorage.setItem(THEME_STORAGE_KEY, theme);
        return true;
    } catch (error) {
        return false;
    }
}

function getSessionStorageTheme() {
    try {
        return window.sessionStorage?.getItem(THEME_STORAGE_KEY) ?? null;
    } catch (error) {
        return null;
    }
}

function saveSessionStorageTheme(theme) {
    try {
        if (!window.sessionStorage) return false;

        window.sessionStorage.setItem(THEME_STORAGE_KEY, theme);
        return true;
    } catch (error) {
        return false;
    }
}

function getThemeCookie() {
    try {
        const prefix = `${THEME_COOKIE_NAME}=`;
        const cookie = document.cookie
            .split('; ')
            .find(item => item.startsWith(prefix));

        return cookie ? decodeURIComponent(cookie.slice(prefix.length)) : null;
    } catch (error) {
        return null;
    }
}

function saveThemeCookie(theme) {
    try {
        document.cookie = `${THEME_COOKIE_NAME}=${encodeURIComponent(theme)}; path=/; SameSite=Lax`;
    } catch (error) {
        // Algunas superficies bloquean cookies; quedan los otros respaldos de sesion.
    }
}

function getWindowNameState() {
    try {
        return window.name ? JSON.parse(window.name) : {};
    } catch (error) {
        return {};
    }
}

function getWindowNameTheme() {
    const state = getWindowNameState();
    return state?.[WINDOW_NAME_KEY]?.theme ?? null;
}

function saveWindowNameTheme(theme) {
    try {
        const state = getWindowNameState();
        state[WINDOW_NAME_KEY] = {
            ...(state[WINDOW_NAME_KEY] ?? {}),
            theme,
        };
        window.name = JSON.stringify(state);
    } catch (error) {
        // Si tambien falla, el tema solo vive hasta que se recargue la pagina.
    }
}

function getHistoryTheme() {
    try {
        return history.state?.[WINDOW_NAME_KEY]?.theme ?? null;
    } catch (error) {
        return null;
    }
}

function saveHistoryTheme(theme) {
    try {
        const state = {
            ...(history.state ?? {}),
            [WINDOW_NAME_KEY]: {
                ...(history.state?.[WINDOW_NAME_KEY] ?? {}),
                theme,
            },
        };
        history.replaceState(state, '', location.href);
    } catch (error) {
        // Ultimo respaldo no disponible.
    }
}

function applyTheme(theme) {
    document.body.setAttribute('data-theme', theme);
    const label = document.getElementById('theme-selector-label');
    label.textContent = `${t('controls.theme')}: ${getThemeText(theme)}`;
}

function loadStoredTheme() {
    const storedTheme = accountPreference('theme', getStoredTheme(), 'dark');
    const theme = getThemeOption(storedTheme) ? storedTheme : 'dark';

    applyTheme(theme);
}

// inicia los elementos relacionados a los temas
export function initThemeEvents() {
    loadStoredTheme();
    if (!accountScope() && !readGuestThemePreference('NeutralTheme') && ['dark', 'light', 'pastel'].includes(getStoredTheme())) {
        savePreference('NeutralTheme', getAppliedTheme());
    }
    const toggle = document.getElementById('auto-element-theme');
    function syncAutoTheme() {
        toggle.setAttribute('aria-pressed', String(accountPreference('autoTheme', readGuestThemePreference('AutoTheme') !== 'false', true)));
    }
    syncAutoTheme();
    onAccountEvent('scope', () => {
        loadStoredTheme();
        syncAutoTheme();
        syncCharacterTheme();
    });
    toggle.addEventListener('click', () => {
        const enabled = toggle.getAttribute('aria-pressed') !== 'true';
        toggle.setAttribute('aria-pressed', String(enabled));
        if (accountScope()) void updatePreference('autoTheme', enabled);
        else savePreference('AutoTheme', String(enabled));
        syncCharacterTheme();
    });
    syncCharacterTheme();

    onLanguageChange(() => {
        applyTheme(getAppliedTheme());
    });

    const themePicker = document.getElementById('theme-picker');
    const themeSummary = themePicker.querySelector('summary');
    getThemeOptions().forEach(option => {
        option.addEventListener('click', () => {
            setTheme(option.dataset.theme);
            themePicker.open = false;
            themeSummary.focus();
        });
    });

    document.getElementById('settings-panel').addEventListener('toggle', (event) => {
        if (event.newState === 'closed') {
            document.getElementById('settings-options').open = false;
            themePicker.open = false;
        }
    });
}

// recibe un string con la indicacion del tema, modifica el data-theme del body y persiste la eleccion
export function setTheme(theme) {
    const option = getThemeOption(theme);
    if (!option) return;

    applyTheme(theme);
    const neutral = ['dark', 'light', 'pastel'].includes(theme);
    if (accountScope()) {
        void updatePreference('theme', theme);
        if (neutral) void updatePreference('neutralTheme', theme);
    } else {
        saveTheme(theme);
        if (neutral) savePreference('NeutralTheme', theme);
    }
}

export function readGuestThemePreference(suffix) {
    const key = 'artifactMinmaxing' + suffix;
    try { const value = localStorage.getItem(key); if (value !== null) return value; } catch {}
    try { return sessionStorage.getItem(key); } catch { return null; }
}
function savePreference(suffix, value) {
    const key = 'artifactMinmaxing' + suffix;
    try { localStorage.setItem(key, value); } catch {}
    try { sessionStorage.setItem(key, value); } catch {}
}
export function syncCharacterTheme() {
    if (document.getElementById('auto-element-theme')?.getAttribute('aria-pressed') !== 'true') return;
    const element = String(currentSelectedChar?.element ?? '').toLowerCase();
    const aliases = { fire: 'pyro', water: 'hydro', electric: 'electro', grass: 'dendro', ice: 'cryo', wind: 'anemo', rock: 'geo' };
    const neutral = accountPreference('neutralTheme', readGuestThemePreference('NeutralTheme'), 'dark');
    const theme = currentSelectedChar && getThemeOption(aliases[element] || element)
        ? aliases[element] || element
        : ['dark', 'light', 'pastel'].includes(neutral) ? neutral : 'dark';
    applyTheme(theme);
}
