import { createConstellations, drawConstellations } from './constellations.js';
import { accountPreference, accountScope, onAccountEvent, updatePreference } from '../domain/account-store.js';

const FRAME_INTERVAL = 1000 / 30;
const BACKGROUND_STORAGE_KEY = 'artifactMinmaxingBackground';
let cloudMaskPromise;

export function getGuestBackground() {
    try { return localStorage.getItem(BACKGROUND_STORAGE_KEY); } catch { return null; }
}
const PARTICLE_EDGE_PADDING = 5;
const BAND_RISE = .72;
const SIMPLE_BAND_RISE = .64;
const PALETTE = ['--accent-lavender', '--text-main', '--primary-purple', '--text-muted'];
const TWINKLE_TIMING = {
    brief: { rest: [1.05, 4.8], rise: [.15, .6], hold: [.1, .68], fade: [.32, 1.35], peak: [.66, .96] },
    lingering: { rest: [.3, 1.7], rise: [.24, .85], hold: [.95, 2.7], fade: [.55, 1.7], peak: [.7, 1] },
    flare: { rest: [1.6, 6.4], rise: [.12, .52], hold: [.22, 1.26], fade: [.45, 1.8], peak: [.92, 1] },
};

const limit = value => Math.min(1, Math.max(0, value));
const mix = (from, to, weight) => from + (to - from) * weight;
const falloff = value => Math.exp(-(value ** 2));
const randomBetween = (from, to) => mix(from, to, Math.random());

function createParticles(width, height, left = 0, maxCount = 110) {
    const count = Math.min(maxCount, Math.round(width * height / 4200));
    return Array.from({ length: count }, () => {
        const depth = Math.random() ** 2;
        return {
            x: left + Math.random() * width,
            y: Math.random() * (height + 2 * PARTICLE_EDGE_PADDING),
            radius: .55 + 1.95 * depth,
            speed: 5 + 19 * depth + 7 * Math.random(),
            sway: 3 + 14 * Math.random(),
            phase: Math.random() * 2 * Math.PI,
            frequency: .45 + 1.25 * Math.random(),
            opacity: .2 + .34 * depth + .2 * Math.random(),
            color: Math.floor(Math.random() * PALETTE.length),
        };
    });
}

function drawParticles(context, particles, palette, width, height, elapsed) {
    context.clearRect(0, 0, width, height);
    const travel = height + 2 * PARTICLE_EDGE_PADDING;
    for (const particle of particles) {
        const x = particle.x + particle.sway * Math.sin(particle.phase + elapsed * .5 * particle.frequency);
        const rise = elapsed * particle.speed % travel;
        const y = (particle.y - rise + travel) % travel - PARTICLE_EDGE_PADDING;
        const opacity = particle.opacity * (.75 + .25 * Math.sin(particle.phase + elapsed * particle.frequency));
        context.fillStyle = palette[particle.color];
        if (particle.radius > 1.7) {
            context.globalAlpha = opacity * .19;
            context.beginPath();
            context.arc(x, y, particle.radius + 1.5, 0, 2 * Math.PI);
            context.fill();
        }
        context.globalAlpha = opacity;
        context.beginPath();
        context.arc(x, y, particle.radius, 0, 2 * Math.PI);
        context.fill();
    }
    context.globalAlpha = 1;
}

function createSimpleStars(gutter, width, height) {
    const perSide = Math.min(210, Math.round(gutter * height / 1300));
    return [0, width - gutter].flatMap(left => Array.from({ length: perSide }, () => {
        const x = left + Math.random() * gutter;
        const inBand = Math.random() < .85;
        const dust = inBand && Math.random() < .55;
        const glint = !dust && Math.random() < .09;
        const center = .5 + SIMPLE_BAND_RISE * (.5 - x / width);
        const spread = (Math.random() + Math.random() + Math.random() - 1.5) * .19;
        return {
            x,
            y: height * (inBand ? center + spread : Math.random()),
            radius: dust ? randomBetween(.35, .77) : .65 + Math.random() ** 2.5 * 1.05,
            glint,
            phase: randomBetween(0, 2 * Math.PI),
            frequency: randomBetween(.85, 3.45),
            opacity: dust ? randomBetween(.23, .52) : randomBetween(.48, .90),
            color: glint ? 0 : Math.floor(Math.random() * PALETTE.length),
        };
    }));
}

function bandCenter(x) {
    return .5 + BAND_RISE * (.5 - x) + .03 * Math.sin((x - .5) * 8);
}

