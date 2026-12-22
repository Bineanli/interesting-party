import { _decorator, Color, Component, Graphics, Label, Node, Sprite, SpriteFrame, tween, UITransform, Vec3 } from 'cc';
import { BOARD_TILES, TILE_STYLES } from '../board/boardConfig';
import { computeRingPositions, GridPoint } from '../board/boardLayout';
import { rollDie } from '../board/dice';
import { DICE_FACE_SPRITES, loadUiSprites, UiSprites } from '../ui/uiSprites';

const { ccclass } = _decorator;

const GRID_SIDE = 7;
const TILE_SIZE = 94;
const TILE_GAP = 6;
const BOARD_CENTER_Y = 40;
const STEP_SECONDS = 0.2;
const DICE_SIZE = 132;
const PAWN_SIZE = 64;
const PAWN_OFFSET_Y = 14;
const DICE_SPIN_FRAMES = 8;
const DICE_SPIN_SECONDS = 0.06;
const TEXT_DARK = new Color(74, 46, 26);
const TEXT_LIGHT = Color.WHITE;

/** Builds the single-player board, token and dice, and moves the token by dice rolls. */
@ccclass('GameManager')
export class GameManager extends Component {
    private sprites!: UiSprites;
    private positions: GridPoint[] = [];
    private token!: Node;
    private dice!: Sprite;
    private statusLabel!: Label;
    private tileIndex = 0;
    private moving = false;

    start(): void {
        void this.init();
    }

    private async init(): Promise<void> {
        this.sprites = await loadUiSprites();
        this.positions = computeRingPositions(GRID_SIDE, TILE_SIZE, TILE_GAP);
        if (this.positions.length !== BOARD_TILES.length) {
            throw new Error(`Board config has ${BOARD_TILES.length} tiles but a ${GRID_SIDE}x${GRID_SIDE} ring has ${this.positions.length}`);
        }

        const title = this.createLabel(this.node, '趣味整蛊派对', 64, TEXT_LIGHT, new Vec3(0, 540, 0));
        title.isBold = true;
        title.enableOutline = true;
        title.outlineColor = new Color(196, 92, 40);
        title.outlineWidth = 5;

        const board = this.createChild(this.node, 'Board', new Vec3(0, BOARD_CENTER_Y, 0));
        const boardSize = GRID_SIDE * (TILE_SIZE + TILE_GAP) + 28;
        this.drawRoundRect(board, boardSize, boardSize, 36, new Color(255, 255, 255, 150));

        BOARD_TILES.forEach((tile) => {
            const style = TILE_STYLES[tile.kind];
            const tileNode = this.createChild(board, `Tile${tile.index}`, this.toVec3(this.positions[tile.index], 0));
            const sprite = this.createSprite(tileNode, this.sprites.tile, TILE_SIZE, TILE_SIZE);
            sprite.color = new Color(style.color[0], style.color[1], style.color[2]);
            const name = this.createLabel(tileNode, style.label, 22, TEXT_DARK, new Vec3(0, 8, 0));
            name.isBold = true;
            this.createLabel(tileNode, String(tile.index), 16, new Color(74, 46, 26, 150), new Vec3(0, -26, 0));
        });

        this.token = this.createChild(board, 'Token', this.toVec3(this.positions[0], PAWN_OFFSET_Y));
        this.createSprite(this.token, this.sprites.pawn_red, PAWN_SIZE, PAWN_SIZE);

        const diceNode = this.createChild(board, 'Dice', new Vec3(0, 70, 0));
        this.dice = this.createSprite(diceNode, this.sprites.dice6, DICE_SIZE, DICE_SIZE);
        diceNode.on(Node.EventType.TOUCH_END, this.onRollTapped, this);

        const button = this.createChild(board, 'RollButton', new Vec3(0, -100, 0));
        this.createSprite(button, this.sprites.button_blue, 252, 84);
        const buttonText = this.createLabel(button, '掷骰子', 34, TEXT_LIGHT, new Vec3(0, 4, 0));
        buttonText.isBold = true;
        button.on(Node.EventType.TOUCH_END, this.onRollTapped, this);

        const statusPanel = this.createChild(this.node, 'StatusPanel', new Vec3(0, -384, 0));
        this.drawRoundRect(statusPanel, 560, 72, 36, new Color(255, 255, 255, 200));
        this.statusLabel = this.createLabel(statusPanel, '点击「掷骰子」开始', 30, TEXT_DARK, Vec3.ZERO.clone());
    }

    private onRollTapped(): void {
        if (this.moving) return;
        void this.playTurn();
    }

    private async playTurn(): Promise<void> {
        this.moving = true;
        const roll = rollDie(Math.random());
        await this.spinDice(roll);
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

    private spinDice(finalFace: number): Promise<void> {
        return new Promise((resolve) => {
            let sequence = tween(this.dice.node);
            for (let frame = 0; frame < DICE_SPIN_FRAMES; frame++) {
                sequence = sequence.call(() => this.showDiceFace(rollDie(Math.random()))).delay(DICE_SPIN_SECONDS);
            }
            sequence
                .call(() => this.showDiceFace(finalFace))
                .to(0.08, { scale: new Vec3(1.15, 1.15, 1) })
                .to(0.08, { scale: Vec3.ONE.clone() })
                .call(() => resolve())
                .start();
        });
    }

    private showDiceFace(face: number): void {
        this.dice.spriteFrame = this.sprites[DICE_FACE_SPRITES[face - 1]];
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

    private createSprite(node: Node, frame: SpriteFrame, width: number, height: number): Sprite {
        const sprite = node.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.spriteFrame = frame;
        node.getComponent(UITransform)!.setContentSize(width, height);
        return sprite;
    }

    private createLabel(parent: Node, text: string, fontSize: number, color: Color, position: Vec3): Label {
        const label = this.createChild(parent, 'Label', position).addComponent(Label);
        label.string = text;
        label.fontSize = fontSize;
        label.lineHeight = fontSize + 6;
        label.color = color;
        return label;
    }

    private drawRoundRect(node: Node, width: number, height: number, radius: number, color: Color): void {
        node.getComponent(UITransform)!.setContentSize(width, height);
        const graphics = node.addComponent(Graphics);
        graphics.fillColor = color;
        graphics.roundRect(-width / 2, -height / 2, width, height, radius);
        graphics.fill();
    }

    private toVec3(point: GridPoint, offsetY: number): Vec3 {
        return new Vec3(point.x, point.y + offsetY, 0);
    }
}
