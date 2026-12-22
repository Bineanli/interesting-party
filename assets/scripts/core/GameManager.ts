import { _decorator, AudioSource, BlockInputEvents, Button, Color, Component, director, EventTouch, Graphics, Label, Node, Quat, SpriteFrame, Texture2D, TTFFont, tween, Tween, UIOpacity, UITransform, Vec2, Vec3 } from 'cc';
import { rollDie } from '../board/dice';
import { DIE_TEXTURE_SIZE, faceUpOrientation, renderDie, tumbleOrientation } from '../board/diceRender';
import {
    CARROT_BONUS, CellKind, DASH_STEPS, EscapeLevel, landingEffect, moveSteps, parseLevel, SHEEP_LIVES, sheepOptions,
    SKILL_USES, SkillKind, stepCost, TRAPPED_WOLF_TURNS, trapOptions, wolfDistances, wolfPath, WOLF_STEPS_PER_TURN,
} from '../escape/escapeRules';
import { LEVEL_1_ROWS } from '../escape/levels';
import { ButtonSprites, createArtSprite, createButton, createChild, createLabel, createSlicedPanel, PixelButton, PIXEL_INK } from '../ui/nodeFactory';
import { DouyinSidebar, douyinSidebar } from '../platform/douyinSidebar';
import { loadPixelFont } from '../ui/pixelFont';
import { loadBackgroundMusic, loadSfx, SfxClips, SfxName } from '../ui/sfx';
import { loadUiSprites, UiSpriteName, UiSprites } from '../ui/uiSprites';

const { ccclass } = _decorator;

const CELL_SIZE = 80;
const TILE_ART_SCALE = 5;
const MAP_CENTER_Y = 120;
const STEP_SECONDS = 0.18;
const HOP_HEIGHT = 18;
const PAUSE_SECONDS = 0.6;
const DICE_POSITION = new Vec3(-230, -470, 0);
const DICE_SCALE = 3;
const DICE_HOP = 40;
const DICE_ROLL_SECONDS = 0.9;
const DICE_MIN_SPIN = Math.PI * 4;
const MUSIC_VOLUME = 0.35;
const SIDEBAR_ENTRY_POSITION = new Vec3(-268, 612, 0);
const SIDEBAR_DASH_REWARD = 1;
const HIGHLIGHT_COLOR = new Color(255, 214, 0);
const DANGER_COLOR = new Color(255, 96, 96);
const TEXT_LIGHT = Color.WHITE;
const SKILL_ORDER: readonly SkillKind[] = ['dash', 'trap', 'reroll'];
const SKILL_NAMES: Readonly<Record<SkillKind, string>> = { dash: '冲刺', trap: '陷阱', reroll: '重掷' };
const ITEM_SPRITES: Readonly<Partial<Record<CellKind, UiSpriteName>>> = { bush: 'bush', carrot: 'carrot', mud: 'mud', fence: 'fence', exit: 'exit' };

type Phase = 'loading' | 'ready' | 'busy' | 'rolled' | 'over';

interface PendingChoice {
    readonly options: readonly number[];
    readonly resolve: (cell: number) => void;
}

/** 回到羊圈: roll the dice, pick a route at forks, and reach the sheep pen before the AI wolf catches the sheep. */
@ccclass('GameManager')
export class GameManager extends Component {
    private sprites!: UiSprites;
    private font!: TTFFont;
    private sfx!: SfxClips;
    private audio!: AudioSource;
    private level!: EscapeLevel;
    private mapNode!: Node;
    private sheepNode!: Node;
    private wolfNode!: Node;
    private highlight!: Graphics;
    private hearts: Node[] = [];
    private dangerLabel!: Label;
    private statusLabel!: Label;
    private diceNode!: Node;
    private diceTexture!: Texture2D;
    private goButton!: PixelButton;
    private readonly carrotNodes = new Map<number, Node>();
    private readonly skillButtons = new Map<SkillKind, PixelButton>();

