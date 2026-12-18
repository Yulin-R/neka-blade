import { sampleGamepadMenu } from '../input/gamepad-intent.js';

export class PauseScene extends Phaser.Scene {
  constructor() { super('Pause'); }

  create() {
    this.gamepadResumeArmed = false;
    this.gamepadResumeHeld = { cancel: false, start: false };
    this.gamepadMenuArmed = false;
    this.gamepadMenuHeld = {};
    this.overlay = this.add.rectangle(0, 0, 1, 1, 0x111116, 0.76).setOrigin(0).setScrollFactor(0).setDepth(30);
    this.rule = this.add.rectangle(0, 0, 2, 80, 0xffb12b, 0.9).setScrollFactor(0).setDepth(31);
    this.title = this.add.text(0, 0, '暂停', { color: '#fff3dd', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '28px' })
      .setOrigin(0.5).setScrollFactor(0).setDepth(32);
    this.status = this.add.text(0, 0, '远征时间已停止', { color: '#c6bfb4', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '13px' })
      .setOrigin(0.5).setScrollFactor(0).setDepth(32);
    this.resizeUi = gameSize => {
      const width = gameSize?.width ?? this.scale.width;
      const height = gameSize?.height ?? this.scale.height;
      this.overlay.setPosition(0, 0).setSize(width, height);
      this.rule.setPosition(width / 2, height / 2 - 2);
      this.title.setPosition(width / 2, height / 2 - 32);
      this.status.setPosition(width / 2, height / 2 + 18);
    };
    this.resizeUi();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.resizeUi, this);
    this.onPauseKey = event => {
      if (event.code === 'KeyP' || event.key?.toLowerCase() === 'p') window.__nekaApp.resume('manual');
    };
    window.addEventListener('keydown', this.onPauseKey);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.resizeUi, this);
      window.removeEventListener('keydown', this.onPauseKey);
    });
    window.__nekaApp.render();
  }

  update() {
    const pad = this.input.gamepad?.getAll?.()[0];
    const buttons = pad?.buttons ?? [];
    const cancelHeld = Boolean(buttons[1]?.pressed);
    const startHeld = Boolean(buttons[9]?.pressed);
    if (!this.gamepadResumeArmed) {
      this.gamepadResumeArmed = !cancelHeld && !startHeld;
      this.gamepadResumeHeld = { cancel: cancelHeld, start: startHeld };
    }
    const resumedByCancel = cancelHeld && !this.gamepadResumeHeld.cancel;
    const resumedByStart = startHeld && !this.gamepadResumeHeld.start;
    if (resumedByCancel || resumedByStart) {
      window.__nekaApp.resume('manual', {
        suppressGamepadIntents: [resumedByCancel ? 'dodge' : 'pause'],
      });
      return;
    }
    this.gamepadResumeHeld = { cancel: cancelHeld, start: startHeld };
    const menu = sampleGamepadMenu(pad, this.gamepadMenuHeld);
    this.gamepadMenuHeld = menu.held;
    if (!this.gamepadMenuArmed) {
      this.gamepadMenuArmed = !menu.held.confirm && !menu.held.cancel && !startHeld;
      return;
    }
    if (menu.pressed.confirm && document.activeElement?.id === 'resume-button') {
      window.__nekaApp.resume('manual', { suppressGamepadIntents: ['jump'] });
      return;
    }
    window.__nekaApp.handleGamepadMenu(menu.pressed, 'pause-panel');
  }
}