function smoothstep(low, high, value) {
    const t = limit((value - low) / (high - low));
    return t * t * (3 - 2 * t);
}

function lattice(x, y) {
    let hash = Math.imul(x, 1597334677) ^ Math.imul(y, 3812015801);
    hash = Math.imul(hash ^ (hash >>> 16), 2246822519);
    return ((hash ^ (hash >>> 13)) >>> 0) / 4294967295;
}

function noise(x, y) {
    const left = Math.floor(x);
    const top = Math.floor(y);
    const dx = x - left;
    const dy = y - top;
    const sx = dx * dx * (3 - 2 * dx);
    const sy = dy * dy * (3 - 2 * dy);
    return mix(
        mix(lattice(left, top), lattice(left + 1, top), sx),
        mix(lattice(left, top + 1), lattice(left + 1, top + 1), sx),
        sy,
    );
}

function cloudNoise(x, y) {
    return .53 * noise(x, y)
        + .26 * noise(x * 2.1 + 17, y * 2.1)
        + .14 * noise(x * 4.3, y * 4.3 + 29)
        + .07 * noise(x * 8.7 + 5, y * 8.7);
}

function sampleGalaxy(x, y, aspect) {
    const offset = y - bandCenter(x);
    const skyX = x * aspect;
    // Warp isotropic sky coordinates before shaping the glow with the galactic plane.
    const cloudX = skyX * 7 + (noise(skyX * 3.1 + 8, y * 3.1) - .5) * 2.3;
    const cloudY = y * 7 + (noise(skyX * 3.1, y * 3.1 + 16) - .5) * 2.3;
    const clouds = cloudNoise(cloudX + 14, cloudY + 9);
    const knots = cloudNoise(cloudX * 1.65 + 37, cloudY * 1.65 - 12);
    const cloudLight = smoothstep(.22, .75, clouds);
    const knotLight = smoothstep(.33, .76, knots);

    // Break up the central dust lane so bright clouds appear on both sides and between pockets.
    const ridge = (noise(skyX * 5.4 + 3, 17.1) - .5) * .115;
    const laneTexture = cloudNoise(cloudX * 1.18 - 20, cloudY * 1.18 + 32);
    const laneWidth = .038 + .03 * smoothstep(.27, .73, knots);
    const dust = falloff((offset - ridge) / laneWidth) * smoothstep(.31, .66, laneTexture);
    const inner = falloff((offset + (clouds - .5) * .13) / mix(.092, .13, clouds));
    const outer = falloff(offset / .225);
    const light = outer * (.035 + cloudLight * .19)
        + inner * (.12 + cloudLight * .34 + knotLight * .25);
    return { light, dust, hue: smoothstep(.26, .79, .63 * knots + .37 * clouds) };
}

export function rgb(hex) {
    const color = Number.parseInt(hex.slice(1), 16);
    return [(color >> 16) & 255, (color >> 8) & 255, color & 255];
}

