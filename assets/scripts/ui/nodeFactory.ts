import { Button, Color, Label, Node, Sprite, SpriteFrame, TTFFont, UITransform, Vec3 } from 'cc';

export interface ButtonSprites {
    readonly normal: SpriteFrame;
    readonly pressed: SpriteFrame;
    readonly disabled: SpriteFrame;
}

/** Scale of 9-sliced Pixel UI panels and buttons (48px source art). */
export const PANEL_ART_SCALE = 2;

/** Rest label position on a raised button face, and how far the face sinks in the pressed sprite (3 art px). */
const BUTTON_LABEL_REST = new Vec3(0, 4, 0);
const BUTTON_LABEL_PRESSED = new Vec3(0, 4 - 3 * PANEL_ART_SCALE, 0);

/** Dark outline colour shared by the Kenney tiny packs, used for text on light panels. */
export const PIXEL_INK = new Color(63, 38, 49);

export function createChild(parent: Node, name: string, position: Vec3): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    node.addComponent(UITransform);
    node.setPosition(position);
    parent.addChild(node);
    return node;
}

/**
 * Sprite on an `Art` child sized in source-art pixels and scaled up by an integer factor, so every
 * art pixel stays square while `parent` and its other children keep unit scale.
 */
export function createArtSprite(parent: Node, frame: SpriteFrame, artWidth: number, artHeight: number, scale: number): Sprite {
    const art = createChild(parent, 'Art', Vec3.ZERO.clone());
    art.setScale(scale, scale, 1);
    const sprite = art.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.spriteFrame = frame;
    art.getComponent(UITransform)!.setContentSize(artWidth, artHeight);
    parent.getComponent(UITransform)!.setContentSize(artWidth * scale, artHeight * scale);
    return sprite;
}

/** 9-sliced panel at `PANEL_ART_SCALE`; the slice insets come from the sprite frame meta. */
export function createSlicedPanel(parent: Node, frame: SpriteFrame, width: number, height: number): Sprite {
    const sprite = createArtSprite(parent, frame, width / PANEL_ART_SCALE, height / PANEL_ART_SCALE, PANEL_ART_SCALE);
    sprite.type = Sprite.Type.SLICED;
    return sprite;
}

export function createLabel(parent: Node, font: TTFFont, text: string, fontSize: number, color: Color, position: Vec3): Label {
    const label = createChild(parent, 'Label', position).addComponent(Label);
    label.useSystemFont = false;
    label.font = font;
    label.string = text;
    label.fontSize = fontSize;
    label.lineHeight = fontSize;
    label.color = color;
    return label;
}

export interface PixelButton {
    readonly button: Button;
    readonly label: Label;
}

export function createButton(
    parent: Node, name: string, position: Vec3, sprites: ButtonSprites,
    font: TTFFont, text: string, fontSize: number, width: number, height: number,
): PixelButton {
    const node = createChild(parent, name, position);
    const background = createSlicedPanel(node, sprites.normal, width, height);
    const button = node.addComponent(Button);
    button.target = background.node;
    button.transition = Button.Transition.SPRITE;
    button.normalSprite = sprites.normal;
    button.hoverSprite = sprites.normal;
    button.pressedSprite = sprites.pressed;
    button.disabledSprite = sprites.disabled;
    const label = createLabel(node, font, text, fontSize, PIXEL_INK, BUTTON_LABEL_REST);
    node.on(Node.EventType.TOUCH_START, () => {
        if (button.interactable) label.node.setPosition(BUTTON_LABEL_PRESSED);
    });
    const release = () => label.node.setPosition(BUTTON_LABEL_REST);
    node.on(Node.EventType.TOUCH_END, release);
    node.on(Node.EventType.TOUCH_CANCEL, release);
    return { button, label };
}