    private phase: Phase = 'loading';
    private sheep = 0;
    private sheepPrevious: number | null = null;
    private wolf = 0;
    private lives = SHEEP_LIVES;
    private bonusSteps = 0;
    private roll = 0;
    private dashThisTurn = false;
    private trapCell: number | null = null;
    private trapNode: Node | null = null;
    private wolfStuckTurns = 0;
    private skillUses: Record<SkillKind, number> = { ...SKILL_USES };
    private turn = 1;
    private pendingChoice: PendingChoice | null = null;

    start(): void {
        void this.init();
    }

    private async init(): Promise<void> {
        const [sprites, font, sfx, music] = await Promise.all([loadUiSprites(), loadPixelFont(), loadSfx(), loadBackgroundMusic()]);
        this.sprites = sprites;
        this.font = font;
        this.sfx = sfx;
        this.audio = this.node.addComponent(AudioSource);
        const musicSource = createChild(this.node, 'Music', Vec3.ZERO.clone()).addComponent(AudioSource);
        musicSource.clip = music;
        musicSource.loop = true;
        musicSource.volume = MUSIC_VOLUME;
        musicSource.play();
        this.level = parseLevel(LEVEL_1_ROWS);
        this.sheep = this.level.sheepStart;
        this.wolf = this.level.wolfDen;

        createArtSprite(createChild(this.node, 'Background', Vec3.ZERO.clone()), this.sprites.bg_grass, 192, 336, 4);
        this.withShadow(createLabel(this.node, this.font, '回到羊圈', 60, TEXT_LIGHT, new Vec3(0, 612, 0)), 5);
        this.buildHud();
        this.buildMap();
        this.buildControls();
        this.enterReady();
        await this.buildSidebarEntry();
    }

    private buildHud(): void {
        this.hearts = Array.from({ length: SHEEP_LIVES }, (_, index) => {
            const heart = createChild(this.node, `Heart${index}`, new Vec3(-320 + index * 56, 540, 0));
            createArtSprite(heart, this.sprites.heart, 16, 16, 3);
            heart.addComponent(UIOpacity);
            return heart;
        });
        this.dangerLabel = this.withShadow(createLabel(this.node, this.font, '', 24, TEXT_LIGHT, new Vec3(220, 540, 0)), 2);
    }

    private buildMap(): void {
        const { width, height, cells } = this.level;
        this.mapNode = createChild(this.node, 'Map', new Vec3(0, MAP_CENTER_Y, 0));
        this.mapNode.getComponent(UITransform)!.setContentSize(width * CELL_SIZE, height * CELL_SIZE);

        cells.forEach((kind, index) => {
            const cellNode = createChild(this.mapNode, `Cell${index}`, this.cellPosition(index));
            if (kind === 'blocked') {
                const decor = blockedDecor(index);
                if (decor) createArtSprite(cellNode, this.sprites[decor], 16, 16, TILE_ART_SCALE);
                return;
            }
            createArtSprite(cellNode, this.sprites.path, 16, 16, TILE_ART_SCALE);
            const item = ITEM_SPRITES[kind];
            if (!item) return;
            const itemNode = createChild(cellNode, kind, Vec3.ZERO.clone());
            createArtSprite(itemNode, this.sprites[item], 16, 16, TILE_ART_SCALE);
            if (kind === 'fence' && this.isHorizontalPassage(index)) itemNode.angle = 90;
            if (kind === 'carrot') this.carrotNodes.set(index, itemNode);
        });

        const highlightNode = createChild(this.mapNode, 'Highlight', Vec3.ZERO.clone());
        this.highlight = highlightNode.addComponent(Graphics);
        highlightNode.addComponent(UIOpacity);

        this.wolfNode = createChild(this.mapNode, 'Wolf', this.cellPosition(this.wolf));
        createArtSprite(this.wolfNode, this.sprites.wolf, 16, 16, TILE_ART_SCALE);
        this.sheepNode = createChild(this.mapNode, 'Sheep', this.cellPosition(this.sheep));
        createArtSprite(this.sheepNode, this.sprites.sheep, 16, 16, TILE_ART_SCALE);

        this.mapNode.on(Node.EventType.TOUCH_START, this.onMapTouched, this);
    }

