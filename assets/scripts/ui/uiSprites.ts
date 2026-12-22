import { resources, SpriteFrame } from 'cc';
import { TileKind } from '../board/boardConfig';

/** Sprite names under `assets/resources/ui` (Kenney Pixel UI Pack, Tiny Dungeon and Tiny Town, CC0). */
export const UI_SPRITE_NAMES = [
    'bg_grass', 'tile', 'panel_board', 'panel_status', 'button', 'button_pressed', 'pawn',
    'icon_start', 'icon_truth', 'icon_dare', 'icon_luck', 'icon_trap', 'icon_random', 'icon_shop', 'icon_star',
] as const;

export type UiSpriteName = typeof UI_SPRITE_NAMES[number];

export type UiSprites = Readonly<Record<UiSpriteName, SpriteFrame>>;

export const TILE_ICON_SPRITES: Readonly<Record<TileKind, UiSpriteName>> = {
    start: 'icon_start',
    truth: 'icon_truth',
    dare: 'icon_dare',
    luck: 'icon_luck',
    trap: 'icon_trap',
    random: 'icon_random',
    shop: 'icon_shop',
    star: 'icon_star',
};

export function loadUiSprites(): Promise<UiSprites> {
    const paths = UI_SPRITE_NAMES.map((name) => `ui/${name}/spriteFrame`);
    return new Promise((resolve, reject) => {
        resources.load(paths, SpriteFrame, (error, frames) => {
            if (error) {
                reject(new Error(`Failed to load UI sprites ${JSON.stringify(paths)}: ${error.message}`));
                return;
            }
            const sprites = UI_SPRITE_NAMES.reduce((acc, name, index) => {
                acc[name] = frames[index];
                return acc;
            }, {} as Record<UiSpriteName, SpriteFrame>);
            resolve(sprites);
        });
    });
}
