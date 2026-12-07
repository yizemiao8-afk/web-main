/* ===== 战斗关卡资源与动作模组配置 =====
 * 修改这里的路径与帧数即可直接接入你文件夹里准备好的主角和怪物动作模组。
 * 所有路径均相对于 web-main/battle/battle.html。
 */
window.BATTLE_CONFIG = {
  timeLimitSec: 120,

  // 复用星盘小游戏的本地 GestureRecognizer 运行时与模型
  mediapipe: {
    localModule: "../puzzle/lib/tasks-vision/vision_bundle.js",
    localWasm: "../puzzle/lib/tasks-vision/wasm",
    localModel: "../puzzle/gesture_recognizer.task",
    cdnModule: "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/vision_bundle.mjs",
    cdnWasm: "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm",
    cdnModel: "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task"
  },

  scene: {
    portrait: "../assets/portrait/jin_calm.webp",
    bgImage: "../assets/battle/dark-forest.webp",
    bgm: "../assets/bgm/dark-forest-battle.mp3",
    bgmVolume: 0.42,
    impactSfx: "../assets/sfx/combat-impact.mp3",
    impactVolume: 0.85
  },

  // Godot 素材使用 128×128 帧，锚点与原场景一样位于帧中央。
  player: {
    x: 245,
    y: 510,
    scale: 2.4,
    centered: true,
    flipX: false,
    // 六次攻击各造成 500000，合计恰好清除 3000000 总血量。
    attackDamages: [500000, 500000, 500000, 500000, 500000, 500000],
    animations: {
      idle: {
        src: "../assets/battle/player-idle.webp",
        cols: 4, rows: 3, frameCount: 12,
        fps: 11, loop: true
      },
      walk: {
        src: "../assets/battle/player-run.webp",
        cols: 4, rows: 3, frameCount: 6,
        fps: 9, loop: true
      },
      cast: {
        src: "../assets/battle/player-idle.webp",
        cols: 4, rows: 3, frameCount: 12,
        fps: 11, loop: true
      },
      attack: {
        src: "../assets/battle/player-attack.webp",
        cols: 4, rows: 5, frameCount: 20,
        fps: 25, loop: false,
        hitProgress: 0.45
      }
    }
  },

  monster: {
    name: "噬灯暗影",
    maxHp: 3000000,
    x: 895,
    y: 489,
    scale: 3.23,
    centered: true,
    flipX: true,
    stepX: 62.5,
    minX: 520,
    maxSteps: 6,
    moveDuration: 2.2,
    animations: {
      idle: {
        src: "../assets/battle/ghost-idle.webp",
        cols: 4, rows: 3, frameCount: 12,
        fps: 9, loop: true
      },
      walk: {
        src: "../assets/battle/ghost-walk.webp",
        cols: 4, rows: 2, frameCount: 6,
        fps: 9, loop: true
      },
      death: {
        src: "../assets/battle/ghost-death.webp",
        cols: 4, rows: 4, frameCount: 16,
        fps: 17, loop: false
      }
    }
  }
};
