import { onLanguageChange, t } from './language.js';

const NAV_BREAKPOINT_QUERY = '(min-width: 1320px)';
const MOBILE_NAV_QUERY = '(max-width: 767px)';
const SECTION_NAV_HEIGHT_VAR = '--section-nav-height';
const SECTION_TARGETS = {
    home: '#header-section',
    characters: '#characters-section-title',
    character: '#character-detail',
    artifacts: '#eq-section',
    maximizer: '.maximizer-section',
    'character-card': '#character-card',
    'artifact-registry': '#artifact-registry',
};

let sectionNav;
let mobileNavToggle;
let mobileNavMedia;
let scrollRequest = 0;

export function initSectionNavigation() {
    sectionNav = document.getElementById('section-nav');
    if (!sectionNav) return;

    mobileNavToggle = document.getElementById('mobile-section-nav-toggle');
    mobileNavMedia = window.matchMedia(MOBILE_NAV_QUERY);
    const settingsPanel = document.getElementById('settings-panel');
    mobileNavToggle.addEventListener('click', () => {
        const open = sectionNav.inert;
        if (open && settingsPanel.matches(':popover-open')) settingsPanel.hidePopover();
        setMobileNavOpen(open);
        if (open) (sectionNav.querySelector('.active') || sectionNav.querySelector('button')).focus({ preventScroll: true });
    });
    mobileNavMedia.addEventListener('change', () => {
        setMobileNavOpen(false);
        requestSectionNavigationSync();
    });
    settingsPanel.addEventListener('beforetoggle', event => {
        if (mobileNavMedia.matches && event.newState === 'open') setMobileNavOpen(false);
    });
    document.addEventListener('click', event => {
        if (mobileNavMedia.matches && !sectionNav.inert
            && !sectionNav.contains(event.target) && !mobileNavToggle.contains(event.target)) {
            setMobileNavOpen(false);
        }
    });
    document.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || !mobileNavMedia.matches || sectionNav.inert) return;
        setMobileNavOpen(false);
        mobileNavToggle.focus({ preventScroll: true });
    });

    sectionNav.addEventListener('click', (event) => {
        const button = event.target.closest('.section-nav-btn');
        if (!button) return;

        if (mobileNavMedia.matches) {
            setMobileNavOpen(false);
            mobileNavToggle.focus({ preventScroll: true });
        }
        scrollToNavTarget(button.dataset.navTarget);
    });

    window.addEventListener('scroll', updateActiveNavItem, { passive: true });
    window.addEventListener('resize', requestSectionNavigationSync);
    onLanguageChange(requestSectionNavigationSync);

    const layoutObserver = new ResizeObserver(() => {
        if (sectionNav.hidden) return;
        updateNavLayout();
        updateActiveNavItem();
    });
    layoutObserver.observe(document.getElementById('header-section'), { box: 'border-box' });
    layoutObserver.observe(sectionNav, { box: 'border-box' });

    setMobileNavOpen(false);
    requestSectionNavigationSync();
}

function setMobileNavOpen(open) {
    sectionNav.inert = mobileNavMedia.matches && !open;
    mobileNavToggle.setAttribute('aria-expanded', String(open));
}

export function requestSectionNavigationSync() {
    if (!sectionNav) return;

    const hasResults = isResultsVisible();
    sectionNav.hidden = !hasResults;
    mobileNavToggle.hidden = !hasResults;
    document.body.classList.toggle('has-results-nav', hasResults);

    if (!hasResults) {
        setMobileNavOpen(false);
        document.documentElement.style.setProperty(SECTION_NAV_HEIGHT_VAR, '0px');
        return;
    }

    const hasCharacter = isCharacterVisible();
    sectionNav.classList.toggle('has-character', hasCharacter);
    updateCharacterNavLabel();
    updateNavLayout();
    updateActiveNavItem();
}

function updateCharacterNavLabel() {
    const label = document.getElementById('section-nav-character-label');
    const characterName = document.querySelector('#char-header h2')?.textContent.trim().replace(/\s+/g, ' ');

    if (label) label.innerText = characterName || t('nav.character');
}

function updateNavLayout() {
    document.documentElement.style.setProperty(SECTION_NAV_HEIGHT_VAR, `${getStickyNavHeight()}px`);
}

