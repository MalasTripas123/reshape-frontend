import { MIN_ARTIFACT_ROLL_DOTS } from '../domain/artifact-summary.js';
import { drawTeyvatBackground, rgb } from './page-atmosphere.js';

let lastFrame;
let lastWater;
let lastSky;
let illustrationLayer;

function tintedWater(image, colors) {
    const key = [colors.background, colors.primary, colors.accent, colors.light].join(':');
    if (lastWater?.key === key && lastWater.image.src === image.src) return lastWater.layer;
    const layer = document.createElement('canvas');
    const width = layer.width = image.naturalWidth;
    const height = layer.height = image.naturalHeight;
    const context = layer.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, width, height);
    const base = rgb(colors.background);
    const primary = rgb(colors.primary);
    const accent = rgb(colors.accent);
    for (let i = 0; i < pixels.data.length; i += 4) {
        const luminance = .2126 * pixels.data[i] + .7152 * pixels.data[i + 1] + .0722 * pixels.data[i + 2];
        const highlight = Math.min(1, luminance / 106);
        const weight = highlight ** 1.55 * (colors.light ? .55 : .84);
        const flare = .24 + .54 * highlight;
        for (let channel = 0; channel < 3; channel++) {
            const reflection = primary[channel] + (accent[channel] - primary[channel]) * flare;
            pixels.data[i + channel] = base[channel] + (reflection - base[channel]) * weight;
        }
    }
    context.putImageData(pixels, 0, 0);
    lastWater = { key, image, layer };
    return layer;
}

function teyvatSky(width, height, colors, mask) {
    const key = [width, height, colors.skyStart, colors.skyEnd, colors.background,
        colors.panel, colors.ink, colors.muted, colors.primary, colors.accent].join(':');
    if (lastSky?.key === key && lastSky.mask === mask) return lastSky.layer;
    const layer = document.createElement('canvas');
    layer.width = width;
    layer.height = height;
    drawTeyvatBackground(layer.getContext('2d'), width, height, colors, mask);
    lastSky = { key, mask, layer };
    return layer;
}

function ornamentedFrame([top, center, bottom], width, height, color) {
    if (!top || !center || !bottom) return null;
    const key = `${width}:${height}:${color}`;
    if (lastFrame?.key === key) return lastFrame.layer;
    const layer = document.createElement('canvas');
    layer.width = width;
    layer.height = height;
    const context = layer.getContext('2d');
    const inset = 10;
    const edge = 40;
    const half = width / 2 - inset;
    function row(image, y, h) {
        const sourceWidth = Math.min(image.naturalWidth / 2, half * 1.5);
        const imageHeight = image.naturalHeight;
        context.drawImage(image, 0, 0, sourceWidth, imageHeight, inset, y, half, h);
        context.drawImage(image, image.naturalWidth - sourceWidth, 0, sourceWidth, imageHeight, width / 2, y, half, h);
    }
    row(top, inset, edge);
    row(center, inset + edge, height - 2 * (inset + edge));
    row(bottom, height - inset - edge, edge);
    context.globalCompositeOperation = 'source-in';
    context.fillStyle = color;
    context.fillRect(0, 0, width, height);
    lastFrame = { key, layer };
    return layer;
}

function fadeAxis(context, start, end, feather, horizontal) {
    const portion = Math.min(.26, feather / (end - start));
    const gradient = horizontal
        ? context.createLinearGradient(start, 0, end, 0)
        : context.createLinearGradient(0, start, 0, end);
    gradient.addColorStop(0, '#0000');
    gradient.addColorStop(portion * .42, '#0004');
    gradient.addColorStop(portion, '#000');
    gradient.addColorStop(1 - portion, '#000');
    gradient.addColorStop(1 - portion * .42, '#0004');
    gradient.addColorStop(1, '#0000');
    context.fillStyle = gradient;
    context.fillRect(0, 0, context.canvas.width, context.canvas.height);
}

