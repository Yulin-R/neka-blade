export class BootScene extends Phaser.Scene {
  constructor() { super('Boot'); }
  preload() {
    const assets = '/art/forest-court/assets/';
    this.failedAsset = false;
    this.load.spritesheet('terrain', assets + 'terrain-baked.png', { frameWidth: 32, frameHeight: 32 });
    this.load.atlas('props', assets + 'props-baked.png', assets + 'props.json');
    for (const key of ['sky', 'far', 'mid', 'hero']) this.load.image(key, assets + (key === 'hero' ? 'reference-hero.png' : 'background-' + key + '.png'));
    this.load.tilemapTiledJSON('court-room', assets + 'sample-room.json');
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, () => { this.failedAsset = true; });
  }
  create() {
    const app = window.__nekaApp;
    app.setReady(true);
    if (this.failedAsset) { app.showResourceError(); return; }
    if (app.session.snapshot() === null) { app.showStorageError(); return; }
    if (app.session.snapshot().expedition) app.resumeSavedRun();
    else app.navigate('Camp');
  }
}
