import { _decorator, Button, Color, Component, Label, Node, profiler, Quat, Sprite, SpriteFrame, Texture2D, TTFFont, tween, UITransform, Vec2, Vec3 } from 'cc';
import { BOARD_TILES, TILE_STYLES } from '../board/boardConfig';
import { computeRingPositions, GridPoint } from '../board/boardLayout';
import { rollDie } from '../board/dice';
import { DIE_TEXTURE_SIZE, faceUpOrientation, renderDie, tumbleOrientation } from '../board/diceRender';
import { loadPixelFont } from '../ui/pixelFont';
import { loadUiSprites, TILE_ICON_SPRITES, UiSprites } from '../ui/uiSprites';

const { ccclass } = _decorator;

const GRID_SIDE = 7;
const TILE_SIZE = 96;
const TILE_GAP = 4;
const BOARD_CENTER_Y = 40;
const BOARD_PADDING = 16;
const STEP_SECONDS = 0.2;
const ART_SCALE = 2;
const ICON_SIZE = 48;
const PAWN_SIZE = 64;
const PAWN_OFFSET_Y = 16;
const DICE_SCALE = 4;
const DICE_Y = 110;
const DICE_HOP = 56;
const DICE_ROLL_SECONDS = 0.9;
const DICE_MIN_SPIN = Math.PI * 4;
const TEXT_DARK = new Color(63, 38, 49);
const TEXT_LIGHT = Color.WHITE;

/** Builds the single-player pixel-art board, token and dice, and moves the token by dice rolls. */
@ccclass('GameManager')
export class GameManager extends Component {
    private sprites!: UiSprites;
    private font!: TTFFont;
    private positions: GridPoint[] = [];
    private token!: Node;
    private diceNode!: Node;
    private diceTexture!: Texture2D;
    private statusLabel!: Label;
    private tileIndex = 0;
    private moving = false;

    start(): void {
        profiler.hideStats();
        void this.init();
    }

    private async init(): Promise<void> {
        [this.sprites, this.font] = await Promise.all([loadUiSprites(), loadPixelFont()]);
        this.positions = computeRingPositions(GRID_SIDE, TILE_SIZE, TILE_GAP);
        if (this.positions.length !== BOARD_TILES.length) {
            throw new Error(`Board config has ${BOARD_TILES.length} tiles but a ${GRID_SIDE}x${GRID_SIDE} ring has ${this.positions.length}`);
        }

        const background = this.createChild(this.node, 'Background', Vec3.ZERO.clone());
        this.createArtSprite(background, this.sprites.bg_grass, 192, 336, 4);

        const title = this.createLabel(this.node, '趣味整蛊派对', 72, TEXT_LIGHT, new Vec3(0, 540, 0));
        title.enableShadow = true;
        title.shadowColor = TEXT_DARK;
        title.shadowOffset = new Vec2(6, -6);
        title.shadowBlur = 0;

        const board = this.createChild(this.node, 'Board', new Vec3(0, BOARD_CENTER_Y, 0));
        const boardSize = GRID_SIDE * TILE_SIZE + (GRID_SIDE - 1) * TILE_GAP + BOARD_PADDING * 2;
        this.createSlicedPanel(board, this.sprites.panel_board, boardSize, boardSize);

        BOARD_TILES.forEach((tile) => {
            const style = TILE_STYLES[tile.kind];
            const tileNode = this.createChild(board, `Tile${tile.index}`, this.toVec3(this.positions[tile.index], 0));
            const sprite = this.createArtSprite(tileNode, this.sprites.tile, TILE_SIZE / ART_SCALE, TILE_SIZE / ART_SCALE, ART_SCALE);
            sprite.color = new Color(style.color[0], style.color[1], style.color[2]);
            const icon = this.createChild(tileNode, 'Icon', new Vec3(0, 14, 0));
            this.createArtSprite(icon, this.sprites[TILE_ICON_SPRITES[tile.kind]], 16, 16, ICON_SIZE / 16);
            this.createLabel(tileNode, style.label, 24, TEXT_DARK, new Vec3(0, -28, 0));
        });

        this.token = this.createChild(board, 'Token', this.toVec3(this.positions[0], PAWN_OFFSET_Y));
        this.createArtSprite(this.token, this.sprites.pawn, 16, 16, PAWN_SIZE / 16);

        this.diceNode = this.createChild(board, 'Dice', new Vec3(0, DICE_Y, 0));
        this.diceTexture = this.createDiceTexture();
        const diceFrame = new SpriteFrame();
        diceFrame.texture = this.diceTexture;
        this.createArtSprite(this.diceNode, diceFrame, DIE_TEXTURE_SIZE, DIE_TEXTURE_SIZE, DICE_SCALE);
        this.diceNode.on(Node.EventType.TOUCH_END, this.onRollTapped, this);

        const buttonNode = this.createChild(board, 'RollButton', new Vec3(0, -110, 0));
        const buttonSprite = this.createSlicedPanel(buttonNode, this.sprites.button, 256, 80);
        const button = buttonNode.addComponent(Button);
        button.target = buttonSprite.node;
        button.transition = Button.Transition.SPRITE;
        button.normalSprite = this.sprites.button;
        button.hoverSprite = this.sprites.button;
        button.pressedSprite = this.sprites.button_pressed;
        this.createLabel(buttonNode, '掷骰子', 36, TEXT_DARK, new Vec3(0, 4, 0));
        buttonNode.on(Button.EventType.CLICK, this.onRollTapped, this);

        const statusPanel = this.createChild(this.node, 'StatusPanel', new Vec3(0, -430, 0));
        this.createSlicedPanel(statusPanel, this.sprites.panel_status, 600, 96);
        this.statusLabel = this.createLabel(statusPanel, '点击「掷骰子」开始', 24, TEXT_DARK, Vec3.ZERO.clone());
    }