function featheredIllustration(picture, width, height, left, top, pictureWidth, pictureHeight) {
    const visibleLeft = Math.max(0, left);
    const visibleTop = Math.max(0, top);
    const visibleRight = Math.min(width, left + pictureWidth);
    const visibleBottom = Math.min(height, top + pictureHeight);
    if (visibleRight <= visibleLeft || visibleBottom <= visibleTop) return null;

    illustrationLayer ??= document.createElement('canvas');
    const layerWidth = Math.ceil(width);
    const layerHeight = Math.ceil(height);
    if (illustrationLayer.width !== layerWidth) illustrationLayer.width = layerWidth;
    if (illustrationLayer.height !== layerHeight) illustrationLayer.height = layerHeight;
    const context = illustrationLayer.getContext('2d');
    context.clearRect(0, 0, layerWidth, layerHeight);
    context.drawImage(picture, left, top, pictureWidth, pictureHeight);
    // Fade the visible rectangle, including an edge created by cropping a zoomed image.
    context.save();
    context.globalCompositeOperation = 'destination-in';
    const feather = Math.min(width, height) * .15;
    fadeAxis(context, visibleLeft, visibleRight, feather, true);
    fadeAxis(context, visibleTop, visibleBottom, feather, false);
    context.restore();
    return illustrationLayer;
}