function readCloudMask(image, buffer) {
    const width = Math.min(768, image.naturalWidth);
    const height = Math.round(image.naturalHeight * width / image.naturalWidth);
    buffer.width = width;
    buffer.height = height;
    const context = buffer.getContext('2d');
    context.drawImage(image, 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    const values = new Uint8Array(width * height);
    for (let index = 0; index < values.length; index++) values[index] = data[index * 4];
    return { values, width, height };
}

export function loadTeyvatCloudMask() {
    if (!cloudMaskPromise) {
        const image = new Image();
        image.src = new URL('../../assets/milky-way-clouds.webp', import.meta.url).href;
        cloudMaskPromise = image.decode()
            .then(() => readCloudMask(image, document.createElement('canvas')))
            .catch(() => null);
    }
    return cloudMaskPromise;
}

function maskLight({ values, width, height }, x, y) {
    const col = limit(x) * (width - 1);
    const row = limit(y) * (height - 1);
    const left = Math.floor(col);
    const top = Math.floor(row);
    const right = Math.min(left + 1, width - 1);
    const bottom = Math.min(top + 1, height - 1);
    return mix(
        mix(values[top * width + left], values[top * width + right], col - left),
        mix(values[bottom * width + left], values[bottom * width + right], col - left),
        row - top,
    ) / 255;
}

function sampleCloudMask(mask, x, y) {
    const luminance = maskLight(mask, x, y);
    const banks = (maskLight(mask, x, y - .072) + maskLight(mask, x, y + .072)) / 2;
    const dust = smoothstep(.05, .25, banks - luminance)
        * smoothstep(.12, .35, banks) * falloff((y - bandCenter(x)) / .155);
    return {
        light: .92 * smoothstep(.025, .77, luminance),
        dust,
        hue: mix(.27, .85, smoothstep(.11, .67, luminance)),
    };
}

function drawNebula(context, buffer, { gutter, width, height }, colors, mask) {
    // Texture is drawn once for each viewport or theme, at a lower resolution than the stars.
    const detail = buffer.getContext('2d');
    const columns = Math.ceil(gutter / 3);
    const rows = Math.ceil(height / 3);
    buffer.width = columns;
    buffer.height = rows;
    const tile = detail.createImageData(columns, rows);
    const { accent, primary, shadow, highlight, pale } = colors;
    const aspect = width / height;

    for (const left of gutter === width ? [0] : [0, width - gutter]) {
        for (let row = 0; row < rows; row++) {
            const y = (row + .5) / rows;
            for (let col = 0; col < columns; col++) {
                const x = (left + (col + .5) * gutter / columns) / width;
                const { light, dust, hue } = mask ? sampleCloudMask(mask, x, y) : sampleGalaxy(x, y, aspect);
                const pixel = (row * columns + col) * 4;
                const reflectedLight = smoothstep(.23, .79, light);
                const highlightWeight = pale ? .35 + .55 * reflectedLight : .34 * reflectedLight;
                for (let channel = 0; channel < 3; channel++) {
                    const haze = mix(primary[channel], accent[channel], hue);
                    const core = mix(haze, highlight[channel], highlightWeight);
                    tile.data[pixel + channel] = mix(core, shadow[channel], dust * .94);
                }
                tile.data[pixel + 3] = 255 * limit(light * (1 - .34 * dust) + .29 * dust);
            }
        }
        detail.putImageData(tile, 0, 0);
        context.drawImage(buffer, left, 0, gutter, height);
    }
}

function createStars(gutter, width, height, { random = Math.random, animated = true } = {}) {
    const area = gutter * height;
    const grains = Math.min(8400, Math.round(area / 53));
    const foreground = Math.min(195, Math.round(area / 2350));
    const stars = [];
    const between = (from, to) => mix(from, to, random());

    for (const left of gutter === width ? [0] : [0, width - gutter]) {
        for (let index = 0; index < grains + foreground; index++) {
            const bright = index >= grains;
            const x = (left + random() * gutter) / width;
            const inBand = random() < (bright ? .73 : .91);
            const spread = (random() + random() + random() - 1.5) * .265;
            const y = inBand ? bandCenter(x) + spread : random();
            if (y < 0 || y > 1) continue;

            const { light, dust } = sampleGalaxy(x, y, width / height);
            const visible = (.29 + .67 * smoothstep(.04, .74, light)) * (1 - .64 * dust);
            if (!bright && random() > (inBand ? visible : .71)) continue;

            const glint = bright && random() < .075;
            stars.push({
                x: x * width,
                y: y * height,
                radius: bright
                    ? (glint ? between(1.22, 2) : .71 + random() ** 2.05 * .98)
                    : .34 + random() ** 1.7 * .56,
                glint,
                twinkle: bright && animated ? createTwinkle(glint) : null,
                opacity: bright
                    ? (glint ? 1 : between(.67, .94))
                    : between(.32, .77) * (1 - .26 * dust),
                color: glint || random() < .58 ? 1 : random() < .73 ? 0 : 3,
            });
        }
    }
    return stars;
}

function createTwinkle(glint) {
    const timing = glint ? TWINKLE_TIMING.flare
        : Math.random() < .34 ? TWINKLE_TIMING.lingering : TWINKLE_TIMING.brief;
    const floor = Math.random() < .28 ? 0 : randomBetween(.07, timing === TWINKLE_TIMING.lingering ? .42 : .28);
    const twinkle = { timing, floor, age: 0, pace: randomBetween(.72, 1.35) };
    resetTwinkle(twinkle);
    twinkle.age = randomBetween(0, twinkle.end);
    return twinkle;
}

function resetTwinkle(twinkle) {
    const { timing, pace } = twinkle;
    twinkle.riseAt = randomBetween(...timing.rest) * pace;
    twinkle.holdAt = twinkle.riseAt + randomBetween(...timing.rise) * pace;
    twinkle.fadeAt = twinkle.holdAt + randomBetween(...timing.hold) * pace;
    twinkle.end = twinkle.fadeAt + randomBetween(...timing.fade) * pace;
    twinkle.peak = randomBetween(...timing.peak);
}

function starBrightness(twinkle) {
    const { age, riseAt, holdAt, fadeAt, end, floor, peak } = twinkle;
    if (age < riseAt) return floor;
    if (age < holdAt) return mix(floor, peak, smoothstep(riseAt, holdAt, age));
    if (age < fadeAt) return peak;
    return mix(peak, floor, smoothstep(fadeAt, end, age));
}

function drawGlint(context, { x, y, radius }, opacity) {
    const arm = 2.8 + radius * 1.65;
    const core = .55;
    context.globalAlpha = opacity ** 2 * .68;
    context.beginPath();
    context.moveTo(x, y - arm);
    context.lineTo(x + core, y - core);
    context.lineTo(x + arm * .72, y);
    context.lineTo(x + core, y + core);
    context.lineTo(x, y + arm);
    context.lineTo(x - core, y + core);
    context.lineTo(x - arm * .72, y);
    context.lineTo(x - core, y - core);
    context.closePath();
    context.fill();
}

function drawStar(context, star, palette, opacity) {
    if (star.halo) {
        const { halo, reach } = star.halo;
        context.globalAlpha = opacity ** 2 * .65;
        context.fillStyle = halo;
        context.fillRect(star.x - reach, star.y - reach, reach * 2, reach * 2);
    }
    context.fillStyle = palette[star.color];
    if (star.glint) drawGlint(context, star, opacity);
    context.globalAlpha = opacity;
    context.beginPath();
    context.arc(star.x, star.y, star.radius, 0, 2 * Math.PI);
    context.fill();
}

function createStarHalo(context, star, color) {
    const { x, y, radius } = star;
    const reach = 5 + radius * 4.1;
    const channels = rgb(color).join(', ');
    const halo = context.createRadialGradient(x, y, 0, x, y, reach);
    halo.addColorStop(0, color);
    // Keep the glow's hue as it fades, including at zero alpha.
    halo.addColorStop(.42, `rgba(${channels}, 0.30)`);
    halo.addColorStop(1, `rgba(${channels}, 0)`);
    return { halo, reach };
}

function teyvatPalette({ background, panel, ink, muted, accent, primary }) {
    const base = rgb(background);
    const pale = .2126 * base[0] + .7152 * base[1] + .0722 * base[2] > 190;
    const accentRgb = rgb(accent);
    const primaryRgb = rgb(primary);
    const text = rgb(ink);
    const mutedRgb = rgb(muted);
    const tinted = accentRgb.map((value, channel) => Math.round(mix(value, mutedRgb[channel], .32)));
    return {
        stars: [accent, pale ? panel : ink, primary, pale ? `rgb(${tinted.join(', ')})` : muted],
        clouds: {
            accent: accentRgb,
            primary: primaryRgb,
            shadow: pale ? primaryRgb.map((value, channel) => mix(value, text[channel], .62)) : base,
            highlight: pale ? rgb(panel) : text,
            pale,
        },
    };
}

export function drawTeyvatBackground(context, width, height, colors, mask) {
    const gradient = context.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, colors.skyStart);
    gradient.addColorStop(.65, `color-mix(in srgb, ${colors.skyStart} 73%, ${colors.skyEnd})`);
    gradient.addColorStop(1, colors.skyEnd);
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);

    const { clouds, stars: palette } = teyvatPalette(colors);
    drawNebula(context, document.createElement('canvas'), { gutter: width, width, height }, clouds, mask);
    // Seed the still so switching themes or moving the portrait keeps the stars in the same places.
    let seed = 7259;
    const random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
    for (const star of createStars(width, width, height, { random, animated: false })) {
        if (star.glint) star.halo = createStarHalo(context, star, palette[star.color]);
        drawStar(context, star, palette, star.opacity);
    }
    context.globalAlpha = 1;
}

