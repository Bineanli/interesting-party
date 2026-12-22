import { AudioClip, resources } from 'cc';

/** Sound effect names under `assets/resources/audio`: Kenney audio packs (CC0) converted to mono mp3. */
export const SFX_NAMES = [
    'dice', 'click', 'step', 'carrot', 'mud', 'bush', 'choose', 'dash', 'trap_place', 'trap_snap', 'bite', 'win', 'lose',
] as const;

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
