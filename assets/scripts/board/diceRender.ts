import { Quat, Vec3 } from 'cc';

/**
 * Software-rendered pixel die: ray-casts a rotated cube into a small RGBA buffer
 * (row 0 = top) that is shown with nearest filtering, so the die really tumbles in 3D
 * while staying pixel art. The cube has half extent 1 in local space and its faces show
 * +z=1, -z=6, +x=3, -x=4, +y=2, -y=5; the camera looks down -z.
 */

export const DIE_TEXTURE_SIZE = 40;

type Rgb = readonly [number, number, number];
type Axis = 0 | 1 | 2;
type PipLayout = readonly (readonly [number, number])[];

interface CubeHit {
    readonly axis: Axis;
    readonly sign: 1 | -1;
    readonly point: Vec3;
}

const CUBE_HALF_PIXELS = 12;
const EDGE_LIMIT = 0.84;
const PIP_RADIUS = 0.22;
const ONE_PIP_RADIUS = 0.3;
const SHADE_STEPS = 3;
const AMBIENT = 0.55;
const LIGHT_DIRECTION = Vec3.normalize(new Vec3(), new Vec3(-0.45, 0.6, 0.66));
const RAY_START_Z = 4;

const BODY_COLOR: Rgb = [250, 246, 236];
const OUTLINE_COLOR: Rgb = [63, 38, 49];
const PIP_COLOR: Rgb = [63, 38, 49];
const ONE_PIP_COLOR: Rgb = [214, 52, 52];

/** Face values indexed by axis, then [positive side, negative side]. */
const FACE_VALUES: readonly (readonly [number, number])[] = [[3, 4], [2, 5], [1, 6]];

const PIP_LAYOUTS: Readonly<Record<number, PipLayout>> = {
    1: [[0, 0]],
    2: [[-0.5, -0.5], [0.5, 0.5]],
    3: [[-0.5, -0.5], [0, 0], [0.5, 0.5]],
    4: [[-0.5, -0.5], [-0.5, 0.5], [0.5, -0.5], [0.5, 0.5]],
    5: [[-0.5, -0.5], [-0.5, 0.5], [0, 0], [0.5, -0.5], [0.5, 0.5]],
    6: [[-0.5, -0.5], [-0.5, 0], [-0.5, 0.5], [0.5, -0.5], [0.5, 0], [0.5, 0.5]],
};

/** Rotations that turn each face value toward the camera (+z). */
const FACE_UP_ROTATIONS: Readonly<Record<number, Quat>> = {
    1: new Quat(),
    2: Quat.fromAxisAngle(new Quat(), Vec3.UNIT_X, Math.PI / 2),
    3: Quat.fromAxisAngle(new Quat(), Vec3.UNIT_Y, -Math.PI / 2),
    4: Quat.fromAxisAngle(new Quat(), Vec3.UNIT_Y, Math.PI / 2),
    5: Quat.fromAxisAngle(new Quat(), Vec3.UNIT_X, -Math.PI / 2),
    6: Quat.fromAxisAngle(new Quat(), Vec3.UNIT_X, Math.PI),
};

/** Resting tilt that also shows the top and right faces, so the die reads as a cube. */
const REST_TILT = Quat.multiply(
    new Quat(),
    Quat.fromAxisAngle(new Quat(), Vec3.UNIT_X, 0.42),
    Quat.fromAxisAngle(new Quat(), Vec3.UNIT_Y, -0.52),
);

/** Resting orientation showing `face` toward the camera, spun by `quarterTurns` * 90° in the screen plane. */
export function faceUpOrientation(face: number, quarterTurns: number): Quat {
    const faceRotation = FACE_UP_ROTATIONS[face];
    if (!faceRotation) {
        throw new RangeError(`Die face must be an integer in 1..6, got ${face}`);
    }
    const spin = Quat.fromAxisAngle(new Quat(), Vec3.UNIT_Z, (quarterTurns * Math.PI) / 2);
    const spunFace = Quat.multiply(new Quat(), spin, faceRotation);
    return Quat.multiply(new Quat(), REST_TILT, spunFace);
}

