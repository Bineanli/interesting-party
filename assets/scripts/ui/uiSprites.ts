import { resources, SpriteFrame } from 'cc';

/** Sprite names under `assets/resources/ui` (Kenney UI Pack and Board Game Pack, CC0). */
export const UI_SPRITE_NAMES = [
    'tile', 'button_blue',
    'dice1', 'dice2', 'dice3', 'dice4', 'dice5', 'dice6',
    'pawn_red', 'pawn_blue', 'pawn_green', 'pawn_purple',
] as const;

export type UiSpriteName = typeof UI_SPRITE_NAMES[number];

export type UiSprites = Readonly<Record<UiSpriteName, SpriteFrame>>;

export const DICE_FACE_SPRITES: readonly UiSpriteName[] = ['dice1', 'dice2', 'dice3', 'dice4', 'dice5', 'dice6'];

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
