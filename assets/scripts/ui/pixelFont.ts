import { resources, TTFFont } from 'cc';

/** Fusion Pixel 12px (OFL) subset to the game's characters by `tools/subset_font.py`; crisp at multiples of 12. */
const PIXEL_FONT_PATH = 'fonts/pixel';

export function loadPixelFont(): Promise<TTFFont> {
    return new Promise((resolve, reject) => {
        resources.load(PIXEL_FONT_PATH, TTFFont, (error, font) => {
            if (error) {
                reject(new Error(`Failed to load pixel font "${PIXEL_FONT_PATH}": ${error.message}`));
                return;
            }
            resolve(font);
        });
    });
}
