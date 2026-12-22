export interface GridPoint {
    readonly x: number;
    readonly y: number;
}

/**
 * Positions of the tiles on the outer ring of a square grid, clockwise from the bottom-left corner.
 * Coordinates are relative to the grid center; a grid with `side` cells per edge yields 4 * side - 4 tiles.
 */
export function computeRingPositions(side: number, tileSize: number, gap: number): GridPoint[] {
    if (!Number.isInteger(side) || side < 2) {
        throw new RangeError(`Ring grid side must be an integer >= 2, got ${side}`);
    }
    const last = side - 1;
    const cells: Array<[number, number]> = [];
    for (let col = 0; col <= last; col++) cells.push([col, 0]);
    for (let row = 1; row <= last; row++) cells.push([last, row]);
    for (let col = last - 1; col >= 0; col--) cells.push([col, last]);
    for (let row = last - 1; row >= 1; row--) cells.push([0, row]);

    const pitch = tileSize + gap;
    const offset = last / 2;
    return cells.map(([col, row]) => ({ x: (col - offset) * pitch, y: (row - offset) * pitch }));
}
