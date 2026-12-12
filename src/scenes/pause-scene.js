export class PauseScene extends Phaser.Scene {
  constructor() { super('Pause'); }

  create() {
    this.add.rectangle(512, 288, 1024, 576, 0x08110d, 0.76).setDepth(30);
    this.add.rectangle(512, 286, 1, 80, 0xe0bc72, 0.9).setDepth(31);
    this.add.text(512, 255, '暂停', { color: '#f0e8ce', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '28px' }).setOrigin(0.5).setDepth(32);
    this.add.text(512, 304, '远征时间已停止', { color: '#b7c4b5', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '13px' }).setOrigin(0.5).setDepth(32);
    this.onPauseKey = event => {
      if (event.code === 'KeyP' || event.key?.toLowerCase() === 'p') window.__nekaApp.resume('manual');
    };
    window.addEventListener('keydown', this.onPauseKey);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => window.removeEventListener('keydown', this.onPauseKey));
    window.__nekaApp.render();
  }
}
