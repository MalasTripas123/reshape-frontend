import { currentPlayerId, currentSelectedChar, elementalCupEnabled, selectedFilterStats } from '../state.js';
import { characterCardElement, characterCardStats } from '../domain/character-card-stats.js';
import { ELEMENTAL_DAMAGE_STATS } from '../domain/character-stats.js';
import { PLANNER_CHANGE_EVENT } from './attribute-planner.js';
import { getCurrentLanguage, t } from './language.js';
import { artifactSummaryValues } from './maximizer.js';

function cardColors(palette, theme) {
    const actual = theme === 'current' ? document.body.dataset.theme || 'dark' : theme;
    if (palette.dataset.theme !== actual) palette.dataset.theme = actual;
    const styles = getComputedStyle(palette);
    const read = name => styles.getPropertyValue(name).trim();
    const light = actual === 'light' || actual === 'pastel';
    return {
        light,
        background: read('--bg-color'), dark: read('--bg-color'), panel: read('--pillar-bg'), tile: read('--card-bg'),
        line: read('--border-color'), ink: read('--text-main'), muted: read('--text-muted'),
        accent: read('--accent-lavender'), primary: read('--primary-purple'),
        skyStart: read('--sky-start'), skyEnd: read('--sky-end'),
        gold: light ? read('--primary-purple') : '#eccc8e',
    };
}

const clampOffset = value => Math.max(-1, Math.min(1, value));
const originalFraming = () => ({ image: null, zoom: 1, x: 0, y: 0 });

function additionalArtifactData() {
    const values = artifactSummaryValues();
    return [
        { label: t('maximizer.substats'), value: `${values.substats} / ${values.maxSubstats}` },
        { label: t('maximizer.efficiency'), value: `${values.efficiency} / ${values.maxEfficiency}` },
        { label: t('maximizer.perfection'), value: values.perfection },
    ];
}