    private buildControls(): void {
        const statusPanel = createChild(this.node, 'StatusPanel', new Vec3(0, -330, 0));
        createSlicedPanel(statusPanel, this.sprites.panel_status, 680, 72);
        this.statusLabel = createLabel(statusPanel, this.font, '', 24, PIXEL_INK, Vec3.ZERO.clone());

        this.diceNode = createChild(this.node, 'Dice', DICE_POSITION.clone());
        this.diceTexture = this.createDiceTexture();
        const diceFrame = new SpriteFrame();
        diceFrame.texture = this.diceTexture;
        createArtSprite(this.diceNode, diceFrame, DIE_TEXTURE_SIZE, DIE_TEXTURE_SIZE, DICE_SCALE);
        this.diceNode.on(Node.EventType.TOUCH_END, this.onDiceTapped, this);

        const buttonSprites: ButtonSprites = { normal: this.sprites.button, pressed: this.sprites.button_pressed, disabled: this.sprites.button_disabled };
        this.goButton = createButton(this.node, 'GoButton', new Vec3(130, -460, 0), buttonSprites, this.font, '出发', 36, 240, 80);
        this.goButton.button.node.on(Button.EventType.CLICK, this.onGoTapped, this);

        SKILL_ORDER.forEach((skill, index) => {
            const skillButton = createButton(this.node, `Skill_${skill}`, new Vec3(-240 + index * 240, -600, 0), buttonSprites, this.font, '', 24, 168, 60);
            skillButton.button.node.on(Button.EventType.CLICK, () => this.onSkillTapped(skill), this);
            this.skillButtons.set(skill, skillButton);
        });
    }

    private enterReady(): void {
        this.phase = 'ready';
        this.roll = 0;
        this.dashThisTurn = false;
        const bonusHint = this.bonusSteps > 0 ? `，胡萝卜加成 +${this.bonusSteps}` : this.bonusSteps < 0 ? `，泥坑拖累 ${this.bonusSteps}` : '';
        this.statusLabel.string = `第 ${this.turn} 回合：点击骰子${bonusHint}`;
        this.refreshControls();
        this.refreshDanger();
    }

    private refreshControls(): void {
        this.goButton.button.interactable = this.phase === 'rolled';
        SKILL_ORDER.forEach((skill) => {
            const { button, label } = this.skillButtons.get(skill)!;
            const alreadyActive = (skill === 'dash' && this.dashThisTurn) || (skill === 'trap' && this.trapCell !== null);
            button.interactable = this.phase === 'rolled' && this.skillUses[skill] > 0 && !alreadyActive;
            label.string = `${SKILL_NAMES[skill]} ×${this.skillUses[skill]}`;
        });
    }

    private refreshDanger(): void {
        const distance = wolfDistances(this.level, this.sheep)[this.wolf];
        this.dangerLabel.string = Number.isFinite(distance) ? `狼距离 ${distance} 步` : '狼找不到路';
        this.dangerLabel.color = distance <= WOLF_STEPS_PER_TURN ? DANGER_COLOR : TEXT_LIGHT;
    }

    private onDiceTapped(): void {
        if (this.phase !== 'ready') return;
        void this.rollDice();
    }

    private onGoTapped(): void {
        if (this.phase !== 'rolled') return;
        this.playSfx('click');
        void this.playTurn();
    }

    private onSkillTapped(skill: SkillKind): void {
        if (this.phase !== 'rolled' || this.skillUses[skill] <= 0) return;
        this.playSfx(skill === 'dash' ? 'dash' : 'click');
        if (skill === 'trap') {
            void this.placeTrap();
            return;
        }
        this.skillUses = { ...this.skillUses, [skill]: this.skillUses[skill] - 1 };
        if (skill === 'dash') this.dashThisTurn = true;
        if (skill === 'reroll') {
            void this.rollDice();
            return;
        }
        this.showRolledStatus();
        this.refreshControls();
    }