export function initPageAtmosphere() {
    const selector = document.getElementById('background-selector');
    const canvas = document.getElementById('background-particles');
    const sky = document.getElementById('background-nebula');
    const pillar = document.querySelector('.main-pillar');
    const context = canvas.getContext('2d');
    const skyContext = sky.getContext('2d');
    if (!context || !skyContext) return;

    const texture = document.createElement('canvas');
    const accountCanvas = document.getElementById('account-particles');
    const accountContext = accountCanvas?.getContext('2d');
    const motion = matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)');
    let background = 'particles';
    let particles = [];
    let accountParticles = [];
    let accountWidth = 0;
    let accountHeight = 0;
    let accountPalette;
    let simpleStars = [];
    let constellations = [];
    let constellationColors;
    let dust = [];
    let twinkling = [];
    let palette;
    let nebulaColors;
    let cloudMask;
    let cloudRequested = false;
    let width = 0;
    let height = 0;
    let gutter = 0;
    let elapsed = 0;
    let lastFrame = null;
    let frame = null;

    function paintStars() {
        context.clearRect(0, 0, width, height);
        for (const star of twinkling) {
            const opacity = star.opacity * (motion.matches ? starBrightness(star.twinkle) : .82);
            if (!opacity) continue;
            drawStar(context, star, palette, opacity);
        }
        context.globalAlpha = 1;
    }

    function paintSky() {
        if (!dust.length && !twinkling.length) return;
        skyContext.clearRect(0, 0, width, height);
        if (cloudMask !== undefined) {
            drawNebula(skyContext, texture, { gutter, width, height }, nebulaColors, cloudMask);
        }
        for (const star of dust) drawStar(skyContext, star, palette, star.opacity);
        for (const star of twinkling) {
            if (star.glint) star.halo = createStarHalo(context, star, palette[star.color]);
        }
        skyContext.globalAlpha = 1;
    }

    function paintSimpleBand() {
        if (!simpleStars.length) return;
        skyContext.clearRect(0, 0, width, height);
        // The gradient crosses the same diagonal along which the distant stars cluster.
        const slope = height * SIMPLE_BAND_RISE / width;
        const dy = height * .21 / Math.hypot(slope, 1);
        const dx = slope * dy;
        const glow = skyContext.createLinearGradient(width / 2 - dx, height / 2 - dy, width / 2 + dx, height / 2 + dy);
        glow.addColorStop(0, palette[0] + '00');
        glow.addColorStop(.42, palette[0]);
        glow.addColorStop(.58, palette[2]);
        glow.addColorStop(1, palette[2] + '00');
        skyContext.globalAlpha = .10;
        skyContext.fillStyle = glow;
        skyContext.fillRect(0, 0, gutter, height);
        skyContext.fillRect(width - gutter, 0, gutter, height);
        skyContext.globalAlpha = 1;
    }

    function paintConstellationSky() {
        context.clearRect(0, 0, width, height);
        for (const star of simpleStars) {
            const pulse = .5 + .5 * Math.sin(star.phase + elapsed * star.frequency);
            drawStar(context, star, palette, star.opacity * (.36 + .64 * pulse ** 2));
        }
        drawConstellations(context, constellations, constellationColors, elapsed, motion.matches);
    }

    function paintAccountParticles() {
        if (accountParticles.length) {
            drawParticles(accountContext, accountParticles, accountPalette, accountWidth, accountHeight, elapsed);
        }
    }

    function paintFrame() {
        if (background === 'teyvat') paintStars();
        else if (background === 'constellations') paintConstellationSky();
        else drawParticles(context, particles, palette, width, height, elapsed);
        paintAccountParticles();
    }

    function animate(now) {
        const delta = lastFrame === null ? FRAME_INTERVAL : now - lastFrame;
        if (delta >= FRAME_INTERVAL - 1) {
            const seconds = Math.min(delta, 100) / 1000;
            for (const { twinkle } of twinkling) {
                twinkle.age += seconds;
                if (twinkle.age >= twinkle.end) {
                    twinkle.age -= twinkle.end;
                    resetTwinkle(twinkle);
                }
            }
            elapsed += seconds;
            lastFrame = now;
            paintFrame();
        }
        frame = requestAnimationFrame(animate);
    }

    function syncMotion() {
        if (frame !== null) cancelAnimationFrame(frame);
        frame = null;
        lastFrame = null;
        if (motion.matches && !document.hidden && (twinkling.length || particles.length || simpleStars.length || constellations.length || accountParticles.length)) {
            frame = requestAnimationFrame(animate);
        }
        if (!motion.matches) paintFrame();
    }

    function updatePalette() {
        const style = getComputedStyle(canvas);
        const readColor = property => style.getPropertyValue(property).trim();
        palette = PALETTE.map(readColor);
        accountPalette = palette.slice();
        if (background === 'particles') {
            paintFrame();
            return;
        }
        paintAccountParticles();
        if (background === 'constellations') {
            const whiteConstellations = ['light', 'pastel'].includes(document.body.dataset.theme);
            constellationColors = whiteConstellations
                ? { core: '#ffffff', glow: '#ffffff' }
                : { core: palette[1], glow: palette[0] };
            paintSimpleBand();
            paintConstellationSky();
            return;
        }

        const appearance = teyvatPalette({
            background: readColor('--bg-color'), panel: readColor('--pillar-bg'),
            accent: palette[0], ink: palette[1], primary: palette[2], muted: palette[3],
        });
        palette = appearance.stars;
        nebulaColors = appearance.clouds;
        paintSky();
        paintStars();
    }

    function rebuildScene() {
        particles = background === 'particles'
            ? createParticles(gutter, height).concat(createParticles(gutter, height, width - gutter))
            : [];
        const stars = background === 'teyvat' ? createStars(gutter, width, height) : [];
        simpleStars = background === 'constellations' ? createSimpleStars(gutter, width, height) : [];
        constellations = background === 'constellations' ? createConstellations(gutter, width, height, elapsed) : [];
        dust = stars.filter(star => !star.twinkle);
        twinkling = stars.filter(star => star.twinkle);
        // Limit the backing buffer on high-resolution screens.
        const scale = Math.min(devicePixelRatio || 1, 1.5);
        const starCount = stars.length + simpleStars.length;
        for (const [layer, layerContext, hasContent] of [
            [canvas, context, particles.length || starCount || constellations.length],
            [sky, skyContext, starCount],
        ]) {
            layer.width = hasContent ? Math.round(width * scale) : 1;
            layer.height = hasContent ? Math.round(height * scale) : 1;
            layerContext.setTransform(scale, 0, 0, scale, 0, 0);
        }
        updatePalette();
        syncMotion();
    }

    function resize(force = false) {
        const nextWidth = canvas.clientWidth;
        const nextHeight = canvas.clientHeight;
        const nextGutter = Math.max(0, (nextWidth - pillar.offsetWidth) / 2);
        if (!force && nextWidth === width && nextHeight === height && nextGutter === gutter) return;
        width = nextWidth;
        height = nextHeight;
        gutter = nextGutter;
        rebuildScene();
    }

    function resizeAccountParticles() {
        const nextWidth = accountCanvas.clientWidth;
        const nextHeight = accountCanvas.clientHeight;
        if (nextWidth === accountWidth && nextHeight === accountHeight) return;
        accountWidth = nextWidth;
        accountHeight = nextHeight;
        accountParticles = createParticles(accountWidth, accountHeight, 0, 64);
        const scale = Math.min(devicePixelRatio || 1, 1.5);
        accountCanvas.width = accountParticles.length ? Math.round(accountWidth * scale) : 1;
        accountCanvas.height = accountParticles.length ? Math.round(accountHeight * scale) : 1;
        accountContext.setTransform(scale, 0, 0, scale, 0, 0);
        paintAccountParticles();
        syncMotion();
    }

    function loadClouds() {
        if (cloudRequested) return;
        cloudRequested = true;
        void loadTeyvatCloudMask().then(mask => {
            cloudMask = mask;
            if (background === 'teyvat') paintSky();
        });
    }

    function applyBackground() {
        background = selector.value;
        sky.hidden = background === 'particles';
        if (background === 'teyvat') loadClouds();
        resize(true);
    }

    function syncBackground() {
        selector.value = accountPreference('background', getGuestBackground(), 'particles') ?? 'particles';
        if (!selector.value) selector.value = 'particles';
        applyBackground();
    }
    syncBackground();
    onAccountEvent('scope', syncBackground);
    selector.addEventListener('change', () => {
        applyBackground();
        if (accountScope()) {
            void updatePreference('background', selector.value);
            return;
        }
        try {
            localStorage.setItem(BACKGROUND_STORAGE_KEY, selector.value);
        } catch {
            // Keep the selected background for this page.
        }
    });
    new ResizeObserver(() => resize()).observe(canvas);
    if (accountContext) new ResizeObserver(resizeAccountParticles).observe(accountCanvas);
    new MutationObserver(updatePalette).observe(document.body, { attributeFilter: ['data-theme'] });
    motion.addEventListener('change', syncMotion);
    document.addEventListener('visibilitychange', syncMotion);
}
