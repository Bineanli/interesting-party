/**
 * Pure rules of 回到羊圈: a sheep moves by dice along a grid of path cells toward the sheep
 * pen while an AI wolf chases it along the shortest wolf-passable route. Cells are indexed
 * row-major from the top-left; neighbours are the four orthogonal path cells.
 */

export type CellKind = 'blocked' | 'path' | 'bush' | 'carrot' | 'mud' | 'fence' | 'exit';
export type SkillKind = 'dash' | 'trap' | 'reroll';

export interface EscapeLevel {
    readonly width: number;
    readonly height: number;
    readonly cells: readonly CellKind[];
    readonly sheepStart: number;
    readonly wolfDen: number;
    readonly exit: number;
}

export interface LandingEffect {
    readonly bonusDelta: number;
    readonly hidden: boolean;
}

export const SHEEP_LIVES = 3;
export const WOLF_STEPS_PER_TURN = 4;
export const DASH_STEPS = 3;
export const CARROT_BONUS = 2;
export const MUD_PENALTY = 2;
export const FENCE_STEP_COST = 2;
/** Wolf turns lost after the turn in which it steps on a trap. */
export const TRAPPED_WOLF_TURNS = 1;
export const SKILL_USES: Readonly<Record<SkillKind, number>> = { dash: 1, trap: 1, reroll: 1 };

const CELL_LEGEND: Readonly<Record<string, CellKind>> = {
    '.': 'blocked', P: 'path', S: 'path', W: 'path', E: 'exit', B: 'bush', C: 'carrot', M: 'mud', F: 'fence',
};

export function parseLevel(rows: readonly string[]): EscapeLevel {
    const width = rows[0].length;
    if (rows.some((row) => row.length !== width)) {
        throw new Error(`Level rows must all have width ${width}: ${JSON.stringify(rows)}`);
    }
    const symbols = rows.join('');
    const cells = symbols.split('').map((symbol, index) => {
        const kind = CELL_LEGEND[symbol];
        if (!kind) throw new Error(`Unknown level symbol "${symbol}" at cell ${index}`);
        return kind;
    });
    const findSingle = (symbol: string): number => {
        const first = symbols.indexOf(symbol);
        if (first < 0 || symbols.indexOf(symbol, first + 1) >= 0) {
            throw new Error(`Level must contain exactly one "${symbol}"`);
        }
        return first;
    };
    return { width, height: rows.length, cells, sheepStart: findSingle('S'), wolfDen: findSingle('W'), exit: findSingle('E') };
}

export function neighbours(level: EscapeLevel, cell: number): number[] {
    const col = cell % level.width;
    const row = Math.floor(cell / level.width);
    const candidates = [
        row > 0 ? cell - level.width : -1,
        col < level.width - 1 ? cell + 1 : -1,
        row < level.height - 1 ? cell + level.width : -1,
        col > 0 ? cell - 1 : -1,
    ];
    return candidates.filter((next) => next >= 0 && level.cells[next] !== 'blocked');
}

export function stepCost(level: EscapeLevel, cell: number): number {
    return level.cells[cell] === 'fence' ? FENCE_STEP_COST : 1;
}

/**
 * Cells the sheep may step into next: never the wolf's cell or a cell costing more than the
 * remaining steps; it keeps going forward and only turns back at a dead end.
 */
export function sheepOptions(level: EscapeLevel, from: number, previous: number | null, stepsLeft: number, wolf: number): number[] {
    const reachable = neighbours(level, from).filter((next) => next !== wolf && stepCost(level, next) <= stepsLeft);
    const forward = reachable.filter((next) => next !== previous);
    return forward.length > 0 ? forward : reachable;
}

/** Shortest wolf-route distance from every cell to `target`; fences are impassable, unreachable cells are Infinity. */
export function wolfDistances(level: EscapeLevel, target: number): number[] {
    const distances = level.cells.map(() => Infinity);
    distances[target] = 0;
    const queue = [target];
    for (let head = 0; head < queue.length; head++) {
        const cell = queue[head];
        neighbours(level, cell)
            .filter((next) => level.cells[next] !== 'fence' && distances[next] === Infinity)
            .forEach((next) => {
                distances[next] = distances[cell] + 1;
                queue.push(next);
            });
    }
    return distances;
}

/**
 * Cells the wolf walks through this turn; it ignores the trap when choosing its route and
 * stops on the sheep's cell (a catch) or on the trap cell (caught in the trap).
 */
export function wolfPath(level: EscapeLevel, wolf: number, sheep: number, steps: number, trap: number | null): number[] {
    const distances = wolfDistances(level, sheep);
    const path: number[] = [];
    let current = wolf;
    for (let step = 0; step < steps && current !== sheep; step++) {
        const closer = neighbours(level, current).filter((next) => distances[next] < distances[current]);
        if (closer.length === 0) break;
        current = closer[0];
        path.push(current);
        if (current === trap) break;
    }
    return path;
}

/** Cells where the player may place the trap: open ground not occupied by the sheep or the wolf. */
export function trapOptions(level: EscapeLevel, sheep: number, wolf: number): number[] {
    return level.cells
        .map((kind, cell) => ({ kind, cell }))
        .filter(({ kind, cell }) => kind !== 'blocked' && kind !== 'fence' && kind !== 'exit' && cell !== sheep && cell !== wolf)
        .map(({ cell }) => cell);
}

export function moveSteps(roll: number, bonus: number): number {
    return Math.max(1, roll + bonus);
}

/** Effect of ending a move on `kind`; carrots are handled when stepped on, not here. */
export function landingEffect(kind: CellKind): LandingEffect {
    if (kind === 'mud') return { bonusDelta: -MUD_PENALTY, hidden: false };
    if (kind === 'bush') return { bonusDelta: 0, hidden: true };
    return { bonusDelta: 0, hidden: false };
}
