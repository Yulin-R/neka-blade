const WIDTH = 1024;
const FLOOR_Y = 448;

export class CampScene extends Phaser.Scene {
  constructor() { super('Camp'); }
  create() {
    this.add.image(0, 0, 'sky').setOrigin(0).setDisplaySize(WIDTH, 576);
    this.add.image(0, 0, 'far').setOrigin(0).setDisplaySize(WIDTH, 576).setAlpha(0.82);
    this.add.image(0, 0, 'mid').setOrigin(0).setDisplaySize(WIDTH, 576).setAlpha(0.94);
    this.add.rectangle(WIDTH / 2, 430, WIDTH, 70, 0x152c27, 0.62);
    for (let column = 0; column < WIDTH / 32; column += 1) {
      this.add.image(column * 32, FLOOR_Y, 'terrain', column % 4).setOrigin(0).setDepth(5);
      for (let row = 1; row < 4; row += 1) {
        this.add.image(column * 32, FLOOR_Y + row * 32, 'terrain', 8 + ((column + row * 3) % 4)).setOrigin(0).setDepth(5);
      }
    }
    this.add.rectangle(WIDTH / 2, FLOOR_Y + 1, WIDTH, 3, 0x9ab86e).setDepth(6);
    const addProp = (name, x, scale = 1) => this.add.image(x, FLOOR_Y + 1, 'props', name).setOrigin(0.5, 1).setScale(scale).setDepth(4);
    addProp('root-tree', 84, 0.72); addProp('court-arch', 944, 0.78); addProp('column-broken', 284, 0.84);
    addProp('crown-stele', 720, 0.82); addProp('root-fan', 406, 0.8); addProp('lantern', 862, 0.75);
    addProp('bush-a', 172, 0.8).setDepth(7); addProp('flowers', 640, 0.9).setDepth(7);
    this.add.text(30, 28, '旧庭驿站', { color: '#e3d2a8', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '18px' });
    this.add.text(30, 54, '森之王庭 · 断碑外缘', { color: '#bec9b5', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '12px' });
    this.add.text(30, 82, '巡守令仍在等候回应。', { color: '#e7dfc7', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '13px' });
    for (const figure of [
      { x: 174, name: '岚枝 · 修习', tint: 0xc78c63 }, { x: 344, name: '布洛 · 工坊', tint: 0x7ba98d },
      { x: 704, name: '洛恩 · 地图', tint: 0x9c9f69 }, { x: 884, name: '弥露 · 档案', tint: 0x86a8ae },
    ]) {
      this.add.image(figure.x, FLOOR_Y, 'hero').setOrigin(0.5, 1).setScale(0.72).setTint(figure.tint).setDepth(9);
      this.add.text(figure.x, FLOOR_Y - 54, figure.name, { color: '#e4dfc5', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '10px', backgroundColor: '#18241f' }).setOrigin(0.5, 1).setPadding(4, 2).setDepth(10);
    }
    this.add.image(520, FLOOR_Y, 'hero').setOrigin(0.5, 1).setScale(0.82).setDepth(11);
    this.fire = this.add.ellipse(522, FLOOR_Y - 8, 28, 16, 0xd37b45, 0.9).setDepth(8);
    this.fireInner = this.add.ellipse(522, FLOOR_Y - 12, 13, 16, 0xf0cf7d, 0.92).setDepth(8);
    this.tweens.add({ targets: [this.fire, this.fireInner], scaleY: 0.72, duration: 460, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    this.add.text(520, FLOOR_Y - 58, '营火', { color: '#f1d58d', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '10px' }).setOrigin(0.5, 1).setDepth(12);
    window.__nekaApp.render();
  }
}