    private async placeTrap(): Promise<void> {
        this.phase = 'busy';
        this.refreshControls();
        const cell = await this.chooseCell(trapOptions(this.level, this.sheep, this.wolf), '点黄框选择陷阱位置');
        this.skillUses = { ...this.skillUses, trap: this.skillUses.trap - 1 };
        this.trapCell = cell;
        this.trapNode = createChild(this.mapNode.getChildByName(`Cell${cell}`)!, 'Trap', Vec3.ZERO.clone());
        createArtSprite(this.trapNode, this.sprites.trap, 16, 16, TILE_ART_SCALE);
        this.playSfx('trap_place');
        this.phase = 'rolled';
        this.showRolledStatus();
        this.refreshControls();
    }

    private async rollDice(): Promise<void> {
        this.phase = 'busy';
        this.refreshControls();
        this.roll = rollDie(Math.random());
        this.playSfx('dice');
        await this.tumbleDice(this.roll);
        this.phase = 'rolled';
        this.showRolledStatus();
        this.refreshControls();
    }

    private currentSteps(): number {
        return moveSteps(this.roll, this.bonusSteps) + (this.dashThisTurn ? DASH_STEPS : 0);
    }

    private showRolledStatus(): void {
        const extras = [this.dashThisTurn ? '冲刺' : '', this.trapCell !== null ? '陷阱已布置' : ''].filter(Boolean).join('·');
        this.statusLabel.string = `掷出 ${this.roll} 点，可走 ${this.currentSteps()} 步${extras ? `（${extras}）` : ''}`;
    }

    private async playTurn(): Promise<void> {
        this.phase = 'busy';
        this.refreshControls();
        let stepsLeft = this.currentSteps();
        this.bonusSteps = 0;
        console.log('[escape] turn', JSON.stringify({ turn: this.turn, roll: this.roll, steps: stepsLeft, sheep: this.sheep, wolf: this.wolf }));
        this.playSfx('baa');

        while (stepsLeft > 0) {
            const options = sheepOptions(this.level, this.sheep, this.sheepPrevious, stepsLeft, this.wolf);
            if (options.length === 0) {
                this.statusLabel.string = '前路被狼挡住了！';
                break;
            }
            const next = options.length === 1 ? options[0] : await this.chooseCell(options, `岔路口！点黄框选方向（剩 ${stepsLeft} 步）`);
            stepsLeft -= stepCost(this.level, next);
            await this.hop(this.sheepNode, this.sheep, next, true);
            this.sheepPrevious = this.sheep;
            this.sheep = next;
            this.eatCarrot(next);
            if (next === this.level.exit) {
                this.finish(true);
                return;
            }
        }

        const effect = landingEffect(this.level.cells[this.sheep]);
        this.bonusSteps += effect.bonusDelta;
        if (effect.bonusDelta < 0) {
            this.statusLabel.string = `陷进泥坑，下回合少走 ${-effect.bonusDelta} 步`;
            this.playSfx('mud');
        }
        await this.wolfTurn(effect.hidden);
        if (this.lives === 0) {
            this.finish(false);
            return;
        }
        this.turn += 1;
        this.enterReady();
    }

    private eatCarrot(cell: number): void {
        const carrot = this.carrotNodes.get(cell);
        if (!carrot) return;
        this.carrotNodes.delete(cell);
        carrot.destroy();
        this.playSfx('carrot');
        this.bonusSteps += CARROT_BONUS;
        this.statusLabel.string = `吃到胡萝卜，下回合多走 ${CARROT_BONUS} 步`;
    }

