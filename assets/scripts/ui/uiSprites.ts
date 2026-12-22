import { resources, SpriteFrame } from 'cc';

/**
 * Sprite names under `assets/resources/ui`: Kenney Pixel UI Pack and Tiny Town (CC0), plus
 * hand-drawn 16px sheep, wolf, carrot, mud and heart in the same palette.
 */
export const UI_SPRITE_NAMES = [
    'bg_grass', 'panel_status', 'button', 'button_pressed', 'button_disabled',
    'path', 'bush', 'fence', 'exit', 'tree', 'pine', 'sheep', 'wolf', 'carrot', 'mud', 'heart',
    'trap', 'trap_closed',
] as const;

export type UiSpriteName = typeof UI_SPRITE_NAMES[number];

export type UiSprites = Readonly<Record<UiSpriteName, SpriteFrame>>;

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
