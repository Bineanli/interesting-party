export type TileKind = 'start' | 'truth' | 'dare' | 'luck' | 'trap' | 'random' | 'shop' | 'star';

export interface TileConfig {
    readonly index: number;
    readonly kind: TileKind;
}

export interface TileStyle {
    readonly label: string;
    readonly color: readonly [number, number, number];
    readonly eventText: string;
}

/** Tile kinds in board order, starting from the bottom-left corner and going clockwise. */
const TILE_KIND_SEQUENCE: readonly TileKind[] = [
    'start', 'truth', 'luck', 'dare', 'random', 'star', 'trap',
    'truth', 'shop', 'dare', 'luck', 'random',
    'star', 'trap', 'truth', 'dare', 'shop', 'luck',
    'random', 'dare', 'star', 'truth', 'trap', 'shop',
];

export const BOARD_TILES: readonly TileConfig[] = TILE_KIND_SEQUENCE.map((kind, index) => ({ index, kind }));

export const TILE_STYLES: Readonly<Record<TileKind, TileStyle>> = {
    start: { label: '起点', color: [255, 214, 92], eventText: '回到起点，准备出发' },
    truth: { label: '真心话', color: [255, 138, 160], eventText: '抽一张真心话卡' },
    dare: { label: '大冒险', color: [255, 160, 90], eventText: '抽一张大冒险卡' },
    luck: { label: '好运', color: [120, 214, 140], eventText: '好运降临，获得金币' },
    trap: { label: '陷阱', color: [150, 140, 200], eventText: '踩中陷阱，暂停一回合' },
    random: { label: '随机', color: [110, 190, 240], eventText: '触发随机事件' },
    shop: { label: '商店', color: [240, 190, 120], eventText: '进入道具商店' },
    star: { label: '星星', color: [255, 230, 120], eventText: '获得一颗星星' },
};