    private async wolfTurn(sheepHidden: boolean): Promise<void> {
        if (this.wolfStuckTurns > 0) {
            this.wolfStuckTurns -= 1;
            this.statusLabel.string = '狼还被夹子夹着，动不了';
            this.playSfx('trap_place');
            await this.shake(this.wolfNode);
            if (this.wolfStuckTurns === 0) this.releaseWolf();
            return;
        }
        if (sheepHidden) {
            this.statusLabel.string = '躲进草丛，狼跟丢了';
            this.playSfx('bush');
            await this.delay(PAUSE_SECONDS);
            return;
        }
        const path = wolfPath(this.level, this.wolf, this.sheep, WOLF_STEPS_PER_TURN, this.trapCell);
        if (path.length > 0) this.playSfx('howl');
        for (const cell of path) {
            await this.hop(this.wolfNode, this.wolf, cell, false);
            this.wolf = cell;
        }
        if (this.wolf === this.sheep) {
            await this.catchSheep();
            return;
        }
        if (this.wolf === this.trapCell) await this.springTrap();
    }

    /** Closes the trap on the wolf's legs; it stays stuck for its next `TRAPPED_WOLF_TURNS` turns. */
    private async springTrap(): Promise<void> {
        this.trapNode!.destroy();
        this.trapNode = createChild(this.wolfNode, 'Snare', Vec3.ZERO.clone());
        createArtSprite(this.trapNode, this.sprites.trap_closed, 16, 16, TILE_ART_SCALE);
        this.wolfStuckTurns = TRAPPED_WOLF_TURNS;
        this.statusLabel.string = '狼踩中陷阱，被夹住了！';
        this.playSfx('trap_snap');
        console.log('[escape] trapped', JSON.stringify({ turn: this.turn, wolf: this.wolf }));
        await this.shake(this.wolfNode);
    }

    private releaseWolf(): void {
        this.trapNode!.destroy();
        this.trapNode = null;
        this.trapCell = null;
    }

    /** The sheep loses a life and both animals restart: the sheep at its start, the wolf at its den. */
    private async catchSheep(): Promise<void> {
        this.lives -= 1;
        this.hearts[this.lives].getComponent(UIOpacity)!.opacity = 60;
        this.statusLabel.string = this.lives > 0 ? `被狼咬了一口！羊回到起点，还剩 ${this.lives} 条命` : '被狼抓住了……';
        this.playSfx('bite');
        await this.shake(this.sheepNode);
        console.log('[escape] caught', JSON.stringify({ turn: this.turn, lives: this.lives, sheep: this.sheep }));
        this.sheep = this.level.sheepStart;
        this.sheepPrevious = null;
        this.sheepNode.setPosition(this.cellPosition(this.sheep));
        this.wolf = this.level.wolfDen;
        this.wolfNode.setPosition(this.cellPosition(this.wolf));
    }

    private chooseCell(options: readonly number[], prompt: string): Promise<number> {
        this.statusLabel.string = prompt;
        this.playSfx('choose');
        this.highlight.clear();
        this.highlight.lineWidth = 6;
        this.highlight.strokeColor = HIGHLIGHT_COLOR;
        options.forEach((cell) => {
            const center = this.cellPosition(cell);
            this.highlight.rect(center.x - CELL_SIZE / 2 + 3, center.y - CELL_SIZE / 2 + 3, CELL_SIZE - 6, CELL_SIZE - 6);
        });
        this.highlight.stroke();
        const opacity = this.highlight.getComponent(UIOpacity)!;
        tween(opacity).repeatForever(tween(opacity).to(0.3, { opacity: 90 }).to(0.3, { opacity: 255 })).start();
        return new Promise((resolve) => {
            this.pendingChoice = { options, resolve };
        });
    }

    private onMapTouched(event: EventTouch): void {
        if (!this.pendingChoice) return;
        const location = event.getLocation();
        const cell = this.pendingChoice.options.find((option) =>
            this.mapNode.getChildByName(`Cell${option}`)!.getComponent(UITransform)!.hitTest(location, event.windowId));
        if (cell === undefined) return;

        const { resolve } = this.pendingChoice;
        this.pendingChoice = null;
        const opacity = this.highlight.getComponent(UIOpacity)!;
        Tween.stopAllByTarget(opacity);
        opacity.opacity = 255;
        this.highlight.clear();
        resolve(cell);
    }