export function deferSectionScroll(target) {
    const request = ++scrollRequest;
    return () => {
        if (request === scrollRequest) scrollToNavTarget(target);
    };
}

export function scrollToNavTarget(target) {
    const request = ++scrollRequest;
    if (target === 'home') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
    }

    const targetElement = document.querySelector(SECTION_TARGETS[target]);
    if (!targetElement || targetElement.hidden) return;

    if (targetElement.matches('details.disclosure-panel')) {
        if (!targetElement.open) {
            // Measure the scroll range after the panel finishes opening.
            targetElement.addEventListener('toggle', () => {
                const duration = parseFloat(getComputedStyle(targetElement).getPropertyValue('--disclosure-opening-duration'));
                const scrollAfterOpening = () => {
                    if (request === scrollRequest && targetElement.open && isResultsVisible()) scrollToNavTarget(target);
                };
                if (duration) requestAnimationFrame(() => window.setTimeout(scrollAfterOpening, duration));
                else scrollAfterOpening();
            }, { once: true });
            targetElement.open = true;
            return;
        }
        targetElement.querySelector('summary').focus({ preventScroll: true });
        updateActiveNavItem();
    }

    const top = getDocumentTop(targetElement) - getScrollOffset(target) - 8;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
}

function updateActiveNavItem() {
    if (!sectionNav || sectionNav.hidden) return;

    const sections = getVisibleSections();
    if (sections.length === 0) return;

    const probeY = window.scrollY + getCurrentStickyOffset() + 24;
    let activeSection = sections[0].id;

    for (const section of sections) {
        if (getDocumentTop(section.element) <= probeY) {
            activeSection = section.id;
        }
    }

    const page = document.scrollingElement;
    if (page.scrollTop > 0 && page.scrollTop + page.clientHeight >= page.scrollHeight - 1) {
        const focusedPanel = document.activeElement?.closest('details.disclosure-panel[open]');
        activeSection = sections.find(section => section.element === focusedPanel)?.id ?? sections.at(-1).id;
    }

    sectionNav.querySelectorAll('.section-nav-btn').forEach(button => {
        button.classList.toggle('active', button.dataset.navTarget === activeSection);
    });
}

function getVisibleSections() {
    return Object.entries(SECTION_TARGETS)
        .map(([id, selector]) => ({ id, element: document.querySelector(selector) }))
        .filter(section => section.element && isNavButtonVisible(section.id));
}

function isNavButtonVisible(target) {
    const button = sectionNav.querySelector(`[data-nav-target="${target}"]`);
    return button && getComputedStyle(button).display !== 'none';
}

function getScrollOffset(target) {
    const characterHeaderOffset = target === 'artifacts' || target === 'maximizer'
        ? getCharacterHeaderHeight()
        : 0;

    return getStickyNavHeight() + characterHeaderOffset;
}

function getCurrentStickyOffset() {
    const stickyNavHeight = getStickyNavHeight();
    const charHeader = document.getElementById('char-header');
    if (!charHeader) return stickyNavHeight;

    const isCharHeaderSticky = charHeader.getBoundingClientRect().top <= stickyNavHeight + 0.5;
    charHeader.classList.toggle('is-stuck', isCharHeaderSticky);

    return stickyNavHeight + (isCharHeaderSticky ? getCharacterHeaderHeight() : 0);
}

function getStickyNavHeight() {
    if (sectionNav.hidden || isDesktopNav() || mobileNavMedia.matches) return 0;
    return sectionNav.offsetHeight;
}

function getCharacterHeaderHeight() {
    const charHeader = document.getElementById('char-header');
    return charHeader ? charHeader.offsetHeight : 0;
}

function isResultsVisible() {
    const resultsArea = document.getElementById('results-area');
    return resultsArea && getComputedStyle(resultsArea).display !== 'none';
}

function isCharacterVisible() {
    const characterDetail = document.getElementById('character-detail');
    return characterDetail && getComputedStyle(characterDetail).display !== 'none';
}

function isDesktopNav() {
    return window.matchMedia(NAV_BREAKPOINT_QUERY).matches;
}

function getDocumentTop(element) {
    return window.scrollY + element.getBoundingClientRect().top;
}
