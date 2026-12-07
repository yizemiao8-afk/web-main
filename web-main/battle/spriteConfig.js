/* ===== 战斗关卡资源与动作模组配置 =====
 * 修改这里的路径与帧数即可直接接入你文件夹里准备好的主角和怪物动作模组。
 * 所有路径均相对于 web-main/battle/battle.html。
 */
window.BATTLE_CONFIG = {
  timeLimitSec: 60,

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
    bgImage: "",
    bgm: "",
    bgmVolume: 0.45
  },

  // 所有路径均相对于 battle/battle.html；空路径使用内置动画兜底
  player: {
    x: 245,
    y: 525,
    scale: 2.6,
    flipX: false,
    animations: {
      idle: {
        src: "../assets/player/idle2.webp",
        cols: 4, rows: 3, frameCount: 12,
        fps: 8, loop: true
      },
      walk: {
        src: "../assets/player/walk.webp",
        cols: 4, rows: 1, frameCount: 4,
        fps: 9, loop: true
      },
      cast: {
        src: "../assets/player/idle2.webp",
        cols: 4, rows: 3, frameCount: 12,
        fps: 8, loop: true
      },
      attack: {
        src: "",
        cols: 6, rows: 1, frameCount: 6,
        fps: 13, loop: false,
        hitProgress: 0.45
      }
    }
  },

  monster: {
    name: "噬灯暗影",
    maxHp: 3,
    x: 895,
    y: 525,
    scale: 2.8,
    flipX: false,
    animations: {
      idle: { src: "", cols: 4, rows: 1, frameCount: 4, fps: 7, loop: true },
      attack: { src: "", cols: 5, rows: 1, frameCount: 5, fps: 10, loop: false },
      hurt: { src: "", cols: 3, rows: 1, frameCount: 3, fps: 10, loop: false },
      death: { src: "", cols: 6, rows: 1, frameCount: 6, fps: 9, loop: false }
    }
  }
};