    private finish(escaped: boolean): void {
        this.phase = 'over';
        this.refreshControls();
        console.log('[escape] game over', JSON.stringify({ escaped, turn: this.turn, lives: this.lives }));
        this.playSfx(escaped ? 'win' : 'lose');

        const detail = escaped ? `用了 ${this.turn} 回合，剩 ${this.lives} 条命` : '试试躲草丛、翻栅栏和陷阱';
        const { panel } = this.createModal('ResultOverlay', escaped ? '回到羊圈了！' : '被狼抓住了', detail);
        const again = createButton(panel, 'AgainButton', new Vec3(0, -90, 0), this.buttonSprites(), this.font, '再来一局', 36, 320, 96);
        again.button.node.on(Button.EventType.CLICK, () => {
            this.playSfx('click');
            director.loadScene(director.getScene()!.name);
        }, this);
    }

    /** Dimmed full-screen overlay that blocks input, with a titled panel for the caller's buttons. */
    private createModal(name: string, title: string, detail: string): { overlay: Node; panel: Node } {
        const overlay = createChild(this.node, name, Vec3.ZERO.clone());
        overlay.getComponent(UITransform)!.setContentSize(750, 1334);
        overlay.addComponent(BlockInputEvents);
        const shade = overlay.addComponent(Graphics);
        shade.fillColor = new Color(30, 20, 30, 170);
        shade.rect(-375, -667, 750, 1334);
        shade.fill();

        const panel = createChild(overlay, 'Panel', new Vec3(0, 60, 0));
        createSlicedPanel(panel, this.sprites.panel_status, 560, 360);
        createLabel(panel, this.font, title, 48, PIXEL_INK, new Vec3(0, 90, 0));
        createLabel(panel, this.font, detail, 24, PIXEL_INK, new Vec3(0, 20, 0));
        return { overlay, panel };
    }

    private buttonSprites(): ButtonSprites {
        return { normal: this.sprites.button, pressed: this.sprites.button_pressed, disabled: this.sprites.button_disabled };
    }

    /** Shows the 「侧边栏有礼」 entry when the Douyin host supports the sidebar and the reward is unclaimed. */
    private async buildSidebarEntry(): Promise<void> {
        if (!douyinSidebar || douyinSidebar.isRewardClaimed() || !(await douyinSidebar.isSupported())) return;
        const entry = createButton(this.node, 'SidebarEntry', SIDEBAR_ENTRY_POSITION, this.buttonSprites(), this.font, '侧边栏有礼', 24, 176, 64);
        entry.button.node.on(Button.EventType.CLICK, () => {
            this.playSfx('click');
            this.showSidebarModal(douyinSidebar!, entry.button.node);
        }, this);
    }

    private showSidebarModal(sidebar: DouyinSidebar, entry: Node): void {
        const claimable = sidebar.canClaimReward();
        const detail = claimable ? `从侧边栏进入，奖励：冲刺 +${SIDEBAR_DASH_REWARD}` : `从抖音首页侧边栏进入可领：冲刺 +${SIDEBAR_DASH_REWARD}`;
        const { overlay, panel } = this.createModal('SidebarOverlay', '侧边栏有礼', detail);
        const action = createButton(panel, 'SidebarAction', new Vec3(-120, -90, 0), this.buttonSprites(), this.font, claimable ? '领取' : '去侧边栏', 30, 224, 88);
        const close = createButton(panel, 'SidebarClose', new Vec3(130, -90, 0), this.buttonSprites(), this.font, '关闭', 30, 176, 88);
        close.button.node.on(Button.EventType.CLICK, () => {
            this.playSfx('click');
            overlay.destroy();
        }, this);
        action.button.node.on(Button.EventType.CLICK, () => {
            overlay.destroy();
            if (!claimable) {
                this.playSfx('click');
                void sidebar.openSidebar();
                return;
            }
            sidebar.claimReward();
            this.skillUses = { ...this.skillUses, dash: this.skillUses.dash + SIDEBAR_DASH_REWARD };
            this.refreshControls();
            this.playSfx('carrot');
            this.statusLabel.string = `领到侧边栏奖励：冲刺 +${SIDEBAR_DASH_REWARD}`;
            entry.destroy();
        }, this);
    }

