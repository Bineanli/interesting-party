import { AudioClip, resources } from 'cc';

/**
 * Sound effect names under `assets/resources/audio`, converted to mono mp3: Kenney audio packs plus
 * OpenGameArt "Sheep Baa" (AntumDeluge) and the howl from "80 CC0 creature SFX" (rubberduck), all CC0.
 */
export const SFX_NAMES = [
    'dice', 'click', 'step', 'carrot', 'mud', 'bush', 'choose', 'dash', 'trap_place', 'trap_snap', 'bite', 'win', 'lose',
    'baa', 'howl',
] as const;

/** "Flowerbed Fields [Loop]" by Zane Little Music (OpenGameArt, CC0). */
const BACKGROUND_MUSIC_PATH = 'audio/bgm';

export type SfxName = typeof SFX_NAMES[number];

export type SfxClips = Readonly<Record<SfxName, AudioClip>>;

export function loadSfx(): Promise<SfxClips> {
    const paths = SFX_NAMES.map((name) => `audio/${name}`);
    return new Promise((resolve, reject) => {
        resources.load(paths, AudioClip, (error, clips) => {
            if (error) {
                reject(new Error(`Failed to load sound effects ${JSON.stringify(paths)}: ${error.message}`));
                return;
            }
            const sfx = SFX_NAMES.reduce((acc, name, index) => {
                acc[name] = clips[index];
                return acc;
            }, {} as Record<SfxName, AudioClip>);
            resolve(sfx);
        });
    });
}

export function loadBackgroundMusic(): Promise<AudioClip> {
    return new Promise((resolve, reject) => {
        resources.load(BACKGROUND_MUSIC_PATH, AudioClip, (error, clip) => {
            if (error) {
                reject(new Error(`Failed to load background music "${BACKGROUND_MUSIC_PATH}": ${error.message}`));
                return;
            }
            resolve(clip);
        });
    });
}
