import Phaser from 'phaser'
import { app } from './app.ts'
import { sound } from './audio.ts'
import { installLeaveGuard } from './leave.ts'
import { BackupScene } from './scenes/backup.ts'
import { BattleScene } from './scenes/battle.ts'
import { BootScene } from './scenes/boot.ts'
import { CardViewScene } from './scenes/card-view.ts'
import { DexScene } from './scenes/dex.ts'
import { EventScene } from './scenes/event.ts'
import { FriendsScene } from './scenes/friends.ts'
import { GearScene } from './scenes/gear.ts'
import { IntroScene } from './scenes/intro.ts'
import { LobbyScene } from './scenes/lobby.ts'
import { MemoriesScene } from './scenes/memories.ts'
import { MenuScene } from './scenes/menu.ts'
import { MyCardScene } from './scenes/my-card.ts'
import { OverlayScene } from './scenes/overlay.ts'
import { PartyScene } from './scenes/party.ts'
import { PresetsScene } from './scenes/presets.ts'
import { QuestsScene } from './scenes/quests.ts'
import { RaidScene } from './scenes/raid.ts'
import { RoutesScene } from './scenes/routes.ts'
import { FestivalScene } from './scenes/festival.ts'
import { ScanScene } from './scenes/scan.ts'
import { ShopScene } from './scenes/shop.ts'
import { StorageScene } from './scenes/storage.ts'
import { TitleScene } from './scenes/title.ts'
import { TownScene } from './scenes/town.ts'
import { HEIGHT, WIDTH, ZOOM } from './ui/base.ts'
import { installTestHooks } from './ui/test-hooks.ts'

// Canvas text does not trigger web font loading, so both faces load before the first scene.
await Promise.all(['QrmPixel', 'QrmPixelJa'].map((family) => document.fonts.load(`12px ${family}`, '漢あA'))).catch(() => {})

app.game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: WIDTH * ZOOM,
  height: HEIGHT * ZOOM,
  pixelArt: true,
  backgroundColor: '#14121f',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { keyboard: false },
  scene: [BootScene, TitleScene, IntroScene, TownScene, MenuScene, RaidScene, RoutesScene, FestivalScene, MyCardScene, FriendsScene, CardViewScene, EventScene, BackupScene, ScanScene, BattleScene, PartyScene, PresetsScene, StorageScene, GearScene, MemoriesScene, DexScene, QuestsScene, ShopScene, LobbyScene, OverlayScene],
})

app.onBattleFound = () => {
  // Wait out the step so a queued scene start (the title, after a reload) runs first and gets stopped.
  app.game.events.once('poststep', () => {
    for (const scene of app.game.scene.getScenes(false)) {
      if (scene.scene.key !== 'overlay' && scene.scene.key !== 'battle') app.game.scene.stop(scene.scene.key)
    }
    app.game.scene.start('battle')
  })
}

window.addEventListener('pointerdown', () => sound.unlock(), { capture: true })
installLeaveGuard({
  getBattleMode: () => (app.inBattle ? (app.battleMode ?? 'pve') : null),
  playSfx: (sfx) => sound.play(sfx),
})

if (new URLSearchParams(location.search).has('e2e')) installTestHooks(app.game)