    private tumbleDice(finalFace: number): Promise<void> {
        const rest = faceUpOrientation(finalFace, Math.floor(Math.random() * 4));
        const axis = Vec3.normalize(new Vec3(), new Vec3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5));
        const angle = DICE_MIN_SPIN + Math.random() * Math.PI * 2;
        const roll = { progress: 0 };

        tween(this.diceNode)
            .to(DICE_ROLL_SECONDS * 0.35, { position: new Vec3(DICE_POSITION.x, DICE_POSITION.y + DICE_HOP, 0) }, { easing: 'quadOut' })
            .to(DICE_ROLL_SECONDS * 0.65, { position: DICE_POSITION.clone() }, { easing: 'bounceOut' })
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
        texture.uploadData(renderDie(faceUpOrientation(6, 0)));
        return texture;
    }

    private drawDice(orientation: Quat): void {
        this.diceTexture.uploadData(renderDie(orientation));
    }

    /** Hops `actor` one cell, flipping its art to face the move; `artFacesRight` is the art's unflipped facing. */
    private hop(actor: Node, from: number, to: number, artFacesRight: boolean): Promise<void> {
        const start = this.cellPosition(from);
        const target = this.cellPosition(to);
        if (target.x !== start.x) {
            const facingRight = target.x > start.x;
            actor.children[0].setScale(facingRight === artFacesRight ? TILE_ART_SCALE : -TILE_ART_SCALE, TILE_ART_SCALE, 1);
        }
        const apex = new Vec3((start.x + target.x) / 2, Math.max(start.y, target.y) + HOP_HEIGHT, 0);
        this.playSfx('step');
        return new Promise((resolve) => {
            tween(actor)
                .to(STEP_SECONDS / 2, { position: apex }, { easing: 'quadOut' })
                .to(STEP_SECONDS / 2, { position: target }, { easing: 'quadIn' })
                .call(() => resolve())
                .start();
        });
    }

    private shake(actor: Node): Promise<void> {
        const origin = actor.position.clone();
        return new Promise((resolve) => {
            tween(actor)
                .by(0.05, { position: new Vec3(10, 0, 0) })
                .by(0.1, { position: new Vec3(-20, 0, 0) })
                .by(0.1, { position: new Vec3(20, 0, 0) })
                .to(0.05, { position: origin })
                .call(() => resolve())
                .start();
        });
    }

    private playSfx(name: SfxName): void {
        this.audio.playOneShot(this.sfx[name], 1);
    }

    private delay(seconds: number): Promise<void> {
        return new Promise((resolve) => this.scheduleOnce(() => resolve(), seconds));
    }

    private cellPosition(cell: number): Vec3 {
        const col = cell % this.level.width;
        const row = Math.floor(cell / this.level.width);
        return new Vec3((col - (this.level.width - 1) / 2) * CELL_SIZE, ((this.level.height - 1) / 2 - row) * CELL_SIZE, 0);
    }

    private isHorizontalPassage(cell: number): boolean {
        const col = cell % this.level.width;
        const isOpen = (neighbour: number): boolean => this.level.cells[neighbour] !== 'blocked';
        return (col > 0 && isOpen(cell - 1)) || (col < this.level.width - 1 && isOpen(cell + 1));
    }

    private withShadow(label: Label, offset: number): Label {
        label.enableShadow = true;
        label.shadowColor = PIXEL_INK;
        label.shadowOffset = new Vec2(offset, -offset);
        label.shadowBlur = 0;
        return label;
    }
}

/** Deterministic scenery for blocked cells so the map looks the same every run. */
function blockedDecor(cell: number): UiSpriteName | null {
    const hash = (cell * 37 + 11) % 7;
    if (hash === 0) return 'tree';
    if (hash === 1) return 'pine';
    return null;
}
