const TAU = 2 * Math.PI;
const FADE_IN_SECONDS = .4;
const FADE_OUT_SECONDS = 1.2;
const ENTRY_SCALE = .8;
const EXIT_SCALE = .6;
const randomBetween = (from, to) => from + Math.random() * (to - from);

function renewGroup(group, time) {
    const { gutter, width, height } = group.viewport;
    const count = 1 + Math.floor(Math.random() * 4);
    const maxSize = Math.min(188, height * .26);
    group.startedAt = time;
    group.duration = randomBetween(7.5, 12.5);
    group.phase = randomBetween(0, TAU);
    group.tilt = randomBetween(-.78, .78);
    group.size = maxSize * randomBetween(.23, 1);
    group.span = group.size * randomBetween(.73, 1);
    // Favor the exposed margins while allowing groups to form anywhere in the viewport.
    const start = Math.random() < .5 ? 0 : width - gutter;
    group.x = Math.random() < .28 ? randomBetween(0, width) : randomBetween(start, start + gutter);
    group.y = randomBetween(0, height);

    const brightest = Math.floor(Math.random() * count);
    const nodeScale = .77 + .31 * group.size / maxSize;
    group.nodes = Array.from({ length: count }, (_, index) => ({
        x: count === 1 ? 0 : group.span * (index / (count - 1) - .5),
        y: count === 1 ? 0 : group.span * randomBetween(-.32, .32),
        radius: nodeScale * (index === brightest ? randomBetween(2.7, 3.5) : randomBetween(1.6, 2.6)),
        phase: randomBetween(0, TAU),
        speed: randomBetween(.45, .92),
        sparkle: index === brightest && Math.random() < .6,
    }));
}

export function createConstellations(gutter, width, height, time) {
    if (gutter < 12 || height < 100) return [];
    const viewport = { gutter, width, height };
    const capacity = Math.min(16, 3 + Math.round(2 * gutter * height / 112_000));
    return Array.from({ length: capacity }, () => {
        const group = { viewport };
        renewGroup(group, time + randomBetween(0, 1.4));
        return group;
    });
}

function isBehindPillar(group) {
    const { gutter, width } = group.viewport;
    // Allow for rotation, node drift and halos before treating a group as fully covered.
    const reach = group.size + 24;
    return group.x - reach >= gutter && group.x + reach <= width - gutter;
}

function groupPositions(group, time) {
    const driftX = group.x + group.size * .13 * Math.sin(group.phase + time * .51);
    const driftY = group.y + group.size * .2 * Math.cos(group.phase + time * .39);
    const tilt = group.tilt + .27 * Math.sin(group.phase + time * .59);
    const cosine = Math.cos(tilt);
    const sine = Math.sin(tilt);

    return group.nodes.map(node => {
        const phase = node.phase + time * node.speed;
        const x = node.x + group.size * .12 * Math.sin(phase);
        const y = node.y + group.size * .16 * Math.cos(phase * .83);
        return {
            x: driftX + x * cosine - y * sine,
            y: driftY + x * sine + y * cosine,
            radius: node.radius,
            sparkle: node.sparkle,
            brightness: .78 + .22 * Math.sin(phase) ** 2,
        };
    });
}

function drawConnections(context, points, { line, glow }, opacity) {
    context.beginPath();
    context.moveTo(points[0].x, points[0].y);
    for (const { x, y } of points.slice(1)) context.lineTo(x, y);
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.strokeStyle = glow;
    context.lineWidth = 4;
    context.globalAlpha = opacity * .21;
    context.stroke();
    context.strokeStyle = line;
    context.lineWidth = 1.2;
    context.globalAlpha = opacity * .78;
    context.stroke();
}

function drawNode(context, point, { core, glow, line }, opacity) {
    const { x, y, radius, sparkle, brightness } = point;
    const reach = radius * 4.8;
    const halo = context.createRadialGradient(x, y, 0, x, y, reach);
    halo.addColorStop(0, glow);
    halo.addColorStop(.38, glow + '66');
    halo.addColorStop(1, glow + '00');
    context.globalAlpha = opacity * brightness * .66;
    context.fillStyle = halo;
    context.fillRect(x - reach, y - reach, reach * 2, reach * 2);

    context.fillStyle = core;
    context.globalAlpha = opacity * brightness;
    if (sparkle) {
        context.font = `${radius * 5.1}px "Segoe UI Symbol", system-ui, sans-serif`;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        if (line !== core) {
            context.strokeStyle = line;
            context.lineWidth = .85;
            context.strokeText('✦', x, y);
        }
        context.fillText('✦', x, y);
        return;
    }

    context.beginPath();
    context.arc(x, y, radius, 0, TAU);
    context.fill();
    if (line !== core) {
        context.strokeStyle = line;
        context.lineWidth = .85;
        context.stroke();
    }
}

export function drawConstellations(context, groups, colors, time, moving) {
    for (const group of groups) {
        if (moving && time - group.startedAt >= group.duration) {
            renewGroup(group, time + randomBetween(.35, 2.9));
        }
        const age = time - group.startedAt;
        const fade = Math.min(age / FADE_IN_SECONDS, (group.duration - age) / FADE_OUT_SECONDS);
        const visibility = moving ? Math.max(0, Math.min(1, fade)) : .88;
        if (!visibility || isBehindPillar(group)) continue;

        const opacity = visibility * visibility * (3 - 2 * visibility);
        const points = groupPositions(group, time);
        const minScale = age < FADE_IN_SECONDS ? ENTRY_SCALE : EXIT_SCALE;
        const scale = moving ? minScale + (1 - minScale) * opacity : 1;

        context.save();
        if (scale !== 1) {
            const centerX = points.reduce((sum, point) => sum + point.x, 0) / points.length;
            const centerY = points.reduce((sum, point) => sum + point.y, 0) / points.length;
            context.translate(centerX, centerY);
            context.scale(scale, scale);
            context.translate(-centerX, -centerY);
        }
        if (points.length > 1) drawConnections(context, points, colors, opacity);
        for (const point of points) drawNode(context, point, colors, opacity);
        context.restore();
    }
    context.globalAlpha = 1;
}