export function renderCharacterCard(canvas, card, layout, { colors, texture, illustration, featherEdges = true, artifactMetrics }) {
    const sizes = { horizontal: [1680, 1030], vertical: [1080, 1920], equipment: [1680, 1000], square: [1360, 1360] };
    const [width, height] = sizes[layout];
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    const accent = colors.accent;
    const copy = card.text;
    const xRight = width - 40;
    let artArea;

    function panel(x, y, w, h, fill = colors.panel, radius = 17, border = colors.line) {
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, radius);
        ctx.fillStyle = fill;
        ctx.fill();
        if (border) {
            ctx.strokeStyle = border;
            ctx.stroke();
            if (w >= 120 && h >= 54) {
                ctx.save();
                ctx.globalAlpha = .32;
                ctx.beginPath();
                ctx.roundRect(x + 4, y + 4, w - 8, h - 8, Math.max(0, radius - 3));
                ctx.strokeStyle = colors.ink;
                ctx.stroke();
                ctx.restore();
            }
        }
    }

    function line(x, y, endX, endY = y) {
        ctx.beginPath();
        ctx.moveTo(x, y + .5);
        ctx.lineTo(endX, endY + .5);
        ctx.strokeStyle = colors.line;
        ctx.stroke();
    }

    function font(size, weight = 400, serif = false) {
        ctx.font = `${weight} ${size}px ${serif ? '"Reshape Title", Georgia, serif' : '"Segoe UI", system-ui, sans-serif'}`;
    }

    function text(value, x, y, { size = 20, weight = 400, fill = colors.ink, align = 'left', max = width, serif = false } = {}) {
        font(size, weight, serif);
        ctx.textAlign = align;
        ctx.fillStyle = fill;
        ctx.fillText(value, x, y, max);
    }

    function skyLabelPlate(x, y, w, h) {
        if (texture !== 'teyvat') return;
        ctx.save();
        ctx.globalAlpha = .92;
        panel(x, y, w, h, colors.panel, 7, null);
        ctx.restore();
    }

    function title(value, x, y, max, align = 'left', size = 70) {
        text(value, x, y, { size, serif: true, align, max });
    }

    function wrapLines(value, w, size, weight, lines = 2) {
        font(size, weight);
        const words = value.split(/\s+/);
        const rows = [];
        let row = '';
        for (const word of words) {
            const next = row ? `${row} ${word}` : word;
            if (row && rows.length < lines - 1 && ctx.measureText(next).width > w) {
                rows.push(row);
                row = word;
            } else row = next;
        }
        rows.push(row);
        return rows;
    }

    function wrapped(value, x, y, w, { size = 19, lines = 2, ...style } = {}) {
        const rows = wrapLines(value, w, size, style.weight, lines);
        rows.forEach((part, i) => text(part, x, y + i * (size + 3), { ...style, size, max: w }));
        return rows.length * (size + 3);
    }

    function image(asset, x, y, w, h) {
        if (!asset) return;
        const scale = Math.min(w / asset.naturalWidth, h / asset.naturalHeight);
        const imageWidth = asset.naturalWidth * scale;
        const imageHeight = asset.naturalHeight * scale;
        ctx.drawImage(asset, x + (w - imageWidth) / 2, y + (h - imageHeight) / 2, imageWidth, imageHeight);
    }

    function characterArt(asset, x, y, w, h, { radius = 0, bounds } = {}) {
        const inset = Math.round(Math.min(w, h) * .05);
        const left = x + inset;
        const top = y + inset;
        const width = w - inset * 2;
        const height = h - inset * 2;
        const picture = illustration?.image ?? asset;
        if (!picture) return;
        artArea = { x: left, y: top, w: width, h: height };

        const visible = (!illustration?.image && bounds) || { x: 0, y: 0, w: picture.naturalWidth, h: picture.naturalHeight };
        const scale = Math.min(width / visible.w, height / visible.h) * (illustration?.zoom ?? 1);
        const imageWidth = picture.naturalWidth * scale;
        const imageHeight = picture.naturalHeight * scale;
        const imageX = (width - visible.w * scale) / 2 - visible.x * scale + (illustration?.x ?? 0) * width;
        const imageY = (height - visible.h * scale) / 2 - visible.y * scale + (illustration?.y ?? 0) * height;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(left, top, width, height, Math.max(0, radius - inset));
        ctx.clip();
        if (featherEdges) {
            const layer = featheredIllustration(picture, width, height, imageX, imageY, imageWidth, imageHeight);
            if (layer) ctx.drawImage(layer, left, top);
        } else {
            ctx.drawImage(picture, left + imageX, top + imageY, imageWidth, imageHeight);
        }
        ctx.restore();
    }

    function glow(x, y, radius, color, strength) {
        ctx.save();
        ctx.globalAlpha = strength;
        const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
        light.addColorStop(0, color);
        light.addColorStop(1, color + '00');
        ctx.fillStyle = light;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
    }

    function background() {
        if (texture === 'teyvat') {
            ctx.drawImage(teyvatSky(width, height, colors, card.teyvatClouds), 0, 0);
            return;
        }
        ctx.fillStyle = colors.background;
        ctx.fillRect(0, 0, width, height);
        if (texture === 'water' && card.water) {
            const water = tintedWater(card.water, colors);
            const scale = Math.max(width / water.width, height / water.height);
            const w = water.width * scale;
            const h = water.height * scale;
            ctx.drawImage(water, (width - w) / 2, (height - h) / 2, w, h);
        }
        if (texture === 'blur' || texture === 'stars') {
            glow(width * .66, height * .22, width * .65, colors.primary, .45);
            glow(width * .15, height * .83, width * .6, accent, .17);
        }
        if (texture === 'stars') {
            ctx.save();
            ctx.fillStyle = colors.ink;
            for (let i = 1; i <= 230; i++) {
                const x = i * 211 % 997 / 997 * width;
                const y = i * i * 73 % 983 / 983 * height;
                const size = i % 11 === 0 ? 3 : 1.5;
                ctx.globalAlpha = .17 + i % 5 * .1;
                ctx.fillRect(x, y, size, size);
                if (size === 3) {
                    ctx.fillRect(x - 2, y + 1, 7, 1);
                    ctx.fillRect(x + 1, y - 2, 1, 7);
                }
            }
            ctx.restore();
        }
    }

    function progress(x, y, max, center = false, size = 19) {
        const iconSize = Math.round(24 * size / 19);
        const iconWidth = iconSize + 5;
        font(size, 600);
        const span = Math.min(max - iconWidth, ctx.measureText(card.progress).width);
        const left = center ? x - (span + iconWidth) / 2 : x;
        if (card.elementIcon) image(card.elementIcon, left, y - iconSize + 2, iconSize, iconSize);
        text(card.progress, left + (card.elementIcon ? iconWidth : 0), y, { size, weight: 600, fill: accent, max: span });
    }

    function weapon(x, y, w, h) {
        panel(x, y, w, h, colors.dark);
        const equipped = card.weapon;
        const size = w < 370 ? 67 : 75;
        const left = x + size + 29;
        const span = x + w - left - 12;
        panel(x + 12, y + (h - size) / 2, size, size, colors.panel, 12);
        image(equipped?.image, x + 15, y + (h - size) / 2 + 3, size - 6, size - 6);
        text(copy.weapon, left, y + 23, { size: 14, weight: 700, fill: colors.gold, max: span });
        const nameHeight = wrapped(equipped?.name ?? copy.empty, left, y + 47, span, { size: 18, weight: 700 });
        if (!equipped) return;
        text(equipped.progress, left, y + 51 + nameHeight, { size: 15, fill: colors.muted, max: span });
        text(equipped.details, left, y + 71 + nameHeight, { size: 14, fill: colors.muted, max: span });
    }

    function talents(x, y, w, h, stacked = false) {
        panel(x, y, w, h, colors.dark);
        text(copy.talents, x + 16, y + 25, { size: 16, weight: 700, fill: accent });
        card.talents.forEach((talent, i) => {
            const rowY = y + 54 + i * 64;
            const span = (w - 24) / 3;
            const center = x + 12 + (i + .5) * span;
            const fill = talent.boosted ? accent : colors.ink;
            const offset = (h - 102) / 2;
            if (stacked) {
                if (i) line(x + 16, rowY - 9, x + w - 16);
                skillIcon(talent.image, x + 18, rowY + 1, 38);
                text(talent.label, x + 67, rowY + 27, { fill: colors.muted, max: w - 140 });
                text(talent.level, x + w - 18, rowY + 28, { size: 25, weight: 700, fill, align: 'right' });
            } else {
                if (i) line(center - span / 2, y + 35 + offset, center - span / 2, y + 91 + offset);
                skillIcon(talent.image, center - 36, y + 35 + offset, 35);
                text(talent.level, center + 8, y + 62 + offset, { size: 24, weight: 700, fill });
                text(talent.label, center, y + 87 + offset, { size: 15, fill: colors.muted, align: 'center', max: span - 12 });
            }
        });
    }

    function skillIcon(asset, x, y, size, opacity = 1) {
        ctx.save();
        ctx.globalAlpha = opacity;
        if (colors.light) ctx.filter = 'brightness(.35)';
        image(asset, x, y, size, size);
        ctx.restore();
    }

    function constellations(x, y, w, h, columns = 6) {
        panel(x, y, w, h, colors.dark);
        text(copy.constellations, x + 16, y + 23, { size: 15, weight: 700, fill: accent });
        text(`C${card.constellation}`, x + w - 16, y + 23, { size: 15, weight: 750, fill: colors.ink, align: 'right' });
        const diameter = 37;
        const gap = columns === 3 ? 13 : 9;
        const rows = 6 / columns;
        const gridWidth = columns * diameter + (columns - 1) * gap;
        const gridHeight = rows * diameter + (rows - 1) * 7;
        const left = x + (w - gridWidth) / 2;
        const top = y + 28 + (h - 28 - gridHeight) / 2;
        card.constellationIcons.forEach((icon, index) => {
            const cx = left + diameter / 2 + index % columns * (diameter + gap);
            const cy = top + diameter / 2 + Math.floor(index / columns) * (diameter + 7);
            const unlocked = index < card.constellation;
            ctx.save();
            ctx.beginPath();
            ctx.arc(cx, cy, diameter / 2, 0, Math.PI * 2);
            ctx.fillStyle = unlocked ? colors.primary : colors.tile;
            ctx.globalAlpha = unlocked ? .38 : .7;
            ctx.fill();
            ctx.globalAlpha = unlocked ? 1 : .47;
            ctx.strokeStyle = unlocked ? accent : colors.muted;
            ctx.lineWidth = unlocked ? 2 : 1;
            ctx.stroke();
            ctx.restore();
            if (icon) skillIcon(icon, cx - 14, cy - 14, 28, unlocked ? 1 : .37);
            else text(String(index + 1), cx, cy + 5, {
                size: 14, weight: 700, fill: unlocked ? accent : colors.muted, align: 'center',
            });
        });
    }

    function heroBackdrop(x, y, w, h, artHeight = h) {
        panel(x, y, w, h, colors.tile, 22);
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 22);
        ctx.clip();
        characterArt(card.hero, x + w * .31, y, w * .69, artHeight, { bounds: card.heroBounds });
        const shade = ctx.createLinearGradient(x, y, x + w * .72, y);
        shade.addColorStop(0, colors.dark);
        shade.addColorStop(.52, colors.dark + 'ed');
        shade.addColorStop(1, colors.dark + '00');
        ctx.fillStyle = shade;
        ctx.fillRect(x, y, w, h);
        ctx.restore();
    }

    function hero(x, y, w, h) {
        heroBackdrop(x, y, w, h);
        progress(x + 31, y + 59, w * .5);
        title(card.name, x + 29, y + 144, w * .53);
        weapon(x + 29, y + 178, 420, 133);
        talents(x + 29, y + 322, 420, 102);
        constellations(x + 29, y + 435, 420, 84);
    }

    function largerPanel(draw, x, y, w, h) {
        const scale = 1.4;
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(scale, scale);
        draw(0, 0, w / scale, h / scale);
        ctx.restore();
    }

    function portraitHero(x, y, w, h) {
        heroBackdrop(x, y, w, h, h - 112);
        progress(x + 27, y + 63, 525, false, 29);
        title(card.name, x + 25, y + 153, 564, 'left', 84);
        largerPanel(weapon, x + 24, y + 208, 527, 184);
        const half = (w - 62) / 2;
        largerPanel(talents, x + 24, y + 441, half, 145);
        largerPanel(constellations, x + 38 + half, y + 441, half, 145);
    }

    function stats(x, y, w, h) {
        panel(x, y, w, h);
        text(copy.attributes, x + 21, y + 40, { size: 26, weight: 700 });
        const step = Math.min(72, (h - 68) / Math.max(card.stats.length, 1));
        const left = x + 20;
        const end = x + w - 20;
        const small = step < 43;
        card.stats.forEach((stat, i) => {
            const baseline = y + 66 + i * step;
            if (i) line(left, baseline - (small ? 19 : 24), end);
            image(stat.image, left, baseline - 19, 22, 22);
            text(stat.label, left + 32, baseline, { size: small ? 15 : 18, fill: stat.highlighted ? accent : colors.muted, max: end - left - 112 });
            text(stat.number, end, baseline, { size: small ? 19 : 24, weight: 700,
                align: 'right', fill: stat.highlighted ? accent : colors.ink, max: 106 });
            if (stat.split) text(stat.split, end, baseline + (small ? 13 : 16), {
                size: small ? 10 : 12, fill: colors.muted, align: 'right',
            });
        });
    }

    function portraitStats(x, y, w, h) {
        panel(x, y, w, h);
        text(copy.attributes, x + 24, y + 48, { size: 38, weight: 700 });
        const length = Math.ceil(card.stats.length / 2);
        if (!length) return;
        const compact = length > 5;
        const nameSize = compact ? 27 : 30;
        const valueSize = compact ? 31 : 36;
        const splitSize = compact ? 16 : 19;
        const rows = Array.from({ length }, (_, index) => [card.stats[index], card.stats[index + length]]);
        const rowHeights = rows.map(row => (compact ? 35 : 49) + (row.some(stat => stat?.split) ? 16 : 0));
        const extra = Math.min(28, (h - 78 - rowHeights.reduce((sum, rowHeight) => sum + rowHeight, 0)) / length);
        const span = (w - 48) / 2;
        let top = y + 64;
        line(x + w / 2, top, x + w / 2, y + h - 14);
        rows.forEach((row, index) => {
            const rowHeight = rowHeights[index] + extra;
            const middle = top + rowHeight / 2;
            if (index) line(x + 24, top, x + w - 24);
            row.forEach((stat, column) => {
                if (!stat) return;
                const left = x + 24 + column * span + (column ? 12 : 0);
                const end = x + 24 + (column + 1) * span - (column ? 0 : 12);
                const baseline = stat.split ? middle + 1 : middle + 11;
                image(stat.image, left, middle - 15, 30, 30);
                text(stat.label, left + 40, middle + 9, {
                    size: nameSize, max: end - left - 174, fill: stat.highlighted ? accent : colors.muted,
                });
                text(stat.number, end, baseline, {
                    size: valueSize, weight: 700, align: 'right', max: 130, fill: stat.highlighted ? accent : colors.ink,
                });
                if (stat.split) text(stat.split, end, baseline + splitSize + 1, {
                    size: splitSize, align: 'right', fill: colors.muted, max: 155,
                });
            });
            top += rowHeight;
        });
    }

    function artifactSetBadge(set, x, y, maxWidth, { height = 42, centered = false } = {}) {
        const iconSize = height - 6;
        const countOffset = iconSize + 8;
        const nameOffset = countOffset + 28;
        const baseline = y + height / 2 + 6;
        font(18, 650);
        const nameWidth = Math.min(maxWidth - nameOffset - 10, Math.ceil(ctx.measureText(set.name).width));
        const badgeWidth = nameWidth + nameOffset + 10;
        const left = centered ? x + (maxWidth - badgeWidth) / 2 : x;
        panel(left, y, badgeWidth, height, colors.panel, 9);
        image(set.image, left + 5, y + 3, iconSize, iconSize);
        text(`×${set.pieces}`, left + countOffset, baseline, { size: 17, weight: 750, fill: colors.gold, max: 25 });
        text(set.name, left + nameOffset, baseline, { size: 18, weight: 650, max: nameWidth });
        return badgeWidth;
    }

    function noArtifactSets(x, y, w, centered = false) {
        font(17);
        const span = Math.min(w, ctx.measureText(copy.noSet).width);
        const left = centered ? x + (w - span) / 2 : x;
        skyLabelPlate(left - 8, y - 24, span + 16, 32);
        text(copy.noSet, left, y, { size: 17, fill: colors.muted, max: span });
    }

    function artifactHeading(x, y, w, inlineSets = true) {
        skyLabelPlate(x - 8, y - 28, 170, 37);
        if (card.totalCV) {
            font(16, 700);
            const cvWidth = Math.min(166, ctx.measureText(card.totalCV).width);
            skyLabelPlate(x + w - cvWidth - 8, y - 24, cvWidth + 16, 32);
        }
        text(copy.artifacts, x, y, { size: 28, weight: 700, max: 155 });
        text(card.totalCV, x + w, y, { size: 16, weight: 700, fill: accent, align: 'right', max: 166 });
        if (!inlineSets) return;

        const setX = x + 172;
        if (!card.sets.length) {
            noArtifactSets(setX, y, w - 354);
            return;
        }
        const gap = 8;
        const max = (w - 354 - (card.sets.length - 1) * gap) / card.sets.length;
        let left = setX;
        for (const set of card.sets) {
            left += artifactSetBadge(set, left, y - 29, max) + gap;
        }
    }

    function rolls(sub, x, y, w, size = 16, dotSize = 6) {
        font(size, 650);
        const valueWidth = ctx.measureText(sub.value).width;
        text(sub.value, x + w, y, { size, weight: 650, align: 'right' });
        text(sub.label, x, y, { size, fill: colors.muted, max: w - valueWidth - 8 });
        const total = Math.max(MIN_ARTIFACT_ROLL_DOTS, sub.count);
        for (let i = 0; i < total; i++) {
            ctx.save();
            ctx.globalAlpha = i < sub.count ? 1 : .23;
            panel(x + i * (dotSize + 4), y + 6, dotSize, dotSize, accent, 1.5, null);
            ctx.restore();
        }
    }

    function pieceLabel(artifact) {
        return artifact.name ? `${artifact.type} · +${artifact.level}` : artifact.type;
    }

    function pieceTitle(artifact, x, y, w, size) {
        return wrapped(artifact.name ?? copy.empty, x, y, w, { size, weight: 700 });
    }

    function pieceTile(artifact, x, y, w, h, compact = false) {
        panel(x, y, w, h, colors.panel, 15);
        panel(x + w - 104, y + 10, 93, 90, colors.tile, 12, null);
        image(artifact.image, x + w - 101, y + 11, 88, 88);
        text(pieceLabel(artifact), x + 16, y + 26, { size: 14, weight: 700, fill: colors.gold, max: w - 128 });
        pieceTitle(artifact, x + 16, y + 48, w - 122, compact ? 19 : 17);
        if (!artifact.name) return;
        text(artifact.set, x + 16, y + 96, { size: 14, fill: colors.muted, max: w - 124 });
        line(x + 16, y + 111, x + w - 16);
        text(`${artifact.main}  ${artifact.mainValue}`, x + 16, y + 139, { size: 20, weight: 700, max: w - 112 });
        text(`${artifact.cv} CV`, x + w - 16, y + 139, { size: 15, fill: accent, align: 'right' });
        const cols = compact ? 2 : 1;
        const span = (w - 32 - (cols - 1) * 15) / cols;
        artifact.substats.forEach((sub, i) => {
            rolls(sub, x + 16 + (i % cols) * (span + 15), y + 171 + Math.floor(i / cols) * 34, span);
        });
    }

    function equipmentRow(artifact, x, y, w, h) {
        panel(x, y, w, h, colors.panel, 14);
        const icon = 84;
        panel(x + 10, y + (h - icon) / 2, icon, icon, colors.tile, 11, null);
        image(artifact.image, x + 14, y + (h - icon) / 2 + 4, icon - 8, icon - 8);
        const nameX = x + icon + 23;
        const mainX = x + 422;
        const subsX = x + 577;
        text(pieceLabel(artifact), nameX, y + 25, { size: 14, weight: 700, fill: colors.gold });
        const nameHeight = pieceTitle(artifact, nameX, y + 51, mainX - nameX - 16, 19);
        if (!artifact.name) return;
        text(artifact.set, nameX, y + 53 + nameHeight, { size: 15, fill: colors.muted, max: mainX - nameX - 16 });
        text(artifact.main, mainX, y + 33, { size: 16, fill: colors.muted, max: subsX - mainX - 15 });
        text(artifact.mainValue, mainX, y + 65, { size: 26, weight: 700, max: subsX - mainX - 15 });
        text(artifact.cv, x + w - 17, y + 59, { size: 22, weight: 700, fill: accent, align: 'right' });
        artifact.substats.forEach((sub, i) => {
            rolls(sub, subsX + (i % 2) * 197, y + 30 + Math.floor(i / 2) * 48, 182);
        });
    }

    function centeredStack(x, y, w, rows) {
        const gap = 3;
        const height = rows.reduce((sum, row) => sum + row.size, (rows.length - 1) * gap);
        let top = y - height / 2;
        for (const { value, ...style } of rows) {
            text(value, x, top + style.size * .83, { ...style, align: 'center', max: w });
            top += style.size + gap;
        }
    }

    function portraitPiece(artifact, x, y, w, h) {
        panel(x, y, w, h, colors.panel, 14);
        const middle = y + h / 2;
        const icon = 83;
        panel(x + 13, middle - icon / 2, icon, icon, colors.tile, 10, null);
        image(artifact.image, x + 17, middle - icon / 2 + 4, icon - 8, icon - 8);
        const identityWidth = 285;
        const names = wrapLines(artifact.name ?? copy.empty, identityWidth, 28, 700);
        const identity = [
            { value: pieceLabel(artifact), size: 21, weight: 700, fill: colors.gold },
            ...names.map(value => ({ value, size: 28, weight: 700 })),
        ];
        if (artifact.name) identity.push({ value: artifact.set, size: 21, fill: colors.muted });
        centeredStack(x + 110 + identityWidth / 2, middle, identityWidth, identity);
        if (!artifact.name) return;

        const mainWidth = 164;
        const main = wrapLines(artifact.main, mainWidth, 23, 400)
            .map(value => ({ value, size: 23, fill: colors.muted }));
        main.push({ value: artifact.mainValue, size: 33, weight: 700 },
            { value: `${artifact.cv} CV`, size: 22, weight: 650, fill: accent });
        centeredStack(x + 416 + mainWidth / 2, middle, mainWidth, main);
        line(x + 404, y + 14, x + 404, y + h - 14);
        line(x + 588, y + 14, x + 588, y + h - 14);

        const subsX = x + 606;
        const gap = 16;
        const span = (w - 606 - 17 - gap) / 2;
        const rowCount = Math.ceil(artifact.substats.length / 2);
        if (rowCount > 1) line(subsX, middle + 1, x + w - 17);
        artifact.substats.forEach((sub, i) => {
            const baseline = middle + 4 + (Math.floor(i / 2) - (rowCount - 1) / 2) * 46;
            rolls(sub, subsX + (i % 2) * (span + gap), baseline, span, 24, 8);
        });
    }

    function artifactSummaryStrip(x, y, w, metrics, h = 42) {
        const tall = h > 42;
        const column = w / metrics.length;
        panel(x, y, w, h, colors.panel, 9);
        metrics.forEach(({ label, value }, i) => {
            const left = x + i * column;
            const center = left + column / 2;
            if (i) line(left, y + 7, left, y + h - 7);
            text(label, center, y + (tall ? 21 : 16), { size: tall ? 19 : 14, fill: colors.muted, align: 'center', max: column - 16 });
            text(value, center, y + h - 8, { size: tall ? 24 : 17, weight: 700, fill: accent, align: 'center', max: column - 16 });
        });
    }

    function horizontal() {
        hero(40, 32, 935, 548);
        stats(996, 32, 644, 548);
        const offset = artifactMetrics ? 17 : 0;
        artifactHeading(40, 633 - offset, 1600);
        card.artifacts.forEach((artifact, i) => pieceTile(artifact, 40 + i * 323, 658 - offset, 308, artifactMetrics ? 294 : 318));
    }

    function vertical() {
        portraitHero(36, 30, 1008, 610);
        portraitStats(36, 652, 1008, 416);
        artifactHeading(36, 1110, 1008);
        card.artifacts.forEach((artifact, i) => portraitPiece(artifact, 36, 1132 + i * 137, 1008, 128));
    }

    function equipment() {
        panel(40, 31, 1600, 170, colors.panel, 22);
        panel(56, 46, 137, 137, colors.tile, 15, null);
        characterArt(card.face, 56, 46, 137, 137, { radius: 15 });
        title(card.name, 218, 110, 357, 'left', 52);
        progress(219, 147, 357);
        weapon(590, 47, 336, 138);
        talents(939, 47, 336, 138);
        constellations(1288, 47, 336, 138, 3);
        stats(40, 222, 447, artifactMetrics ? 681 : 708);
        artifactHeading(508, 264, 1132);
        line(508, 283, 1640);
        skyLabelPlate(508, 289, 1132, 27);
        [[copy.piece, 525], [copy.main, 930], [copy.substats, 1085], ['CV', 1610]]
            .forEach(([label, x]) => text(label, x, 307, { size: 14, fill: colors.muted, weight: 650 }));
        const step = artifactMetrics ? 117 : 122;
        const rowHeight = artifactMetrics ? 110 : 114;
        card.artifacts.forEach((artifact, i) => equipmentRow(artifact, 508, 325 + i * step, 1132, rowHeight));
    }

    function square() {
        characterArt(card.hero, 268, 150, 824, 792, { bounds: card.heroBounds });
        stats(40, 50, 347, 585);
        weapon(973, 50, 347, 137);
        talents(973, 204, 347, 251, true);
        constellations(973, 471, 347, 100);
        title(card.name, 680, 101, 559, 'center', 64);
        progress(680, 134, 559, true);
        artifactHeading(40, 684, 1280, false);
        const pieceWidth = 420;
        const crownX = (width - pieceWidth) / 2;
        const crownY = 979;
        const badgeHeight = 29;
        const badgeGap = 5;
        const badgeBottom = crownY - 10;
        if (card.sets.length) {
            const top = badgeBottom + badgeGap - card.sets.length * (badgeHeight + badgeGap);
            card.sets.forEach((set, i) => artifactSetBadge(set, crownX, top + i * (badgeHeight + badgeGap), pieceWidth,
                { height: badgeHeight, centered: true }));
        } else {
            noArtifactSets(crownX, badgeBottom - 9, pieceWidth, true);
        }
        [0, 5, 2, 3, 4].forEach((cell, i) => {
            const x = 40 + (cell % 3) * (pieceWidth + 10);
            const y = cell < 3 ? 706 : crownY;
            pieceTile(card.artifacts[i], x, y, pieceWidth, 253, true);
        });
    }

    background();
    ({ horizontal, vertical, equipment, square })[layout]();
    if (artifactMetrics) {
        const stripHeight = layout === 'vertical' ? 54 : 42;
        artifactSummaryStrip(40, height - 48 - stripHeight, xRight - 40, artifactMetrics, stripHeight);
    }
    line(40, height - 42, xRight);
    text('RESHAPE', 40, height - 21, { size: 13, weight: 700, fill: colors.muted });
    const frame = ornamentedFrame(card.frame, width, height, colors.ink);
    if (frame) {
        ctx.drawImage(frame, 0, 0);
        ctx.drawImage(frame, 0, 0);
    }
    return artArea;
}
