import { Quat, Vec3 } from 'cc';

/**
 * Software-rendered pixel die: ray-marches a rotated rounded cube into a small RGBA buffer
 * (row 0 = top) that is shown with nearest filtering, so the die really tumbles in 3D
 * while staying pixel art. The cube has half extent 1 in local space with edges rounded by
 * `CORNER_RADIUS`, and its faces show +z=1, -z=6, +x=3, -x=4, +y=2, -y=5; the camera looks down -z.
 * Only the silhouette gets a dark outline; faces blend into each other through the shaded bevels.
 */

export const DIE_TEXTURE_SIZE = 40;

type Rgb = readonly [number, number, number];
type Axis = 0 | 1 | 2;
type PipLayout = readonly (readonly [number, number])[];

const CUBE_HALF_PIXELS = 12;
const CORNER_RADIUS = 0.28;
const PIP_RADIUS = 0.2;
const ONE_PIP_RADIUS = 0.28;
const SHADE_STEPS = 5;
const AMBIENT = 0.5;
const LIGHT_DIRECTION = Vec3.normalize(new Vec3(), new Vec3(-0.45, 0.6, 0.66));
const RAY_START_Z = 4;
const MARCH_STEPS = 48;
const HIT_EPSILON = 1e-3;
const MAX_RAY_LENGTH = 8;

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
    const covered = new Uint8Array(size * size);
    const inverse = Quat.invert(new Quat(), orientation);
    const localDirection = Vec3.transformQuat(new Vec3(), new Vec3(0, 0, -1), inverse);

    for (let row = 0; row < size; row++) {
        for (let col = 0; col < size; col++) {
            const worldOrigin = new Vec3(
                (col + 0.5 - size / 2) / CUBE_HALF_PIXELS,
                (size / 2 - row - 0.5) / CUBE_HALF_PIXELS,
                RAY_START_Z,
            );
            const point = marchRoundedCube(Vec3.transformQuat(new Vec3(), worldOrigin, inverse), localDirection);
            if (!point) continue;
            const [r, g, b] = shadePoint(point, orientation);
            const offset = (row * size + col) * 4;
            pixels[offset] = r;
            pixels[offset + 1] = g;
            pixels[offset + 2] = b;
            pixels[offset + 3] = 255;
            covered[row * size + col] = 1;
        }
    }
    return outlineSilhouette(pixels, covered, size);
}

/** Signed distance from (x, y, z) to the rounded cube. */
function roundedCubeDistance(x: number, y: number, z: number): number {
    const core = 1 - CORNER_RADIUS;
    const qx = Math.max(Math.abs(x) - core, 0);
    const qy = Math.max(Math.abs(y) - core, 0);
    const qz = Math.max(Math.abs(z) - core, 0);
    const inside = Math.min(Math.max(Math.abs(x) - core, Math.abs(y) - core, Math.abs(z) - core), 0);
    return Math.sqrt(qx * qx + qy * qy + qz * qz) + inside - CORNER_RADIUS;
}

function marchRoundedCube(origin: Vec3, direction: Vec3): Vec3 | null {
    let travelled = 0;
    for (let step = 0; step < MARCH_STEPS && travelled < MAX_RAY_LENGTH; step++) {
        const x = origin.x + direction.x * travelled;
        const y = origin.y + direction.y * travelled;
        const z = origin.z + direction.z * travelled;
        const distance = roundedCubeDistance(x, y, z);
        if (distance < HIT_EPSILON) return new Vec3(x, y, z);
        travelled += distance;
    }
    return null;
}

/** Outward normal of the rounded cube at a surface point. */
function roundedCubeNormal(point: Vec3): Vec3 {
    const core = 1 - CORNER_RADIUS;
    const offset = new Vec3(
        Math.sign(point.x) * Math.max(Math.abs(point.x) - core, 0),
        Math.sign(point.y) * Math.max(Math.abs(point.y) - core, 0),
        Math.sign(point.z) * Math.max(Math.abs(point.z) - core, 0),
    );
    return Vec3.normalize(new Vec3(), offset);
}

function shadePoint(point: Vec3, orientation: Quat): Rgb {
    const coords = [point.x, point.y, point.z];
    const axis = [0, 1, 2].reduce((best, index) => (Math.abs(coords[index]) > Math.abs(coords[best]) ? index : best), 0) as Axis;
    const [a, b] = coords.filter((_, index) => index !== axis);
    const face = FACE_VALUES[axis][coords[axis] > 0 ? 0 : 1];
    const pipRadius = face === 1 ? ONE_PIP_RADIUS : PIP_RADIUS;
    const onPip = PIP_LAYOUTS[face].some(([pa, pb]) => (a - pa) ** 2 + (b - pb) ** 2 < pipRadius ** 2);
    const base = onPip ? (face === 1 ? ONE_PIP_COLOR : PIP_COLOR) : BODY_COLOR;

    const worldNormal = Vec3.transformQuat(new Vec3(), roundedCubeNormal(point), orientation);
    const lambert = Math.max(0, Vec3.dot(worldNormal, LIGHT_DIRECTION));
    const light = AMBIENT + (1 - AMBIENT) * Math.ceil(lambert * SHADE_STEPS) / SHADE_STEPS;
    return [Math.round(base[0] * light), Math.round(base[1] * light), Math.round(base[2] * light)];
}

/** Paints covered pixels that border an uncovered pixel with the outline colour. */
function outlineSilhouette(pixels: Uint8Array, covered: Uint8Array, size: number): Uint8Array {
    const outlined = pixels.slice();
    const isCovered = (row: number, col: number): boolean =>
        row >= 0 && row < size && col >= 0 && col < size && covered[row * size + col] === 1;
    for (let row = 0; row < size; row++) {
        for (let col = 0; col < size; col++) {
            if (!isCovered(row, col)) continue;
            if (isCovered(row - 1, col) && isCovered(row + 1, col) && isCovered(row, col - 1) && isCovered(row, col + 1)) continue;
            const offset = (row * size + col) * 4;
            outlined[offset] = OUTLINE_COLOR[0];
            outlined[offset + 1] = OUTLINE_COLOR[1];
            outlined[offset + 2] = OUTLINE_COLOR[2];
        }
    }
    return outlined;
}