/** Orientation during a roll: `progress` 0 is fully wound up around `axis` by `angle`, 1 is `rest`. */
export function tumbleOrientation(axis: Vec3, angle: number, rest: Quat, progress: number): Quat {
    const unwind = Quat.fromAxisAngle(new Quat(), axis, angle * (1 - progress));
    return Quat.multiply(new Quat(), unwind, rest);
}

/** Renders the die into a `DIE_TEXTURE_SIZE`² RGBA8888 buffer, row 0 at the top. */
export function renderDie(orientation: Quat): Uint8Array {
    const size = DIE_TEXTURE_SIZE;
    const pixels = new Uint8Array(size * size * 4);
    const inverse = Quat.invert(new Quat(), orientation);
    const localDirection = Vec3.transformQuat(new Vec3(), new Vec3(0, 0, -1), inverse);

    for (let row = 0; row < size; row++) {
        for (let col = 0; col < size; col++) {
            const worldOrigin = new Vec3(
                (col + 0.5 - size / 2) / CUBE_HALF_PIXELS,
                (size / 2 - row - 0.5) / CUBE_HALF_PIXELS,
                RAY_START_Z,
            );
            const hit = intersectUnitCube(Vec3.transformQuat(new Vec3(), worldOrigin, inverse), localDirection);
            if (!hit) continue;
            const [r, g, b] = shadeHit(hit, orientation);
            const offset = (row * size + col) * 4;
            pixels[offset] = r;
            pixels[offset + 1] = g;
            pixels[offset + 2] = b;
            pixels[offset + 3] = 255;
        }
    }
    return pixels;
}

function intersectUnitCube(origin: Vec3, direction: Vec3): CubeHit | null {
    const o = [origin.x, origin.y, origin.z];
    const d = [direction.x, direction.y, direction.z];
    let near = -Infinity;
    let far = Infinity;
    let nearAxis: Axis = 0;

    for (const axis of [0, 1, 2] as const) {
        if (Math.abs(d[axis]) < 1e-9) {
            if (Math.abs(o[axis]) > 1) return null;
            continue;
        }
        const t1 = (-1 - o[axis]) / d[axis];
        const t2 = (1 - o[axis]) / d[axis];
        const entry = Math.min(t1, t2);
        if (entry > near) {
            near = entry;
            nearAxis = axis;
        }
        far = Math.min(far, Math.max(t1, t2));
    }
    if (near > far || far < 0) return null;

    const point = Vec3.scaleAndAdd(new Vec3(), origin, direction, near);
    return { axis: nearAxis, sign: d[nearAxis] > 0 ? -1 : 1, point };
}

function shadeHit(hit: CubeHit, orientation: Quat): Rgb {
    const coords = [hit.point.x, hit.point.y, hit.point.z];
    const [a, b] = coords.filter((_, index) => index !== hit.axis);
    if (Math.max(Math.abs(a), Math.abs(b)) > EDGE_LIMIT) return OUTLINE_COLOR;

    const face = FACE_VALUES[hit.axis][hit.sign > 0 ? 0 : 1];
    const pipRadius = face === 1 ? ONE_PIP_RADIUS : PIP_RADIUS;
    const onPip = PIP_LAYOUTS[face].some(([pa, pb]) => (a - pa) ** 2 + (b - pb) ** 2 < pipRadius ** 2);
    const base = onPip ? (face === 1 ? ONE_PIP_COLOR : PIP_COLOR) : BODY_COLOR;

    const localNormal = new Vec3(hit.axis === 0 ? hit.sign : 0, hit.axis === 1 ? hit.sign : 0, hit.axis === 2 ? hit.sign : 0);
    const worldNormal = Vec3.transformQuat(new Vec3(), localNormal, orientation);
    const lambert = Math.max(0, Vec3.dot(worldNormal, LIGHT_DIRECTION));
    const light = AMBIENT + (1 - AMBIENT) * Math.ceil(lambert * SHADE_STEPS) / SHADE_STEPS;
    return [Math.round(base[0] * light), Math.round(base[1] * light), Math.round(base[2] * light)];
}
