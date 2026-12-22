/** Maps a random value in [0, 1) to a die face in 1..6. */
export function rollDie(randomValue: number): number {
    if (!(randomValue >= 0 && randomValue < 1)) {
        throw new RangeError(`Random value must be in [0, 1), got ${randomValue}`);
    }
    return Math.floor(randomValue * 6) + 1;
}