    private onRollTapped(): void {
        if (this.moving) return;
        void this.playTurn();
    }

    private async playTurn(): Promise<void> {
        this.moving = true;
        const roll = rollDie(Math.random());
        await this.tumbleDice(roll);
        this.statusLabel.string = `掷出 ${roll} 点`;

        for (let step = 1; step <= roll; step++) {
            this.tileIndex = (this.tileIndex + 1) % BOARD_TILES.length;
            await this.hopTokenTo(this.positions[this.tileIndex]);
        }

        const tile = BOARD_TILES[this.tileIndex];
        this.statusLabel.string = `第 ${tile.index} 格：${TILE_STYLES[tile.kind].eventText}`;
        this.moving = false;
        console.log('[party] tile event', JSON.stringify({ roll, tileIndex: tile.index, kind: tile.kind }));
    }

    private tumbleDice(finalFace: number): Promise<void> {
        const rest = faceUpOrientation(finalFace, Math.floor(Math.random() * 4));
        const axis = Vec3.normalize(new Vec3(), new Vec3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5));
        const angle = DICE_MIN_SPIN + Math.random() * Math.PI * 2;
        const roll = { progress: 0 };
        const base = new Vec3(0, DICE_Y, 0);

        tween(this.diceNode)
            .to(DICE_ROLL_SECONDS * 0.35, { position: new Vec3(0, DICE_Y + DICE_HOP, 0) }, { easing: 'quadOut' })
            .to(DICE_ROLL_SECONDS * 0.65, { position: base }, { easing: 'bounceOut' })
            .start();

        return new Promise((resolve) => {
            tween(roll)
                .to(DICE_ROLL_SECONDS, { progress: 1 }, {
                    easing: 'cubicOut',
                    onUpdate: () => this.drawDice(tumbleOrientation(axis, angle, rest, roll.progress)),
                })
                .call(() => {
                    this.drawDice(rest);
                    resolve();
                })
                .start();
        });
    }

    private createDiceTexture(): Texture2D {
        const texture = new Texture2D();
        texture.reset({ width: DIE_TEXTURE_SIZE, height: DIE_TEXTURE_SIZE, format: Texture2D.PixelFormat.RGBA8888 });
        texture.setFilters(Texture2D.Filter.NEAREST, Texture2D.Filter.NEAREST);
        texture.uploadData(renderDie(faceUpOrientation(1, 0)));
        return texture;
    }

    private drawDice(orientation: Quat): void {
        this.diceTexture.uploadData(renderDie(orientation));
    }

    private hopTokenTo(point: GridPoint): Promise<void> {
        const target = this.toVec3(point, PAWN_OFFSET_Y);
        const apex = new Vec3((this.token.position.x + target.x) / 2, Math.max(this.token.position.y, target.y) + 24, 0);
        return new Promise((resolve) => {
            tween(this.token)
                .to(STEP_SECONDS / 2, { position: apex }, { easing: 'quadOut' })
                .to(STEP_SECONDS / 2, { position: target }, { easing: 'quadIn' })
                .call(() => resolve())
                .start();
        });
    }

    private createChild(parent: Node, name: string, position: Vec3): Node {
        const node = new Node(name);
        node.layer = this.node.layer;
        node.addComponent(UITransform);
        node.setPosition(position);
        parent.addChild(node);
        return node;
    }

    /**
     * Sprite on an `Art` child sized in source-art pixels and scaled up by an integer factor, so every
     * art pixel stays square while `parent` and its other children keep unit scale.
     */
    private createArtSprite(parent: Node, frame: SpriteFrame, artWidth: number, artHeight: number, scale: number): Sprite {
        const art = this.createChild(parent, 'Art', Vec3.ZERO.clone());
        art.setScale(scale, scale, 1);
        const sprite = art.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.spriteFrame = frame;
        art.getComponent(UITransform)!.setContentSize(artWidth, artHeight);
        parent.getComponent(UITransform)!.setContentSize(artWidth * scale, artHeight * scale);
        return sprite;
    }

    /** 9-sliced panel at `ART_SCALE`; the slice insets come from the sprite frame meta. */
    private createSlicedPanel(parent: Node, frame: SpriteFrame, width: number, height: number): Sprite {
        const sprite = this.createArtSprite(parent, frame, width / ART_SCALE, height / ART_SCALE, ART_SCALE);
        sprite.type = Sprite.Type.SLICED;
        return sprite;
    }

    private createLabel(parent: Node, text: string, fontSize: number, color: Color, position: Vec3): Label {
        const label = this.createChild(parent, 'Label', position).addComponent(Label);
        label.useSystemFont = false;
        label.font = this.font;
        label.string = text;
        label.fontSize = fontSize;
        label.lineHeight = fontSize;
        label.color = color;
        return label;
    }

    private toVec3(point: GridPoint, offsetY: number): Vec3 {
        return new Vec3(point.x, point.y + offsetY, 0);
    }
}
