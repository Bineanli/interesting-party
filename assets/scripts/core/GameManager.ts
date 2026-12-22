import { _decorator, Color, Component, Graphics, Label, Node, tween, UITransform, Vec3 } from 'cc';
import { BOARD_TILES, TILE_STYLES } from '../board/boardConfig';
import { computeRingPositions, GridPoint } from '../board/boardLayout';
import { rollDie } from '../board/dice';

const { ccclass } = _decorator;

const GRID_SIDE = 7;
const TILE_SIZE = 92;
const TILE_GAP = 8;
const BOARD_CENTER_Y = 40;
const STEP_SECONDS = 0.18;
const DICE_SIZE = 180;
const TOKEN_RADIUS = 24;

/** Snapshot exposed on `globalThis.__party` so automation can verify game state without reading the canvas. */
interface PartyDebugState {
    tileIndex: number;
    lastRoll: number;
    rollCount: number;
    moving: boolean;
    lastEvent: string;
}

type PartyGlobal = typeof globalThis & { __party?: PartyDebugState };

/** Builds the single-player board, token and dice, and moves the token by dice rolls. */
@ccclass('GameManager')
export class GameManager extends Component {
    private positions: GridPoint[] = [];
    private token!: Node;
    private diceLabel!: Label;
    private statusLabel!: Label;
    private state: PartyDebugState = { tileIndex: 0, lastRoll: 0, rollCount: 0, moving: false, lastEvent: '' };

    onLoad(): void {
        this.positions = computeRingPositions(GRID_SIDE, TILE_SIZE, TILE_GAP);
        if (this.positions.length !== BOARD_TILES.length) {
            throw new Error(`Board config has ${BOARD_TILES.length} tiles but a ${GRID_SIDE}x${GRID_SIDE} ring has ${this.positions.length}`);
        }

        this.createLabel(this.node, '趣味整蛊派对', 56, new Color(80, 50, 30), new Vec3(0, 560, 0));
        const board = this.createChild(this.node, 'Board', new Vec3(0, BOARD_CENTER_Y, 0));
        BOARD_TILES.forEach((tile) => {
            const style = TILE_STYLES[tile.kind];
            const tileNode = this.createChild(board, `Tile${tile.index}`, this.toVec3(this.positions[tile.index]));
            this.drawRoundRect(tileNode, TILE_SIZE, TILE_SIZE, new Color(style.color[0], style.color[1], style.color[2]));
            this.createLabel(tileNode, style.label, 22, new Color(60, 40, 30), new Vec3(0, 6, 0));
            this.createLabel(tileNode, String(tile.index), 16, new Color(60, 40, 30, 160), new Vec3(0, -28, 0));
        });

        this.token = this.createChild(board, 'Token', this.toVec3(this.positions[0]));
        const tokenGraphics = this.token.addComponent(Graphics);
        tokenGraphics.fillColor = new Color(230, 70, 70);
        tokenGraphics.strokeColor = Color.WHITE;
        tokenGraphics.lineWidth = 4;
        tokenGraphics.circle(0, 0, TOKEN_RADIUS);
        tokenGraphics.fill();
        tokenGraphics.stroke();

        const dice = this.createChild(board, 'Dice', Vec3.ZERO.clone());
        this.drawRoundRect(dice, DICE_SIZE, DICE_SIZE, Color.WHITE);
        this.diceLabel = this.createLabel(dice, '?', 72, new Color(60, 40, 30), new Vec3(0, 16, 0));
        this.createLabel(dice, '点击掷骰子', 24, new Color(120, 90, 70), new Vec3(0, -58, 0));
        dice.on(Node.EventType.TOUCH_END, this.onDiceTapped, this);

        this.statusLabel = this.createLabel(this.node, '点击中间的骰子开始', 30, new Color(80, 50, 30), new Vec3(0, -350, 0));
        this.publishState();
    }

    private onDiceTapped(): void {
        if (this.state.moving) return;
        void this.playTurn();
    }

    private async playTurn(): Promise<void> {
        const roll = rollDie(Math.random());
        this.state = { ...this.state, lastRoll: roll, rollCount: this.state.rollCount + 1, moving: true };
        this.diceLabel.string = String(roll);
        this.statusLabel.string = `掷出 ${roll} 点`;
        this.publishState();

        for (let step = 1; step <= roll; step++) {
            const nextIndex = (this.state.tileIndex + 1) % BOARD_TILES.length;
            await this.moveTokenTo(this.positions[nextIndex]);
            this.state = { ...this.state, tileIndex: nextIndex };
            this.publishState();
        }

        const tile = BOARD_TILES[this.state.tileIndex];
        const eventText = TILE_STYLES[tile.kind].eventText;
        this.state = { ...this.state, moving: false, lastEvent: tile.kind };
        this.statusLabel.string = `第 ${tile.index} 格：${eventText}`;
        this.publishState();
        console.log('[party] tile event', JSON.stringify({ roll, tileIndex: tile.index, kind: tile.kind }));
    }

    private moveTokenTo(point: GridPoint): Promise<void> {
        return new Promise((resolve) => {
            tween(this.token).to(STEP_SECONDS, { position: this.toVec3(point) }).call(() => resolve()).start();
        });
    }

    private publishState(): void {
        (globalThis as PartyGlobal).__party = { ...this.state };
    }

    private createChild(parent: Node, name: string, position: Vec3): Node {
        const node = new Node(name);
        node.layer = this.node.layer;
        node.addComponent(UITransform);
        node.setPosition(position);
        parent.addChild(node);
        return node;
    }

    private createLabel(parent: Node, text: string, fontSize: number, color: Color, position: Vec3): Label {
        const label = this.createChild(parent, 'Label', position).addComponent(Label);
        label.string = text;
        label.fontSize = fontSize;
        label.lineHeight = fontSize + 6;
        label.color = color;
        return label;
    }

    private drawRoundRect(node: Node, width: number, height: number, color: Color): void {
        node.getComponent(UITransform)!.setContentSize(width, height);
        const graphics = node.addComponent(Graphics);
        graphics.fillColor = color;
        graphics.roundRect(-width / 2, -height / 2, width, height, 16);
        graphics.fill();
    }

    private toVec3(point: GridPoint): Vec3 {
        return new Vec3(point.x, point.y, 0);
    }
}
