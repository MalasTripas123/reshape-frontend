import { onLanguageChange, t } from './language.js';

const COMPACT_NAV_QUERY = '(width < 1320px)';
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
let navToggle;
let compactNavMedia;
let scrollRequest = 0;

export function initSectionNavigation() {
    sectionNav = document.getElementById('section-nav');
    if (!sectionNav) return;

    navToggle = document.getElementById('mobile-section-nav-toggle');
    compactNavMedia = window.matchMedia(COMPACT_NAV_QUERY);
    const settingsPanel = document.getElementById('settings-panel');
    navToggle.addEventListener('click', () => {
        const open = sectionNav.inert;
        if (open && settingsPanel.matches(':popover-open')) settingsPanel.hidePopover();
        setCompactNavOpen(open);
        if (open) (sectionNav.querySelector('.active') || sectionNav.querySelector('button')).focus({ preventScroll: true });
    });
    compactNavMedia.addEventListener('change', () => {
        setCompactNavOpen(false);
        requestSectionNavigationSync();
    });
    settingsPanel.addEventListener('beforetoggle', event => {
        if (compactNavMedia.matches && event.newState === 'open') setCompactNavOpen(false);
    });
    document.addEventListener('click', event => {
        if (compactNavMedia.matches && !sectionNav.inert
            && !sectionNav.contains(event.target) && !navToggle.contains(event.target)) {
            setCompactNavOpen(false);
        }
    });
    document.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || !compactNavMedia.matches || sectionNav.inert) return;
        setCompactNavOpen(false);
        navToggle.focus({ preventScroll: true });
    });

    sectionNav.addEventListener('click', (event) => {
        const button = event.target.closest('.section-nav-btn');
        if (!button) return;

        if (compactNavMedia.matches) {
            setCompactNavOpen(false);
            navToggle.focus({ preventScroll: true });
        }
        scrollToNavTarget(button.dataset.navTarget);
    });

    window.addEventListener('scroll', updateActiveNavItem, { passive: true });
    window.addEventListener('resize', requestSectionNavigationSync);
    onLanguageChange(requestSectionNavigationSync);

    const layoutObserver = new ResizeObserver(updateActiveNavItem);
    layoutObserver.observe(document.getElementById('header-section'), { box: 'border-box' });

    setCompactNavOpen(false);
    requestSectionNavigationSync();
}

function setCompactNavOpen(open) {
    sectionNav.inert = compactNavMedia.matches && !open;
    navToggle.setAttribute('aria-expanded', String(open));
}

export function requestSectionNavigationSync() {
    if (!sectionNav) return;

    const hasResults = isResultsVisible();
    sectionNav.hidden = !hasResults;
    navToggle.hidden = !hasResults;
    document.body.classList.toggle('has-results-nav', hasResults);

    if (!hasResults) {
        setCompactNavOpen(false);
        return;
    }

    const hasCharacter = isCharacterVisible();
    sectionNav.classList.toggle('has-character', hasCharacter);
    updateCharacterNavLabel();
    updateActiveNavItem();
}

function updateCharacterNavLabel() {
    const label = document.getElementById('section-nav-character-label');
    const characterName = document.querySelector('#char-header h2')?.textContent.trim().replace(/\s+/g, ' ');

    if (label) label.innerText = characterName || t('nav.character');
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
    return target === 'artifacts' || target === 'maximizer'
        ? getCharacterHeaderHeight()
        : 0;
}

function getCurrentStickyOffset() {
    const charHeader = document.getElementById('char-header');
    if (!charHeader) return 0;

    const isCharHeaderSticky = charHeader.getBoundingClientRect().top <= 0.5;
    charHeader.classList.toggle('is-stuck', isCharHeaderSticky);

    return isCharHeaderSticky ? charHeader.offsetHeight : 0;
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

function getDocumentTop(element) {
    return window.scrollY + element.getBoundingClientRect().top;
}