export function initCharacterCard() {
    const section = document.getElementById('character-card');
    const canvas = document.getElementById('character-card-canvas');
    const status = document.getElementById('character-card-status');
    const download = document.getElementById('character-card-download');
    const theme = document.getElementById('character-card-theme');
    const texture = document.getElementById('character-card-background');
    const feather = document.getElementById('character-card-feather');
    const highlight = document.getElementById('character-card-build-highlight');
    const additionalData = document.getElementById('character-card-additional-data');
    const damageMode = document.getElementById('character-card-damage-mode');
    const elements = document.getElementById('character-card-elements');
    const elementChoices = elements.querySelector('div');
    const palette = section.querySelector('.character-card-palette');
    const file = document.getElementById('character-card-file');
    const imageControls = section.querySelector('.character-card-image');
    const removeImage = imageControls.querySelector('[data-card-image-action="remove"]');
    const framingButtons = imageControls.querySelectorAll('[data-card-image-action="center"], [data-card-image-action="reset"]');
    const zoom = document.getElementById('character-card-zoom');
    const zoomValue = document.getElementById('character-card-zoom-value');
    for (const choice of document.querySelectorAll('#theme-picker .theme-opt')) {
        const option = new Option(t(choice.dataset.i18n), choice.dataset.theme);
        option.dataset.i18n = choice.dataset.i18n;
        theme.add(option);
    }
    const elementInputs = ELEMENTAL_DAMAGE_STATS.map(({ element }) => {
        const label = document.createElement('label');
        label.className = 'character-card-edge-option';
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.value = element;
        const text = document.createElement('span');
        text.dataset.i18n = `themes.${element.toLowerCase()}`;
        text.textContent = t(text.dataset.i18n);
        label.append(input, text);
        elementChoices.append(label);
        return input;
    });
    let session;

    function preview(request) {
        if (session !== request || !request.card || !section.open) return;
        cancelAnimationFrame(request.pendingDraw);
        request.pendingDraw = 0;
        request.drawVersion++;
        const layout = section.querySelector('input[name="character-card-layout"]:checked').value;
        download.disabled = true;
        request.layout = null;
        try {
            const stats = characterCardStats(request.card, {
                buildStats: selectedFilterStats, elementalCup: elementalCupEnabled,
                highlightBuild: highlight.checked, damageMode: damageMode.value,
                specificElements: new Set(elementInputs.filter(input => input.checked).map(input => input.value)),
            });
            request.artArea = request.render(canvas, { ...request.card, stats }, layout, {
                colors: cardColors(palette, theme.value), texture: texture.value, illustration: request.illustration,
                featherEdges: feather.checked, artifactMetrics: additionalData.checked ? additionalArtifactData() : null,
            });
            canvas.setAttribute('aria-label', t('characterCard.preview', {
                name: request.card.name, layout: t(`characterCard.${layout}`),
            }));
            canvas.hidden = false;
            status.textContent = '';
            request.layout = layout;
            download.disabled = false;
        } catch (error) {
            request.artArea = null;
            canvas.hidden = true;
            status.textContent = t('characterCard.error');
            console.error('Character card render failed', error);
        }
        updateImageControls();
    }

    function schedulePreview() {
        const request = session;
        if (!request?.card || !section.open || request.pendingDraw) return;
        request.pendingDraw = requestAnimationFrame(() => preview(request));
    }

    function updateImageControls() {
        const illustration = session?.illustration;
        const editable = Boolean(session?.artArea);
        removeImage.hidden = !illustration?.image;
        zoom.disabled = !editable;
        for (const button of framingButtons) button.disabled = !editable;
        canvas.classList.toggle('is-editable', editable);
        if (editable) canvas.tabIndex = 0;
        else canvas.removeAttribute('tabindex');
        zoom.value = String(Math.round((illustration?.zoom ?? 1) * 100));
        zoomValue.value = `${zoom.value}%`;
    }

    function clearPreview(message = '') {
        download.disabled = true;
        canvas.hidden = true;
        status.textContent = message;
        updateImageControls();
    }

    async function loadPreview(request) {
        if (request.card) {
            preview(request);
            return;
        }
        if (request.controller) return;
        const controller = new AbortController();
        request.controller = controller;
        status.textContent = t('characterCard.loading');
        try {
            const [{ loadCharacterCard }, { renderCharacterCard }] = await Promise.all([
                import('./character-card-data.js?v=character-card-stats'), import('./character-card-renderer.js?v=character-card-portrait'),
            ]);
            const card = await loadCharacterCard(request.character, controller.signal);
            if (session !== request || controller.signal.aborted) return;
            request.card = card;
            request.render = renderCharacterCard;
            preview(request);
        } catch (error) {
            if (session !== request || controller.signal.aborted) return;
            status.textContent = t('characterCard.error');
            console.error('Character card loading failed', error);
        } finally {
            if (request.controller === controller) request.controller = null;
        }
    }

    section.addEventListener('toggle', () => {
        if (section.open && session) {
            void loadPreview(session);
        } else if (session) {
            stopDragging();
            cancelAnimationFrame(session.pendingDraw);
            session.pendingDraw = 0;
        }
    });

    section.addEventListener('change', event => {
        if (!session) return;
        if (event.target.name === 'character-card-layout') stopDragging();
        if (event.target === damageMode) elements.hidden = damageMode.value !== 'specific';
        if (event.target.name === 'character-card-layout' || [theme, texture, feather, highlight, additionalData, damageMode].includes(event.target)
            || elements.contains(event.target)) preview(session);
    });

    document.addEventListener(PLANNER_CHANGE_EVENT, () => {
        if (session?.character === currentSelectedChar) schedulePreview();
    });

    new MutationObserver(() => {
        if (theme.value === 'current') schedulePreview();
    }).observe(document.body, { attributeFilter: ['data-theme'] });

    file.addEventListener('change', async () => {
        const selected = file.files[0];
        const request = session;
        if (!selected || !request) return;
        file.value = '';
        const version = ++request.imageVersion;
        const image = new Image();
        const url = URL.createObjectURL(selected);
        try {
            image.src = url;
            await image.decode();
            if (session !== request || request.imageVersion !== version) return;
            stopDragging();
            request.illustration = { ...originalFraming(), image };
            updateImageControls();
            preview(request);
        } catch {
            if (session === request && request.imageVersion === version) status.textContent = t('characterCard.imageError');
        } finally {
            URL.revokeObjectURL(url);
        }
    });

    zoom.addEventListener('input', () => {
        if (!session?.artArea) return;
        session.illustration.zoom = Number(zoom.value) / 100;
        zoomValue.value = `${zoom.value}%`;
        schedulePreview();
    });

    imageControls.addEventListener('click', event => {
        const action = event.target.closest('[data-card-image-action]')?.dataset.cardImageAction;
        if (!action || !session) return;
        stopDragging();
        if (action === 'remove') {
            session.imageVersion++;
            session.illustration = originalFraming();
            file.focus({ preventScroll: true });
        } else {
            session.illustration.x = 0;
            session.illustration.y = 0;
            if (action === 'reset') session.illustration.zoom = 1;
        }
        updateImageControls();
        preview(session);
    });

    function canvasPoint(event) {
        const bounds = canvas.getBoundingClientRect();
        return {
            x: (event.clientX - bounds.left) * canvas.width / bounds.width,
            y: (event.clientY - bounds.top) * canvas.height / bounds.height,
        };
    }

    canvas.addEventListener('pointerdown', event => {
        const art = session?.artArea;
        if (!art || event.button !== 0 || session.drag) return;
        const point = canvasPoint(event);
        if (point.x < art.x || point.x > art.x + art.w || point.y < art.y || point.y > art.y + art.h) return;
        canvas.focus({ preventScroll: true });
        canvas.setPointerCapture(event.pointerId);
        session.drag = { pointerId: event.pointerId, point, x: session.illustration.x, y: session.illustration.y };
        canvas.classList.add('is-dragging');
    });

    canvas.addEventListener('pointermove', event => {
        const drag = session?.drag;
        if (!drag || drag.pointerId !== event.pointerId) return;
        const point = canvasPoint(event);
        session.illustration.x = clampOffset(drag.x + (point.x - drag.point.x) / session.artArea.w);
        session.illustration.y = clampOffset(drag.y + (point.y - drag.point.y) / session.artArea.h);
        schedulePreview();
    });

    function stopDragging(event) {
        const drag = session?.drag;
        if (!drag || (event && drag.pointerId !== event.pointerId)) return;
        session.drag = null;
        if (canvas.hasPointerCapture(drag.pointerId)) canvas.releasePointerCapture(drag.pointerId);
        canvas.classList.remove('is-dragging');
    }
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, stopDragging);

    canvas.addEventListener('keydown', event => {
        const movement = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
        if (!session?.artArea || !movement) return;
        const art = session.illustration;
        event.preventDefault();
        const distance = event.shiftKey ? .05 : .015;
        art.x = clampOffset(art.x + movement[0] * distance);
        art.y = clampOffset(art.y + movement[1] * distance);
        schedulePreview();
    });

    download.addEventListener('click', async () => {
        const request = session;
        if (request?.pendingDraw) preview(request);
        const layout = request?.layout;
        if (!layout || !section.open) return;
        const version = request.drawVersion;
        download.disabled = true;
        status.textContent = '';
        try {
            const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
            if (!blob) throw new Error('PNG encoding failed');
            if (session !== request || !section.open || request.drawVersion !== version) return;
            const name = request.card.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `Reshape-${name || 'character'}-${layout}.png`;
            section.append(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 30_000);
        } catch (error) {
            if (session === request && request.drawVersion === version) status.textContent = t('characterCard.downloadError');
            console.error('Character card download failed', error);
        } finally {
            if (session === request && request.drawVersion === version) download.disabled = false;
        }
    });
    return character => {
        const key = character ? `${currentPlayerId}:${character.avatarId}:${character.skillDepotId ?? ''}` : null;
        const language = getCurrentLanguage();
        const sameCharacter = key && session?.key === key;
        if (sameCharacter && session.character === character && session.language === language) return;

        const illustration = sameCharacter ? session.illustration : originalFraming();
        session?.controller?.abort();
        cancelAnimationFrame(session?.pendingDraw);
        stopDragging();
        session = character ? { key, character, language, illustration, drawVersion: 0, imageVersion: 0 } : undefined;
        section.hidden = !character;
        if (!sameCharacter) {
            const element = characterCardElement(character?.element);
            elementInputs.forEach(input => { input.checked = input.value === element; });
            section.open = false;
            file.value = '';
            canvas.width = 1;
            canvas.height = 1;
        }
        clearPreview();
        if (section.open) void loadPreview(session);
    };
}
