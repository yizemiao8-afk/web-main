/* ===== 灯芯镇最后的灯 · 手势星盘战斗关卡 =====
 * 复用星盘手势体系：
 *   🖐 张开手掌 (OPEN_PALM)  —— 召唤星盘 / 释放终结技 / 推进独白
 *   🌀 拧动手掌 (TWIST)      —— 旋转星盘使星座光印与顶部星门对齐
 *   ☝️ 食指引导 (POINT)      —— 操控指尖星光点亮固定或随机星节点
 *   🤏 拇指食指捏合 (PINCH)  —— 锁定星盘并触发主角攻击 / 蓄力
 * 六回合完整流程限时 120 秒，三种随机试炼在每局重新排序。
 */
(() => {
  "use strict";

  const CFG = window.BATTLE_CONFIG;
  const W = 1152;
  const H = 648;
  const ZODIAC = ["♈", "♉", "♊", "♋", "♌", "♍", "♎", "♏", "♐", "♑", "♒", "♓"];

  // ===== DOM 引用 =====
  const stageEl = document.getElementById("stage");
  const canvas = document.getElementById("battle-canvas");
  const ctx = canvas.getContext("2d");
  const uiEl = document.getElementById("ui");

  const timerTextEl = document.getElementById("timer-text");
  const timerFillEl = document.getElementById("timer-fill");
  const bossNameEl = document.getElementById("boss-name");
  const bossHpTextEl = document.getElementById("boss-hp-text");
  const bossSegEls = Array.from(document.querySelectorAll("#boss-hp-segments .hp-seg"));
  const stageTitleEl = document.getElementById("stage-title");
  const stagePromptEl = document.getElementById("stage-prompt");
  const cueBoxEl = document.getElementById("gesture-cue");
  const cueIconEl = document.getElementById("cue-icon");
  const cueTextEl = document.getElementById("cue-text");

  const camWrapEl = document.getElementById("cam-wrap");
  const camVideoEl = document.getElementById("cam-preview");
  const camOverlayEl = document.getElementById("cam-overlay");
  const camOverlayCtx = camOverlayEl.getContext("2d");
  const statusEl = document.getElementById("gesture-status");

  const debugEl = document.getElementById("gesture-debug");
  const gdGestureEl = document.getElementById("gd-gesture");
  const gdTiltEl = document.getElementById("gd-tilt");
  const gdPinchEl = document.getElementById("gd-pinch");
  const gdStateEl = document.getElementById("gd-state");
  const gdFpsEl = document.getElementById("gd-fps");

  const dlgUiEl = document.getElementById("dialogue-ui");
  const dlgPortraitEl = document.getElementById("dlg-portrait");
  const dlgTextEl = document.getElementById("dlg-text");

  const resultOverlayEl = document.getElementById("result-overlay");
  const resultTitleEl = document.getElementById("result-title");
  const resultSubEl = document.getElementById("result-sub");
  const resultBtnEl = document.getElementById("result-btn");
  const tutorialEl = document.getElementById("tutorial");

  bossNameEl.textContent = CFG.monster.name || "噬灯暗影";
  if (CFG.scene.portrait) dlgPortraitEl.src = CFG.scene.portrait;

  // ===== 窗口自适应缩放（与主游戏一致）=====
  let uiScale = 1;
  function resizeStage() {
    uiScale = Math.min(window.innerWidth / W, window.innerHeight / H);
    const sw = Math.floor(W * uiScale);
    const sh = Math.floor(H * uiScale);
    stageEl.style.width = sw + "px";
    stageEl.style.height = sh + "px";
    canvas.style.width = sw + "px";
    canvas.style.height = sh + "px";
    uiEl.style.transform = `scale(${uiScale})`;
  }
  window.addEventListener("resize", resizeStage);
  resizeStage();

  // ===== 数学工具 =====
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const dist2D = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  // ===== Web Audio 轻量合成音效（无需额外音频文件）=====
  const SFX = (() => {
    let ac = null;
    function ctxAudio() {
      if (!ac) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) ac = new AudioCtx();
      }
      if (ac && ac.state === "suspended") ac.resume().catch(() => {});
      return ac;
    }
    function tone(freq, dur, type = "sine", vol = 0.14, slideTo = null) {
      const a = ctxAudio();
      if (!a) return;
      const now = a.currentTime;
      const osc = a.createOscillator();
      const gain = a.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain).connect(a.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }
    return {
      unlock: () => ctxAudio(),
      summon: () => { tone(392, 0.35, "triangle", 0.14, 784); tone(587.3, 0.45, "sine", 0.11, 880); },
      alignLock: () => { tone(523.25, 0.22, "sine", 0.15); setTimeout(() => tone(783.99, 0.38, "triangle", 0.16), 90); },
      starNode: (idx) => { const notes = [523.25, 659.25, 783.99, 1046.5]; tone(notes[idx % notes.length], 0.3, "sine", 0.16); },
      slash: (power) => {
        tone(240 * power, 0.18, "sawtooth", 0.12, 880);
        setTimeout(() => tone(120, 0.28, "triangle", 0.2, 48), 90);
      },
      monsterHurt: () => { tone(165, 0.22, "sawtooth", 0.16, 65); },
      monsterPulse: () => { tone(110, 0.35, "sawtooth", 0.11, 55); },
      ultimate: () => {
        tone(261.6, 0.55, "triangle", 0.16, 523.25);
        setTimeout(() => tone(523.25, 0.7, "sine", 0.18, 1046.5), 110);
        setTimeout(() => tone(95, 0.65, "sawtooth", 0.22, 38), 180);
      },
      victory: () => {
        [523.25, 659.25, 783.99, 1046.5].forEach((n, i) => {
          setTimeout(() => tone(n, 0.55, "triangle", 0.13), i * 110);
        });
      }
    };
  })();

  // 独立打开战斗页时在此播放 BGM；正式游戏嵌入 iframe 时由主页面统一播放，避免 autoplay 拦截与双重播放。
  let bgmAudio = null;
  if (CFG.scene.bgm && window.parent === window) {
    bgmAudio = new Audio(CFG.scene.bgm);
    bgmAudio.loop = true;
    bgmAudio.preload = "auto";
    bgmAudio.volume = CFG.scene.bgmVolume ?? 0.42;
  }
  let impactAudio = null;
  if (CFG.scene.impactSfx) {
    impactAudio = new Audio(CFG.scene.impactSfx);
    impactAudio.preload = "auto";
    impactAudio.volume = CFG.scene.impactVolume ?? 0.85;
  }
  function startBattleBgm() {
    if (bgmAudio && bgmAudio.paused) bgmAudio.play().catch(() => {});
  }
  function unlockBattleAudio() {
    SFX.unlock();
    startBattleBgm();
  }
  function playImpactSound() {
    if (!impactAudio) return;
    try {
      if (impactAudio.readyState >= 1) impactAudio.currentTime = 0;
      impactAudio.play().catch(() => {});
    } catch (_) {}
  }

  // ===== 通用精灵动作模组播放器（支持精灵表 / 多帧数组 / 自动兜底）=====
  class SpriteAnimator {
    constructor(entityCfg) {
      this.cfg = entityCfg;
      this.anims = {};
      this.current = "idle";
      this.frame = 0;
      this.timer = 0;
      this.finished = false;
      this.onComplete = null;
      this.hitFired = false;
      this.onHitFrame = null;

      for (const [name, def] of Object.entries(entityCfg.animations || {})) {
        const entry = {
          def,
          loaded: false,
          failed: false,
          img: null,
          frameImgs: []
        };
        if (Array.isArray(def.frames) && def.frames.length > 0) {
          let okCount = 0;
          def.frames.forEach((src, i) => {
            const im = new Image();
            im.onload = () => {
              okCount++;
              if (okCount === def.frames.length) entry.loaded = true;
            };
            im.onerror = () => { entry.failed = true; };
            im.src = src;
            entry.frameImgs[i] = im;
          });
        } else if (def.src) {
          const im = new Image();
          im.onload = () => { entry.loaded = true; };
          im.onerror = () => {
            entry.failed = true;
            console.info(`[SpriteAnimator] 未找到 ${def.src}，该动作(${name})将使用内置像素渲染。`);
          };
          im.src = def.src;
          entry.img = im;
        } else {
          entry.failed = true;
        }
        this.anims[name] = entry;
      }
    }

    play(name, { restart = false, onHitFrame = null, onComplete = null } = {}) {
      const target = this.anims[name] ? name : "idle";
      if (!restart && this.current === target && !this.finished) return;
      this.current = target;
      this.frame = 0;
      this.timer = 0;
      this.finished = false;
      this.hitFired = false;
      this.onHitFrame = onHitFrame;
      this.onComplete = onComplete;
    }

    getEntry() {
      const e = this.anims[this.current];
      if (e && e.loaded) return e;
      if (this.anims.idle && this.anims.idle.loaded) return this.anims.idle;
      return null;
    }

    update(dt) {
      const def = (this.anims[this.current] || this.anims.idle)?.def || { fps: 8, frameCount: 4, loop: true };
      const total = Array.isArray(def.frames) ? def.frames.length : (def.frameCount || 4);
      const fps = def.fps || 8;
      const frameDur = 1 / fps;

      if (!this.finished) {
        this.timer += dt;
        while (this.timer >= frameDur) {
          this.timer -= frameDur;
          this.frame++;
          const progress = this.frame / Math.max(1, total);
          if (!this.hitFired && this.onHitFrame && progress >= (def.hitProgress ?? 0.45)) {
            this.hitFired = true;
            this.onHitFrame();
          }
          if (this.frame >= total) {
            if (def.loop) {
              this.frame = 0;
            } else {
              this.frame = total - 1;
              this.finished = true;
              if (!this.hitFired && this.onHitFrame) {
                this.hitFired = true;
                this.onHitFrame();
              }
              const cb = this.onComplete;
              this.onComplete = null;
              if (cb) cb();
              break;
            }
          }
        }
      }
    }

    draw(context, x, y, { alpha = 1, flashWhite = 0, shakeX = 0, extraScale = 1 } = {}) {
      const entry = this.getEntry();
      if (!entry) return false; // 交由内置像素渲染器兜底

      const def = entry.def;
      const scale = (this.cfg.scale || 2) * extraScale;
      const anchorY = this.cfg.centered ? 0.5 : 1;
      context.save();
      context.globalAlpha = alpha;
      context.translate(Math.round(x + shakeX), Math.round(y));
      if (this.cfg.flipX) context.scale(-1, 1);

      if (flashWhite > 0) {
        context.filter = `brightness(${1 + flashWhite * 2.2})`;
      }

      if (entry.frameImgs.length > 0) {
        const im = entry.frameImgs[clamp(this.frame, 0, entry.frameImgs.length - 1)];
        const dw = im.naturalWidth * scale;
        const dh = im.naturalHeight * scale;
        context.drawImage(im, -dw * 0.5, -dh * anchorY, dw, dh);
      } else {
        const cols = def.cols || 1;
        const rows = def.rows || 1;
        const fw = entry.img.naturalWidth / cols;
        const fh = entry.img.naturalHeight / rows;
        const col = this.frame % cols;
        const row = def.row != null ? def.row : Math.floor(this.frame / cols) % rows;
        const dw = fw * scale;
        const dh = fh * scale;
        context.drawImage(entry.img, col * fw, row * fh, fw, fh, -dw * 0.5, -dh * anchorY, dw, dh);
      }
      context.restore();
      return true;
    }
  }

  // ===== 角色与怪物实例 =====
  const playerAnim = new SpriteAnimator(CFG.player);
  const monsterAnim = new SpriteAnimator(CFG.monster);

  const player = {
    x: -70,
    y: CFG.player.y,
    targetX: CFG.player.x,
    lungeX: 0,
    lanternBoost: 0
  };

  const monster = {
    x: CFG.monster.x,
    y: CFG.monster.y,
    targetX: CFG.monster.x,
    moveFromX: CFG.monster.x,
    moveElapsed: 0,
    moving: false,
    stepCount: 0,
    hp: CFG.monster.maxHp || 3,
    maxHp: CFG.monster.maxHp || 3,
    alpha: 0,
    flash: 0,
    shake: 0,
    shieldAlpha: 0,
    dissolve: 0,
    threatTimer: 0,
    lungeX: 0
  };

  // 可选自定义背景图
  let bgCustomImg = null;
  if (CFG.scene.bgImage) {
    const im = new Image();
    im.onload = () => { bgCustomImg = im; };
    im.src = CFG.scene.bgImage;
  }

  // ===== 星空与落叶环境数据 =====
  const bgStars = Array.from({ length: 110 }, () => ({
    x: Math.random() * W,
    y: Math.random() * (H * 0.62),
    r: 0.7 + Math.random() * 1.9,
    phase: Math.random() * Math.PI * 2,
    speed: 1.2 + Math.random() * 2.4
  }));

  const bgLeaves = Array.from({ length: 16 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    vx: -14 - Math.random() * 18,
    vy: 16 + Math.random() * 22,
    rot: Math.random() * Math.PI * 2,
    size: 4 + Math.random() * 4
  }));

  const particles = [];
  const projectiles = [];
  const impactBursts = [];
  const floatTexts = [];

  function spawnParticles(x, y, count, color, speedMin, speedMax, lifeMin = 0.4, lifeMax = 1.0, gravity = 0) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      particles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 2 + Math.random() * 4,
        color,
        life: 0,
        maxLife: lifeMin + Math.random() * (lifeMax - lifeMin),
        gravity
      });
    }
  }

  function addFloatText(x, y, text, color = "#ffd890", size = 28) {
    floatTexts.push({ x, y, text, color, size, life: 0, maxLife: 1.05 });
  }

  // ===== MediaPipe 手势识别引擎 =====
  const handState = {
    ready: false,
    visible: false,
    gesture: "NONE",       // OPEN_PALM | PINCH | POINT | OTHER | NONE
    isPinching: false,
    palmTilt: 0,           // 相对竖直方向的偏角（弧度，顺时针为正）
    palmDelta: 0,          // 单帧旋转角速度辅助
    prevPalmAngle: null,
    pinchRatio: 1,
    indexX: W * 0.5,       // 映射到 1152×648 的引导星坐标
    indexY: H * 0.45,
    landmarks: null,
    fps: 0,
    openSince: 0,          // 张掌起始时间戳：按真实时间计算，不受摄像头识别帧率影响
    openHold: 0,
    pinchHold: 0
  };

  let gestureRecognizer = null;
  let camStream = null;
  let handInitPending = false;
  let detectFrames = 0;
  let detectFpsTimer = performance.now();
  let lastVideoTime = -1;

  async function initHandTracking() {
    if (handInitPending) return;
    handInitPending = true;
    handState.ready = false;
    releaseCamera();
    statusEl.style.opacity = 1;
    statusEl.textContent = "正在请求摄像头与星盘手势模块…";
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error("当前浏览器不支持摄像头 API");
      }
      camStream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: "user" },
        audio: false
      });
      camVideoEl.srcObject = camStream;
      await camVideoEl.play();

      const sources = [
        {
          module: CFG.mediapipe.localModule,
          wasm: CFG.mediapipe.localWasm,
          model: CFG.mediapipe.localModel
        },
        {
          module: CFG.mediapipe.cdnModule,
          wasm: CFG.mediapipe.cdnWasm,
          model: CFG.mediapipe.cdnModel
        }
      ];
      let lastErr = null;
      for (const source of sources) {
        try {
          const visionMod = await import(source.module);
          const vision = await visionMod.FilesetResolver.forVisionTasks(source.wasm);
          for (const delegate of ["GPU", "CPU"]) {
            try {
              gestureRecognizer = await visionMod.GestureRecognizer.createFromOptions(vision, {
                baseOptions: { modelAssetPath: source.model, delegate },
                runningMode: "VIDEO",
                numHands: 1,
                minHandDetectionConfidence: 0.55,
                minHandPresenceConfidence: 0.5,
                minTrackingConfidence: 0.5
              });
              handState.ready = true;
              statusEl.textContent = "🖐 手势控制已就绪（按 C 隐藏小窗）";
              camWrapEl.classList.remove("hidden");
              return;
            } catch (err) {
              lastErr = err;
            }
          }
        } catch (err) {
          lastErr = err;
        }
      }
      throw lastErr || new Error("手势模型加载失败");
    } catch (err) {
      console.warn("[BattleGesture] 摄像头或 MediaPipe 初始化失败，已启用键鼠兜底：", err);
      releaseCamera();
      statusEl.textContent = "手势控制不可用 · 已开启键鼠兜底（点击重试）";
      camWrapEl.classList.add("hidden");
    } finally {
      handInitPending = false;
    }
  }

  statusEl.addEventListener("click", () => {
    if (!handState.ready) {
      camWrapEl.classList.remove("hidden");
      initHandTracking();
    }
  });

  function releaseCamera() {
    if (camStream) camStream.getTracks().forEach((t) => t.stop());
    camStream = null;
    camVideoEl.srcObject = null;
    handState.ready = false;
    handState.visible = false;
    handState.gesture = "NONE";
    handState.openSince = 0;
    handState.openHold = 0;
    handState.pinchHold = 0;
    lastVideoTime = -1;
    if (gestureRecognizer && gestureRecognizer.close) {
      try { gestureRecognizer.close(); } catch (_) {}
    }
    gestureRecognizer = null;
  }
  window.addEventListener("beforeunload", releaseCamera);
  window.addEventListener("pagehide", releaseCamera);

  function processHandLandmarks(lm, dt, recognizedGesture) {
    handState.visible = true;
    handState.landmarks = lm;

    const wrist = lm[0];
    const middleMcp = lm[9];
    const palmSize = Math.max(0.05, dist2D(wrist, middleMcp));

    // 捏合判断（带迟滞防抖）
    const pinchRatio = dist2D(lm[4], lm[8]) / palmSize;
    handState.pinchRatio = pinchRatio;
    if (!handState.isPinching && pinchRatio < 0.35) handState.isPinching = true;
    else if (handState.isPinching && pinchRatio > 0.47) handState.isPinching = false;

    // 各手指伸直状态
    const isExt = (pip, tip) => dist2D(lm[tip], wrist) > dist2D(lm[pip], wrist) * 1.11;
    const indexExt = isExt(6, 8);
    const middleExt = isExt(10, 12);
    const ringExt = isExt(14, 16);
    const pinkyExt = isExt(18, 20);
    const extCount = (indexExt ? 1 : 0) + (middleExt ? 1 : 0) + (ringExt ? 1 : 0) + (pinkyExt ? 1 : 0);

    // 手掌倾角（镜像坐标系下：竖直向上为 0，顺时针向右歪为正）
    const dx = (1 - middleMcp.x) - (1 - wrist.x);
    const dy = middleMcp.y - wrist.y;
    const rawAngle = Math.atan2(dy, dx); // 竖直向上 = -PI/2
    const tilt = normalizeAngle(rawAngle + Math.PI / 2);
    handState.palmTilt = lerp(handState.palmTilt, tilt, 0.35);

    if (handState.prevPalmAngle !== null) {
      let d = normalizeAngle(rawAngle - handState.prevPalmAngle);
      if (Math.abs(d) > 0.55) d = 0;
      handState.palmDelta = d;
    } else {
      handState.palmDelta = 0;
    }
    handState.prevPalmAngle = rawAngle;

    // 引导星坐标（舒适区 [0.16, 0.84] 映射到全屏，减少手臂大幅伸展）
    const mx = clamp(((1 - lm[8].x) - 0.16) / 0.68, 0, 1) * W;
    const my = clamp((lm[8].y - 0.14) / 0.72, 0, 1) * H;
    handState.indexX = lerp(handState.indexX, mx, 0.35);
    handState.indexY = lerp(handState.indexY, my, 0.35);

    // 明确的张掌动作优先结束捏合；避免第三式蓄力后被捏合迟滞锁住。
    const recognized = recognizedGesture && recognizedGesture.score >= 0.6
      ? recognizedGesture.categoryName
      : null;
    const confidentOpen = recognized === "Open_Palm" && extCount >= 3;
    if (confidentOpen) handState.isPinching = false;
    if (handState.isPinching) {
      handState.gesture = "PINCH";
    } else if (confidentOpen || recognized === "Open_Palm" || extCount >= 4) {
      handState.gesture = "OPEN_PALM";
    } else if (recognized === "Pointing_Up" || (indexExt && !ringExt && !pinkyExt)) {
      handState.gesture = "POINT";
    } else {
      handState.gesture = "OTHER";
    }

    // openHold 使用真实时间戳；识别只有 10fps 时也能在下一渲染帧及时响应。
    const openNow = performance.now();
    if (handState.gesture === "OPEN_PALM") {
      if (!handState.openSince) handState.openSince = openNow;
      handState.openHold = (openNow - handState.openSince) / 1000;
    } else {
      handState.openSince = 0;
      handState.openHold = 0;
    }
    handState.pinchHold = handState.gesture === "PINCH" ? handState.pinchHold + dt : 0;
  }

  function updateHandTracking(dt) {
    if (!gestureRecognizer || camVideoEl.readyState < 2) return;
    if (camVideoEl.currentTime === lastVideoTime) return;
    lastVideoTime = camVideoEl.currentTime;

    const now = performance.now();
    let res;
    try {
      res = gestureRecognizer.recognizeForVideo(camVideoEl, now);
    } catch (err) {
      console.warn("[BattleGesture] 手势识别失败，已切换键鼠兜底：", err);
      releaseCamera();
      statusEl.textContent = "手势识别中断 · 已开启键鼠兜底（点击重试）";
      camWrapEl.classList.add("hidden");
      return;
    }
    detectFrames++;
    if (now - detectFpsTimer >= 500) {
      handState.fps = Math.round((detectFrames * 1000) / (now - detectFpsTimer));
      detectFrames = 0;
      detectFpsTimer = now;
    }

    camOverlayCtx.clearRect(0, 0, 160, 120);
    if (res.landmarks && res.landmarks.length > 0) {
      const lm = res.landmarks[0];
      const recognized = res.gestures && res.gestures[0] && res.gestures[0][0];
      processHandLandmarks(lm, dt, recognized);
      drawCamSkeleton(lm);
    } else {
      handState.visible = false;
      handState.gesture = "NONE";
      handState.isPinching = false;
      handState.prevPalmAngle = null;
      handState.palmDelta = 0;
      handState.openSince = 0;
      handState.openHold = 0;
      handState.pinchHold = 0;
    }
  }

  function drawCamSkeleton(lm) {
    const pairs = [
      [0, 1], [1, 2], [2, 3], [3, 4],
      [0, 5], [5, 6], [6, 7], [7, 8],
      [0, 9], [9, 10], [10, 11], [11, 12],
      [0, 13], [13, 14], [14, 15], [15, 16],
      [0, 17], [17, 18], [18, 19], [19, 20],
      [5, 9], [9, 13], [13, 17]
    ];
    camOverlayCtx.strokeStyle = "rgba(255, 216, 144, 0.7)";
    camOverlayCtx.lineWidth = 1.5;
    camOverlayCtx.beginPath();
    for (const [a, b] of pairs) {
      camOverlayCtx.moveTo((1 - lm[a].x) * 160, lm[a].y * 120);
      camOverlayCtx.lineTo((1 - lm[b].x) * 160, lm[b].y * 120);
    }
    camOverlayCtx.stroke();

    camOverlayCtx.fillStyle = "#ffe89e";
    for (const p of lm) {
      camOverlayCtx.beginPath();
      camOverlayCtx.arc((1 - p.x) * 160, p.y * 120, 2, 0, Math.PI * 2);
      camOverlayCtx.fill();
    }
  }

  // ===== 键鼠兜底输入 =====
  const keys = {};
  const pointer = { x: W * 0.5, y: H * 0.45, down: false, justClicked: false };
  let kbOpenTrigger = false;
  let kbPinchTrigger = false;
  let wheelSpin = 0;
  let paused = false;

  window.addEventListener("keydown", (e) => {
    unlockBattleAudio();
    keys[e.code] = true;

    if (e.code === "Escape") {
      paused = !paused;
      tutorialEl.classList.toggle("hidden", !paused);
      return;
    }
    if (e.code === "KeyV") {
      debugEl.classList.toggle("hidden");
      return;
    }
    if (e.code === "KeyC") {
      camWrapEl.classList.toggle("hidden");
      return;
    }
    if (e.code === "Space" || e.code === "Enter") kbOpenTrigger = true;
    if (e.code === "KeyJ" || e.code === "KeyE") kbPinchTrigger = true;
  });

  window.addEventListener("keyup", (e) => { keys[e.code] = false; });

  canvas.addEventListener("pointermove", (e) => {
    const r = canvas.getBoundingClientRect();
    pointer.x = clamp((e.clientX - r.left) / uiScale, 0, W);
    pointer.y = clamp((e.clientY - r.top) / uiScale, 0, H);
  });

  canvas.addEventListener("pointerdown", () => {
    unlockBattleAudio();
    pointer.down = true;
    pointer.justClicked = true;
  });

  window.addEventListener("pointerup", () => { pointer.down = false; });

  canvas.addEventListener("wheel", (e) => {
    wheelSpin += Math.sign(e.deltaY) * 0.28;
  }, { passive: true });

  tutorialEl.addEventListener("click", () => {
    paused = false;
    tutorialEl.classList.add("hidden");
  });

  // ===== 星盘与六回合战斗状态机 =====
  const astrolabe = {
    cx: 576,
    cy: 292,
    radius: 148,
    alpha: 0,
    scale: 0.4,
    ringAngle: 0,
    targetAngle: 0,
    innerSpin: 0,
    alignedHold: 0,
    aligned: false,
    charge: 0,
    constellationIdx: 0,
    nodes: []
  };

  let state = "intro";
  let stateTime = 0;
  let elapsedBattle = 0;
  let hitStop = 0;
  let screenShake = 0;
  let flashOverlay = 0;
  let attackSpec = null;
  let clearTimeSec = 0;
  let currentRound = 1;
  let trialOrder = [];
  let trialMode = "";
  let trialAlignStep = 0;
  let trialTargetAngles = [];
  const TRIAL_TYPES = ["align", "trace", "charge"];
  const BATTLE_INTRO_LINE = "不好，是吞噬光明的暗影怪物，原来是他导致小镇的灯光熄灭了，只要击败他，一切就会好起来的！";
  const BATTLE_VICTORY_LINE = "太好了，看来姐姐教我的魔法我还没忘。前面就是长明灯塔了，姐姐，等着我。";

  function setBanner(title, prompt, cueIcon, cueText) {
    stageTitleEl.textContent = title;
    stagePromptEl.textContent = prompt;
    if (cueText) {
      cueBoxEl.classList.remove("hidden");
      cueIconEl.textContent = cueIcon;
      cueTextEl.textContent = cueText;
    } else {
      cueBoxEl.classList.add("hidden");
    }
  }

  function updateHpUI() {
    bossHpTextEl.textContent = `${monster.hp} / ${monster.maxHp}`;
    const hpRatio = monster.maxHp > 0 ? monster.hp / monster.maxHp : 0;
    const activeSegments = Math.ceil(hpRatio * bossSegEls.length);
    bossSegEls.forEach((seg, idx) => {
      seg.classList.toggle("active", idx < activeSegments);
    });
  }

  function showDialogue(text) {
    dlgTextEl.textContent = text;
    dlgUiEl.classList.remove("hidden");
  }

  function hideDialogue() {
    dlgUiEl.classList.add("hidden");
  }

  // 每次攻击只推进一步；六步到达安全边界，绝不穿过主角。
  function advanceMonsterStep() {
    const maxSteps = CFG.monster.maxSteps ?? 6;
    if (monster.hp <= 0 || state === "monster_death" || monster.stepCount >= maxSteps) return;
    const step = CFG.monster.stepX ?? 62.5;
    const minX = CFG.monster.minX ?? 520;
    monster.stepCount++;
    const nextX = Math.max(minX, CFG.monster.x - monster.stepCount * step);
    monster.moveFromX = monster.x;
    monster.targetX = nextX;
    monster.moveElapsed = 0;
    monster.moving = true;
  }

  function updateMonsterApproach(dt) {
    // 第六击命中后仍让最后一步走完，再进入死亡动画；其他状态死亡即停止。
    if (!monster.moving || state === "monster_death" || (monster.hp <= 0 && state !== "hero_attack")) return;
    monster.moveElapsed += dt;
    const progress = clamp(monster.moveElapsed / (CFG.monster.moveDuration || 1.35), 0, 1);
    const eased = progress * progress * (3 - 2 * progress);
    monster.x = lerp(monster.moveFromX, monster.targetX, eased);

    const actionLocked = (monsterAnim.current === "hurt" || monsterAnim.current === "attack") && !monsterAnim.finished;
    if (progress < 1) {
      if (!actionLocked && monsterAnim.current !== "walk") monsterAnim.play("walk");
    } else {
      monster.x = monster.targetX;
      monster.moving = false;
      if (monsterAnim.current === "walk") monsterAnim.play("idle");
    }
  }

  function resetBattle() {
    state = "intro";
    stateTime = 0;
    elapsedBattle = 0;
    hitStop = 0;
    screenShake = 0;
    flashOverlay = 0;
    attackSpec = null;
    clearTimeSec = 0;
    currentRound = 1;
    trialOrder = shuffled(TRIAL_TYPES);
    trialMode = "";
    trialAlignStep = 0;
    trialTargetAngles = [];
    paused = false;
    kbOpenTrigger = false;
    kbPinchTrigger = false;
    wheelSpin = 0;
    pointer.down = false;
    pointer.justClicked = false;
    tutorialEl.classList.add("hidden");
    resultBtnEl.disabled = false;

    timerTextEl.textContent = CFG.timeLimitSec.toFixed(1) + "s";
    timerFillEl.style.width = "100%";
    timerFillEl.classList.remove("danger");

    player.x = -70;
    player.lungeX = 0;
    player.lanternBoost = 0;
    playerAnim.play("walk", { restart: true });

    monster.x = CFG.monster.x;
    monster.targetX = CFG.monster.x;
    monster.moveFromX = CFG.monster.x;
    monster.moveElapsed = 0;
    monster.moving = false;
    monster.stepCount = 0;
    monster.hp = monster.maxHp;
    monster.alpha = 0;
    monster.flash = 0;
    monster.shake = 0;
    monster.shieldAlpha = 0;
    monster.dissolve = 0;
    monster.threatTimer = 0;
    monster.lungeX = 0;
    monsterAnim.play("idle", { restart: true });

    astrolabe.alpha = 0;
    astrolabe.scale = 0.4;
    astrolabe.ringAngle = 0;
    astrolabe.targetAngle = 0;
    astrolabe.aligned = false;
    astrolabe.alignedHold = 0;
    astrolabe.charge = 0;
    astrolabe.nodes = [];

    particles.length = 0;
    projectiles.length = 0;
    impactBursts.length = 0;
    floatTexts.length = 0;

    updateHpUI();
    hideDialogue();
    resultOverlayEl.classList.add("hidden");
    setBanner("幽林决战 · 六回合灯火试炼", "暗影逼近，准备以星盘引光！", "", "");
  }

  function shuffled(values) {
    const result = [...values];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  function randomRingOffset() {
    return (Math.random() < 0.5 ? -1 : 1) * (1.35 + Math.random() * 1.3);
  }

  function makeRandomNodes(count) {
    const startAngle = Math.random() * Math.PI * 2;
    const nodes = Array.from({ length: count }, (_, idx) => {
      const angle = startAngle + idx * Math.PI * 2 / count + (Math.random() - 0.5) * 0.28;
      const radius = 94 + Math.random() * 40;
      return {
        x: astrolabe.cx + Math.cos(angle) * radius,
        y: astrolabe.cy + Math.sin(angle) * radius * 0.76,
        lit: false,
        pulse: 0,
        charge: 0
      };
    });
    return shuffled(nodes);
  }

  function enterStage1Summon() {
    currentRound = 1;
    state = "stage1_summon";
    stateTime = 0;
    hideDialogue();
    playerAnim.play("idle");
    setBanner("第一回合 · 星盘初启", "召唤十二星座星盘，点燃灯芯之光", "🖐", "张开手掌召唤星盘");
  }

  function enterStage1Align() {
    state = "stage1_align";
    stateTime = 0;
    astrolabe.targetAngle = 0;
    astrolabe.ringAngle = 1.9;
    astrolabe.aligned = false;
    astrolabe.alignedHold = 0;
    astrolabe.constellationIdx = 0;
    SFX.summon();
    spawnParticles(astrolabe.cx, astrolabe.cy, 38, "#ffd890", 60, 210, 0.5, 1.1);
    playerAnim.play("cast");
    setBanner("第一回合 · 星盘初启", "转动星盘，使金色光印对齐顶部星门", "🌀", "拧动手掌旋转星盘对齐");
  }

  function enterStage1Pinch() {
    state = "stage1_pinch";
    stateTime = 0;
    astrolabe.aligned = true;
    astrolabe.ringAngle = astrolabe.targetAngle;
    SFX.alignLock();
    spawnParticles(astrolabe.cx, astrolabe.cy - astrolabe.radius, 28, "#fff2b2", 50, 180);
    setBanner("第一回合 · 星光已成", "星盘共振完成，立刻发动攻击！", "🤏", "拇指 + 食指捏合释放星斩！");
  }

  function enterStage2Trace() {
    currentRound = 2;
    state = "stage2_trace";
    stateTime = 0;
    astrolabe.aligned = false;
    astrolabe.constellationIdx = 4;
    monster.shieldAlpha = 1;
    astrolabe.nodes = [
      { x: 454, y: 312, lit: false, pulse: 0, charge: 0 },
      { x: 576, y: 186, lit: false, pulse: 0, charge: 0 },
      { x: 698, y: 312, lit: false, pulse: 0, charge: 0 }
    ];
    playerAnim.play("cast");
    setBanner("第二回合 · 破暗星轨", "怪物张开了暗影护盾！依次点亮 3 颗星节点", "☝️", "伸出食指依次点亮 3 颗星");
  }

  function enterStage2Pinch() {
    state = "stage2_pinch";
    stateTime = 0;
    SFX.alignLock();
    setBanner("第二回合 · 星轨连结", "三颗星节点全部点亮，击碎暗影盾！", "🤏", "拇指 + 食指捏合发动破盾斩！");
  }

  function enterRandomTrial(round) {
    currentRound = round;
    trialMode = trialOrder[round - 3];
    trialAlignStep = 0;
    trialTargetAngles = [];
    astrolabe.nodes = [];
    astrolabe.aligned = false;
    astrolabe.alignedHold = 0;
    astrolabe.charge = 0;
    astrolabe.alpha = 1;
    astrolabe.constellationIdx = 2 + round;
    monster.shieldAlpha = 0;
    playerAnim.play("cast");

    if (trialMode === "align") {
      state = "trial_align";
      trialTargetAngles = [normalizeAngle(Math.random() * Math.PI * 2), normalizeAngle(Math.random() * Math.PI * 2)];
      astrolabe.targetAngle = trialTargetAngles[0];
      astrolabe.ringAngle = normalizeAngle(astrolabe.targetAngle + randomRingOffset());
      setBanner(`第${round}回合 · 双环校准`, "连续完成两次随机星门校准（第 1 / 2 次）", "🌀", "拧动手掌，让光印对准随机星门");
    } else if (trialMode === "trace") {
      state = "trial_trace";
      astrolabe.nodes = makeRandomNodes(4);
      monster.shieldAlpha = 1;
      setBanner(`第${round}回合 · 四点星序`, "星轨已随机重排，按 1 → 4 点亮四颗星", "☝️", "伸出食指，按数字顺序连接四颗星");
    } else {
      state = "trial_charge";
      astrolabe.targetAngle = 0;
      astrolabe.nodes = makeRandomNodes(3);
      setBanner(`第${round}回合 · 星核蓄能`, "将引导星移到当前星核，保持捏合逐颗蓄能", "🤏", "靠近发光星核并捏合，点亮全部 3 颗星核");
    }
    stateTime = 0;
  }

  function completeTrialAlignment() {
    SFX.alignLock();
    spawnParticles(astrolabe.cx, astrolabe.cy - astrolabe.radius, 22, "#fff2b2", 50, 180);
    trialAlignStep++;
    astrolabe.alignedHold = 0;
    if (trialAlignStep < trialTargetAngles.length) {
      astrolabe.targetAngle = trialTargetAngles[trialAlignStep];
      astrolabe.ringAngle = normalizeAngle(astrolabe.targetAngle + randomRingOffset());
      setBanner(`第${currentRound}回合 · 双环校准`, "第一环已锁定，继续校准第二道随机星门（第 2 / 2 次）", "🌀", "再次拧动星盘，对齐新的金色星门");
    } else {
      enterTrialPinch("双环共振完成，释放校准星光！");
    }
  }

  function enterTrialPinch(prompt = "星轨连结完成，释放星光！") {
    state = "trial_pinch";
    stateTime = 0;
    astrolabe.aligned = true;
    astrolabe.ringAngle = astrolabe.targetAngle;
    SFX.alignLock();
    setBanner(`第${currentRound}回合 · 星火将发`, prompt, "🤏", "拇指 + 食指捏合发动星光攻击！");
  }

  function enterTrialRelease() {
    state = "trial_release";
    stateTime = 0;
    astrolabe.charge = 1;
    SFX.summon();
    setBanner(`第${currentRound}回合 · 星核迸发`, "三颗星核已满，张开手掌释放能量！", "🖐", "明确张开手掌，释放星核魔法！");
  }

  function enterStage6Align() {
    currentRound = 6;
    state = "stage6_align";
    stateTime = 0;
    astrolabe.nodes = [];
    astrolabe.targetAngle = 0;
    astrolabe.ringAngle = -2.2;
    astrolabe.aligned = false;
    astrolabe.alignedHold = 0;
    astrolabe.charge = 0;
    astrolabe.constellationIdx = 8;
    monster.shieldAlpha = 0;
    playerAnim.play("cast");
    setBanner("第六回合 · 终焉星盘", "最后一击！对齐终焉星环凝聚全灯之力", "🌀", "拧动手掌对齐终焉星环");
  }

  function enterStage6Charge() {
    state = "stage6_charge";
    stateTime = 0;
    astrolabe.aligned = true;
    astrolabe.ringAngle = astrolabe.targetAngle;
    astrolabe.charge = 0;
    SFX.alignLock();
    setBanner("终式 · 聚光蓄力", "保持捏合将星盘光束压缩进油灯！", "🤏", "保持捏合蓄力（0.65 秒）");
  }

  function enterStage6Release() {
    state = "stage6_release";
    stateTime = 0;
    astrolabe.charge = 1;
    SFX.summon();
    setBanner("终式 · 灯火终结", "能量已满！向怪物释放最后的灯火！", "🖐", "张开手掌释放终结技！");
  }

  function triggerHeroAttack(power, nextState) {
    advanceMonsterStep();
    currentRound = power;
    state = "hero_attack";
    stateTime = 0;
    const isFinal = power >= 6;
    attackSpec = {
      power,
      nextState,
      impacted: false,
      done: false,
      duration: isFinal ? 2.35 : 1.15
    };
    setBanner(
      isFinal ? "终结 · 最后的灯火！" : `第 ${power} 次星光斩击！`,
      isFinal ? "星盘爆发，贯穿幽林暗影！" : "烬挥灯引光，直击暗影核心！",
      "", ""
    );

    if (isFinal) SFX.ultimate();
    else SFX.slash(power);

    // 播放主角攻击动作模组；在 hitProgress 帧触发打击反馈
    player.lungeX = 0;
    playerAnim.play("attack", {
      restart: true,
      onHitFrame: () => applyHeroImpact(),
      onComplete: () => {
        playerAnim.play("idle");
      }
    });

    // 梭形魔法弹在 0.38 秒抵达怪物，与伤害、音效和命中爆发同帧发生。
    projectiles.push({
      power,
      t: 0,
      travel: 0.38,
      dur: isFinal ? 1.25 : 0.82,
      seed: Math.random() * Math.PI * 2,
      arc: isFinal ? 18 : 42,
      x0: player.x + 55,
      y0: player.y - 78,
      x1: monster.x - 10,
      y1: monster.y - 95
    });
  }

  function applyHeroImpact() {
    if (!attackSpec || attackSpec.impacted) return;
    attackSpec.impacted = true;

    const isFinal = attackSpec.power >= 6;
    const configuredDamage = CFG.player.attackDamages?.[attackSpec.power - 1] ?? monster.hp;
    const damage = Math.min(monster.hp, configuredDamage);
    monster.hp = Math.max(0, monster.hp - damage);
    updateHpUI();

    monster.flash = 1.0;
    monster.shake = isFinal ? 22 : 14;
    monster.shieldAlpha = 0;
    hitStop = isFinal ? 0.13 : 0.08;
    screenShake = isFinal ? 20 : 11;
    flashOverlay = isFinal ? 0.38 : 0.16;

    playImpactSound();
    impactBursts.push({
      x: monster.x - 10,
      y: monster.y - 95,
      t: 0,
      dur: isFinal ? 1.05 : 0.78,
      power: attackSpec.power
    });
    spawnParticles(monster.x, monster.y - 95, isFinal ? 85 : 42, "#ffd890", 90, isFinal ? 380 : 260, 0.45, 1.25);
    spawnParticles(monster.x, monster.y - 95, isFinal ? 55 : 24, "#d38aff", 70, 290, 0.5, 1.3);
    addFloatText(
      monster.x, monster.y - 170,
      isFinal ? `星火终结 -${damage}!` : (attackSpec.power === 2 ? `破盾星雷 -${damage}!` : `月光星斩 -${damage}!`),
      isFinal ? "#fff0a6" : "#ffd890",
      isFinal ? 34 : 26
    );

    // 新素材没有受伤动作时保留当前待机/走动，仅用白光、震动和粒子反馈。
    if (monster.hp > 0 && CFG.monster.animations.hurt) {
      monsterAnim.play("hurt", {
        restart: true,
        onComplete: () => { if (monster.hp > 0) monsterAnim.play("idle"); }
      });
    }
  }

  function enterMonsterDeath() {
    state = "monster_death";
    stateTime = 0;
    clearTimeSec = Math.max(1, elapsedBattle);
    monster.moving = false;
    monster.targetX = monster.x;
    monster.moveFromX = monster.x;
    monster.lungeX = 0;
    monster.alpha = 1;
    monster.dissolve = 0;
    monsterAnim.play("death", { restart: true });
    SFX.victory();
    spawnParticles(monster.x, monster.y - 95, 110, "#ffd890", 40, 260, 0.8, 2.0, -35);
    spawnParticles(monster.x, monster.y - 95, 80, "#b87cff", 30, 220, 0.9, 2.1, -25);
    setBanner("暗影消散", "噬灯暗影已化作星尘……", "", "");
  }

  function enterVictory() {
    state = "victory";
    stateTime = 0;
    showDialogue(BATTLE_VICTORY_LINE);
    setBanner("往右走 → 前往长明灯塔", `战斗完成 · 用时 ${clearTimeSec.toFixed(1)} 秒`, "", "");
  }

  function showVictoryCard() {
    state = "victory_card";
    stateTime = 0;
    hideDialogue();
    resultTitleEl.textContent = "往右走 → 前往长明灯塔";
    resultSubEl.textContent = `战斗完成 · 总用时 ${clearTimeSec.toFixed(1)} 秒 / ${CFG.timeLimitSec} 秒`;
    const embedded = window.parent !== window;
    resultBtnEl.textContent = embedded ? "正在前往长明灯塔…" : "🖐 张开手掌 / 点击再战一次";
    resultBtnEl.disabled = embedded;
    resultOverlayEl.classList.remove("hidden");
  }

  function enterTimeout() {
    state = "timeout";
    stateTime = 0;
    hideDialogue();
    cueBoxEl.classList.add("hidden");
    resultTitleEl.textContent = "灯芯余燃已尽";
    resultSubEl.textContent = "暗影暂时逼退了光亮，重新点亮星盘再试一次吧";
    resultBtnEl.textContent = "🖐 张开手掌 / 点击重新挑战";
    resultOverlayEl.classList.remove("hidden");
  }

  function finishOrRetry() {
    if (state === "victory_card") {
      state = "finished";
      stateTime = 0;
      resultBtnEl.disabled = true;
      releaseCamera();
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({
          type: "battle-complete",
          clearTime: Number(clearTimeSec.toFixed(2))
        }, "*");
      } else {
        resetBattle();
      }
    } else if (state === "timeout") {
      resetBattle();
    }
  }

  resultBtnEl.addEventListener("click", finishOrRetry);

  // ===== 旋转星盘辅助（同时支持手势拧转 + 键盘/滚轮）=====
  function applyAstrolabeRotation(dt) {
    let omega = 0;
    if (handState.visible && !handState.isPinching) {
      // 倾斜手掌持续顺/逆时针旋转（舒适死区 ±11°），并叠加瞬时拧动增量
      const dead = 0.19;
      if (Math.abs(handState.palmTilt) > dead) {
        const eff = Math.sign(handState.palmTilt) * (Math.abs(handState.palmTilt) - dead);
        omega += clamp(eff * 2.55, -2.5, 2.5);
      }
      astrolabe.ringAngle += handState.palmDelta * 0.75;
    }

    if (keys["ArrowRight"] || keys["KeyD"]) omega += 2.3;
    if (keys["ArrowLeft"] || keys["KeyA"]) omega -= 2.3;
    if (wheelSpin !== 0) {
      astrolabe.ringAngle += wheelSpin;
      wheelSpin = 0;
    }

    // 接近当前目标星门时提供轻微磁吸阻尼，让随机角度也能稳定对齐。
    const err = normalizeAngle(astrolabe.ringAngle - astrolabe.targetAngle);
    if (Math.abs(err) < 0.34 && Math.abs(omega) < 1.2) {
      omega *= 0.45;
      astrolabe.ringAngle = lerp(astrolabe.ringAngle, astrolabe.ringAngle - err, dt * 3.5);
    }

    astrolabe.ringAngle = normalizeAngle(astrolabe.ringAngle + omega * dt);
    return Math.abs(normalizeAngle(astrolabe.ringAngle - astrolabe.targetAngle));
  }

  // ===== 主循环 Update =====
  function update(dt) {
    updateHandTracking(dt);

    // 调试信息更新
    if (!debugEl.classList.contains("hidden")) {
      gdGestureEl.textContent = `手势：${handState.gesture}`;
      gdTiltEl.textContent = `倾角：${Math.round((handState.palmTilt * 180) / Math.PI)}°`;
      gdPinchEl.textContent = `捏合比：${handState.visible ? handState.pinchRatio.toFixed(2) : "—"}`;
      gdStateEl.textContent = `阶段：${state}`;
      gdFpsEl.textContent = `识别：${handState.fps} fps`;
    }

    if (paused) return;

    // 打击顿帧
    if (hitStop > 0) {
      hitStop -= dt;
      return;
    }

    stateTime += dt;
    astrolabe.innerSpin += dt * 0.55;
    screenShake = Math.max(0, screenShake - dt * 34);
    flashOverlay = Math.max(0, flashOverlay - dt * 1.8);
    monster.flash = Math.max(0, monster.flash - dt * 3.5);
    monster.shake = Math.max(0, monster.shake - dt * 42);
    monster.lungeX = lerp(monster.lungeX, 0, dt * 6);
    const chargingLight = state.startsWith("stage6") || state === "trial_charge" || state === "trial_release";
    player.lanternBoost = lerp(player.lanternBoost, chargingLight ? 1 : 0.35, dt * 3);

    // 120 秒战斗计时（仅在正式开战至怪物死亡前推进）
    const combatRunning =
      state.startsWith("stage") ||
      state.startsWith("trial_") ||
      state === "hero_attack";

    if (combatRunning) {
      elapsedBattle += dt;
      const remain = Math.max(0, CFG.timeLimitSec - elapsedBattle);
      timerTextEl.textContent = remain.toFixed(1) + "s";
      timerFillEl.style.width = `${(remain / CFG.timeLimitSec) * 100}%`;
      timerFillEl.classList.toggle("danger", remain <= 12);

      if (remain <= 0 && state !== "hero_attack") {
        enterTimeout();
        return;
      }

      // 保留暗影威慑反馈；没有攻击素材时不播放兜底动作，也不额外前冲。
      if (state !== "hero_attack") {
        monster.threatTimer += dt;
        if (monster.threatTimer >= 11.5) {
          monster.threatTimer = 0;
          screenShake = 6;
          SFX.monsterPulse();
          spawnParticles(monster.x - 45, monster.y - 90, 18, "#9b5eff", 80, 210, 0.35, 0.7);
          if (CFG.monster.animations.attack) {
            monster.lungeX = -38;
            monsterAnim.play("attack", {
              restart: true,
              onComplete: () => { if (monster.hp > 0) monsterAnim.play("idle"); }
            });
          }
        }
      }
    }

    // 统一读取手势/键鼠事件；两次摄像头识别之间也按真实时间更新张掌时长。
    if (handState.visible && handState.gesture === "OPEN_PALM" && handState.openSince) {
      handState.openHold = (performance.now() - handState.openSince) / 1000;
    }
    const openPressed = handState.openHold >= 0.25 || kbOpenTrigger || pointer.justClicked;
    const pinchPressed = handState.gesture === "PINCH" || kbPinchTrigger || pointer.justClicked;
    const pinchHeld = handState.gesture === "PINCH" || keys["KeyJ"] || keys["KeyE"] || pointer.down;

    // 各战斗阶段逻辑
    switch (state) {
      case "intro": {
        player.x = lerp(player.x, player.targetX, dt * 2.7);
        monster.alpha = clamp((stateTime - 0.5) / 1.1, 0, 1);
        if (Math.abs(player.x - player.targetX) < 6) {
          player.x = player.targetX;
          playerAnim.play("idle");
        }
        if (stateTime > 1.1 && dlgUiEl.classList.contains("hidden")) {
          showDialogue(BATTLE_INTRO_LINE);
        }
        if (stateTime >= 6.8 || (stateTime > 1.4 && (kbOpenTrigger || pointer.justClicked))) {
          enterStage1Summon();
        }
        break;
      }

      case "stage1_summon": {
        if (openPressed) enterStage1Align();
        break;
      }

      case "stage1_align": {
        astrolabe.alpha = lerp(astrolabe.alpha, 1, dt * 5);
        astrolabe.scale = lerp(astrolabe.scale, 1, dt * 5);
        const err = applyAstrolabeRotation(dt);
        if (err <= 0.30) {
          astrolabe.alignedHold += dt;
          if (astrolabe.alignedHold >= 0.24) enterStage1Pinch();
        } else {
          astrolabe.alignedHold = Math.max(0, astrolabe.alignedHold - dt * 2);
        }
        break;
      }

      case "stage1_pinch": {
        if (pinchPressed) triggerHeroAttack(1, "stage2_trace");
        break;
      }

      case "stage2_trace": {
        astrolabe.alpha = lerp(astrolabe.alpha, 0.85, dt * 4);
        astrolabe.ringAngle += dt * 0.18;
        const curX = handState.visible ? handState.indexX : pointer.x;
        const curY = handState.visible ? handState.indexY : pointer.y;
        const canPoint = !handState.visible || handState.gesture === "POINT" || handState.gesture === "OPEN_PALM";

        const nextIdx = astrolabe.nodes.findIndex((n) => !n.lit);
        if (nextIdx !== -1 && canPoint) {
          const node = astrolabe.nodes[nextIdx];
          if (Math.hypot(curX - node.x, curY - node.y) <= 66) {
            node.lit = true;
            node.pulse = 1;
            SFX.starNode(nextIdx);
            spawnParticles(node.x, node.y, 24, "#ffe799", 50, 175, 0.35, 0.85);
            if (astrolabe.nodes.every((n) => n.lit)) enterStage2Pinch();
          }
        }
        for (const n of astrolabe.nodes) n.pulse = Math.max(0, n.pulse - dt * 2);
        break;
      }

      case "stage2_pinch": {
        if (pinchPressed) triggerHeroAttack(2, "trial");
        break;
      }

      case "trial_align": {
        astrolabe.alpha = lerp(astrolabe.alpha, 1, dt * 5);
        const err = applyAstrolabeRotation(dt);
        if (err <= 0.30) {
          astrolabe.alignedHold += dt;
          if (astrolabe.alignedHold >= 0.24) completeTrialAlignment();
        } else {
          astrolabe.alignedHold = Math.max(0, astrolabe.alignedHold - dt * 2);
        }
        break;
      }

      case "trial_trace": {
        astrolabe.alpha = lerp(astrolabe.alpha, 0.9, dt * 4);
        astrolabe.ringAngle += dt * 0.12;
        const curX = handState.visible ? handState.indexX : pointer.x;
        const curY = handState.visible ? handState.indexY : pointer.y;
        const canPoint = !handState.visible || handState.gesture === "POINT" || handState.gesture === "OPEN_PALM";
        const nextIdx = astrolabe.nodes.findIndex((n) => !n.lit);
        if (nextIdx !== -1 && canPoint) {
          const node = astrolabe.nodes[nextIdx];
          if (Math.hypot(curX - node.x, curY - node.y) <= 58) {
            node.lit = true;
            node.pulse = 1;
            SFX.starNode(nextIdx);
            spawnParticles(node.x, node.y, 26, "#9ef3ff", 50, 185, 0.35, 0.85);
            if (astrolabe.nodes.every((n) => n.lit)) enterTrialPinch("四星连线完成，击碎随机星轨！");
          }
        }
        for (const n of astrolabe.nodes) n.pulse = Math.max(0, n.pulse - dt * 2);
        break;
      }

      case "trial_charge": {
        const nextIdx = astrolabe.nodes.findIndex((n) => !n.lit);
        const curX = handState.visible ? handState.indexX : pointer.x;
        const curY = handState.visible ? handState.indexY : pointer.y;
        if (nextIdx !== -1) {
          const node = astrolabe.nodes[nextIdx];
          const nearCore = Math.hypot(curX - node.x, curY - node.y) <= 58;
          if (nearCore && pinchHeld) {
            node.charge = clamp(node.charge + dt / 0.45, 0, 1);
            astrolabe.charge = node.charge;
            if (Math.random() < 0.5) {
              const angle = Math.random() * Math.PI * 2;
              particles.push({
                x: node.x + Math.cos(angle) * 30,
                y: node.y + Math.sin(angle) * 30,
                vx: -Math.cos(angle) * 85,
                vy: -Math.sin(angle) * 85,
                r: 2.5,
                color: "#9ef3ff",
                life: 0,
                maxLife: 0.35,
                gravity: 0
              });
            }
            if (node.charge >= 1) {
              node.lit = true;
              node.pulse = 1;
              SFX.starNode(nextIdx);
              spawnParticles(node.x, node.y, 30, "#ffe799", 60, 200, 0.4, 0.9);
              if (astrolabe.nodes.every((n) => n.lit)) enterTrialRelease();
            }
          } else {
            node.charge = Math.max(0, node.charge - dt * 0.35);
            astrolabe.charge = node.charge;
          }
        }
        for (const n of astrolabe.nodes) n.pulse = Math.max(0, n.pulse - dt * 2);
        break;
      }

      case "trial_pinch": {
        if (pinchPressed) triggerHeroAttack(currentRound, currentRound === 5 ? "stage6_align" : "trial");
        break;
      }

      case "trial_release": {
        const burstOpen = (handState.visible && handState.gesture === "OPEN_PALM" && handState.openHold >= 0.06) || kbOpenTrigger || pointer.justClicked;
        if (burstOpen) triggerHeroAttack(currentRound, currentRound === 5 ? "stage6_align" : "trial");
        break;
      }

      case "stage6_align": {
        astrolabe.alpha = lerp(astrolabe.alpha, 1, dt * 5);
        const err = applyAstrolabeRotation(dt);
        if (err <= 0.32) {
          astrolabe.alignedHold += dt;
          if (astrolabe.alignedHold >= 0.22) enterStage6Charge();
        } else {
          astrolabe.alignedHold = Math.max(0, astrolabe.alignedHold - dt * 2);
        }
        break;
      }

      case "stage6_charge": {
        if (pinchHeld) {
          astrolabe.charge = clamp(astrolabe.charge + dt / 0.65, 0, 1);
          if (Math.random() < 0.65) {
            const ang = Math.random() * Math.PI * 2;
            const r = astrolabe.radius * (1.05 - astrolabe.charge * 0.4);
            particles.push({
              x: astrolabe.cx + Math.cos(ang) * r,
              y: astrolabe.cy + Math.sin(ang) * r,
              vx: -Math.cos(ang) * 190,
              vy: -Math.sin(ang) * 190,
              r: 3,
              color: "#ffe699",
              life: 0,
              maxLife: 0.42,
              gravity: 0
            });
          }
          if (astrolabe.charge >= 1) enterStage6Release();
        } else {
          astrolabe.charge = Math.max(0, astrolabe.charge - dt * 0.35);
        }
        break;
      }

      case "stage6_release": {
        const burstOpen = (handState.visible && handState.gesture === "OPEN_PALM" && handState.openHold >= 0.06) || kbOpenTrigger || pointer.justClicked;
        if (burstOpen) triggerHeroAttack(6, "monster_death");
        break;
      }

      case "hero_attack": {
        player.lungeX = Math.sin(clamp(stateTime / 0.55, 0, 1) * Math.PI) * (attackSpec.power >= 6 ? 64 : 42);
        if (!attackSpec.impacted && stateTime >= 0.38) applyHeroImpact();
        if (stateTime >= attackSpec.duration) {
          player.lungeX = 0;
          if (attackSpec.nextState === "stage2_trace") enterStage2Trace();
          else if (attackSpec.nextState === "trial") enterRandomTrial(currentRound + 1);
          else if (attackSpec.nextState === "stage6_align") enterStage6Align();
          else if (attackSpec.nextState === "monster_death") enterMonsterDeath();
        }
        break;
      }

      case "monster_death": {
        astrolabe.alpha = Math.max(0, astrolabe.alpha - dt * 0.75);
        astrolabe.scale += dt * 0.12;
        const deathDef = CFG.monster.animations.death || {};
        const deathDuration = (deathDef.frameCount || 16) / (deathDef.fps || 17);
        const deathFadeStart = deathDuration + 0.4;
        // 16 帧死亡动画完整播放并短暂停留，然后才淡出。
        monster.dissolve = clamp((stateTime - deathFadeStart) / 0.85, 0, 1);
        monster.alpha = Math.max(0, 1 - monster.dissolve);
        if (stateTime < deathFadeStart + 0.85 && Math.random() < 0.7) {
          spawnParticles(
            monster.x + (Math.random() - 0.5) * 90,
            monster.y - 30 - Math.random() * 140,
            2, Math.random() < 0.5 ? "#ffd890" : "#c78cff", 20, 95, 0.6, 1.3, -45
          );
        }
        if (stateTime >= deathFadeStart + 1.0) enterVictory();
        break;
      }

      case "victory": {
        if ((stateTime >= 1.2 && openPressed) || stateTime >= 5.2) showVictoryCard();
        break;
      }

      case "victory_card": {
        // 正式游戏胜利后无需再点“返回”；独立战斗页保留手动再战。
        if (window.parent !== window && stateTime >= 1.6) finishOrRetry();
        break;
      }
      case "timeout": {
        if (stateTime >= 0.8 && (handState.openHold >= 0.35 || kbOpenTrigger)) {
          finishOrRetry();
        }
        break;
      }
    }

    // 更新怪物逐步逼近、角色动画、落叶、粒子、斩击
    updateMonsterApproach(dt);
    playerAnim.update(dt);
    monsterAnim.update(dt);

    for (const lf of bgLeaves) {
      lf.x += lf.vx * dt;
      lf.y += lf.vy * dt;
      lf.rot += dt * 1.6;
      if (lf.y > H + 12 || lf.x < -12) {
        lf.x = Math.random() * (W + 140);
        lf.y = -14;
      }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life >= p.maxLife) particles.splice(i, 1);
    }

    for (let i = projectiles.length - 1; i >= 0; i--) {
      projectiles[i].t += dt;
      if (projectiles[i].t >= projectiles[i].dur) projectiles.splice(i, 1);
    }
    for (let i = impactBursts.length - 1; i >= 0; i--) {
      impactBursts[i].t += dt;
      if (impactBursts[i].t >= impactBursts[i].dur) impactBursts.splice(i, 1);
    }

    for (let i = floatTexts.length - 1; i >= 0; i--) {
      const f = floatTexts[i];
      f.life += dt;
      f.y -= dt * 42;
      if (f.life >= f.maxLife) floatTexts.splice(i, 1);
    }

    // 清除单帧触发标志
    kbOpenTrigger = false;
    kbPinchTrigger = false;
    pointer.justClicked = false;
  }

  // ===== 渲染模块 =====
  function drawBackground(time) {
    if (bgCustomImg) {
      ctx.drawImage(bgCustomImg, 0, 0, W, H);
      ctx.fillStyle = "rgba(8, 10, 28, 0.32)";
      ctx.fillRect(0, 0, W, H);
      return;
    }

    // 内置暮色幽林 + 星空背景（与灯芯镇美术色调一致）
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#0b1030");
    sky.addColorStop(0.42, "#24225b");
    sky.addColorStop(0.68, "#7e558d");
    sky.addColorStop(0.84, "#312352");
    sky.addColorStop(1, "#120f24");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // 远景微光灯塔剪影
    const lhGlow = ctx.createRadialGradient(W * 0.5, 290, 12, W * 0.5, 290, 220);
    lhGlow.addColorStop(0, "rgba(255, 214, 170, 0.32)");
    lhGlow.addColorStop(1, "rgba(255, 214, 170, 0)");
    ctx.fillStyle = lhGlow;
    ctx.fillRect(0, 0, W, H);

    // 闪烁星点
    for (const s of bgStars) {
      const a = 0.35 + 0.65 * Math.sin(time * s.speed + s.phase);
      ctx.fillStyle = `rgba(255, 245, 225, ${a.toFixed(2)})`;
      ctx.fillRect(Math.round(s.x), Math.round(s.y), Math.ceil(s.r), Math.ceil(s.r));
    }

    // 幽林远景树干剪影
    ctx.fillStyle = "#181538";
    const trunks = [70, 165, 310, 440, 725, 860, 995, 1085];
    for (const tx of trunks) {
      ctx.fillRect(tx, 0, 26, 530);
    }

    // 紫色石砖地面（贴合 tileset 风格）
    ctx.fillStyle = "#241936";
    ctx.fillRect(0, 524, W, H - 524);
    ctx.fillStyle = "#694d80";
    for (let gx = 0; gx < W; gx += 48) {
      ctx.fillRect(gx + 2, 524, 44, 18);
      ctx.fillStyle = "#4b3561";
      ctx.fillRect(gx + 2, 540, 44, 6);
      ctx.fillStyle = "#694d80";
    }

    // 发光荧光野花
    const flowers = [130, 355, 480, 665, 790, 1020];
    for (const fx of flowers) {
      const g = ctx.createRadialGradient(fx, 522, 1, fx, 522, 22);
      g.addColorStop(0, "rgba(255, 220, 110, 0.65)");
      g.addColorStop(1, "rgba(255, 220, 110, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(fx - 22, 500, 44, 44);
      ctx.fillStyle = "#ffe588";
      ctx.fillRect(fx - 2, 518, 5, 5);
    }

    // 飘落像素树叶
    ctx.fillStyle = "rgba(180, 210, 155, 0.42)";
    for (const lf of bgLeaves) {
      ctx.save();
      ctx.translate(lf.x, lf.y);
      ctx.rotate(lf.rot);
      ctx.fillRect(-lf.size, -lf.size * 0.5, lf.size * 2, lf.size);
      ctx.restore();
    }
  }

  // ===== 内置像素风兜底主角（当未配置外部图片时自动使用）=====
  function drawFallbackPlayer(x, y, time) {
    const bob = Math.sin(time * 6) * 2.5;
    const isAttacking = playerAnim.current === "attack";
    const isCasting = playerAnim.current === "cast";
    const px = Math.round(x);
    const py = Math.round(y + bob);

    ctx.save();
    // 地面阴影
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.beginPath();
    ctx.ellipse(px, y + 4, 28, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    // 白色长裙与棕色披肩
    ctx.fillStyle = "#f2eef7";
    ctx.fillRect(px - 18, py - 56, 36, 52);
    ctx.fillStyle = "#d9d0ea";
    ctx.fillRect(px - 22, py - 24, 44, 20);
    ctx.fillStyle = "#6e473b";
    ctx.fillRect(px - 19, py - 66, 38, 16);

    // 金色长发与脸部
    ctx.fillStyle = "#f6d27a";
    ctx.fillRect(px - 20, py - 92, 40, 38);
    ctx.fillStyle = "#ffe4d0";
    ctx.fillRect(px - 11, py - 84, 24, 20);
    ctx.fillStyle = "#4d2f28";
    ctx.fillRect(px + 2, py - 76, 4, 5);
    ctx.fillRect(px - 7, py - 76, 4, 5);

    // 尖顶女巫帽
    ctx.fillStyle = "#5c3932";
    ctx.fillRect(px - 30, py - 94, 60, 8);
    ctx.fillRect(px - 18, py - 112, 34, 18);
    ctx.fillRect(px - 10, py - 124, 18, 12);

    // 手提发光月牙油灯
    const lx = px + (isAttacking ? 46 : isCasting ? 36 : 30);
    const ly = py - (isAttacking ? 68 : isCasting ? 76 : 54);
    const lGlow = ctx.createRadialGradient(lx, ly, 4, lx, ly, 65 + player.lanternBoost * 45);
    lGlow.addColorStop(0, "rgba(255, 224, 128, 0.9)");
    lGlow.addColorStop(0.5, "rgba(255, 196, 92, 0.32)");
    lGlow.addColorStop(1, "rgba(255, 196, 92, 0)");
    ctx.fillStyle = lGlow;
    ctx.fillRect(lx - 110, ly - 110, 220, 220);

    ctx.fillStyle = "#5b3b24";
    ctx.fillRect(lx - 8, ly - 12, 16, 22);
    ctx.fillStyle = "#fff1a8";
    ctx.fillRect(lx - 5, ly - 8, 10, 14);
    ctx.restore();
  }

  // ===== 内置像素风兜底暗影怪物（当未配置外部图片时自动使用）=====
  function drawFallbackMonster(x, y, time) {
    if (monster.alpha <= 0.01) return;
    const hover = Math.sin(time * 3.4) * 9;
    const mx = Math.round(x + (Math.random() - 0.5) * monster.shake);
    const my = Math.round(y - 10 + hover);

    ctx.save();
    ctx.globalAlpha = monster.alpha;

    // 暗紫雾气光环
    const aura = ctx.createRadialGradient(mx, my - 88, 16, mx, my - 88, 120);
    aura.addColorStop(0, "rgba(155, 76, 255, 0.55)");
    aura.addColorStop(1, "rgba(50, 16, 96, 0)");
    ctx.fillStyle = aura;
    ctx.fillRect(mx - 120, my - 210, 240, 240);

    // 暗影斗篷主体
    const bodyColor = monster.flash > 0.2 ? "#ffffff" : "#221238";
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.moveTo(mx - 54, my - 18);
    ctx.quadraticCurveTo(mx - 62, my - 150, mx, my - 178);
    ctx.quadraticCurveTo(mx + 62, my - 150, mx + 54, my - 18);
    ctx.lineTo(mx + 26, my - 38);
    ctx.lineTo(mx, my - 12);
    ctx.lineTo(mx - 26, my - 38);
    ctx.closePath();
    ctx.fill();

    // 暗影双角
    ctx.fillStyle = monster.flash > 0.2 ? "#fff4cc" : "#5e2d9c";
    ctx.fillRect(mx - 38, my - 182, 12, 34);
    ctx.fillRect(mx + 26, my - 182, 12, 34);

    // 发光邪眼
    ctx.fillStyle = monster.hp === 1 ? "#ff4d7d" : "#e39dff";
    ctx.fillRect(mx - 24, my - 118, 14, 8);
    ctx.fillRect(mx + 8, my - 118, 14, 8);

    // 暗影护盾（第二阶段激活）
    if (monster.shieldAlpha > 0.05) {
      ctx.strokeStyle = `rgba(182, 118, 255, ${monster.shieldAlpha * 0.85})`;
      ctx.lineWidth = 4;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.arc(mx, my - 92, 92, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  // ===== 与点灯关卡统一的金色十二星座星盘 =====
  const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
  const ASTRO_MOTES = Array.from({ length: 22 }, (_, i) => ({
    rr: 0.22 + ((i * 37) % 89) / 100,
    a0: i * 2.399963,
    spd: (i % 2 ? -1 : 1) * (0.08 + (i % 5) * 0.025),
    tw: i * 0.83,
    sz: 1.5 + (i % 4) * 0.55
  }));

  function astroRing(r, rgb, width, alpha) {
    const layers = [[5, 0.08], [2.2, 0.24], [1, 0.9], [0.4, 0.8]];
    for (const [mult, a] of layers) {
      ctx.strokeStyle = mult === 0.4 ? `rgba(255, 246, 220, ${alpha * a})` : `rgba(${rgb}, ${alpha * a})`;
      ctx.lineWidth = Math.max(0.6, width * mult);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function astroLine(x1, y1, x2, y2, rgb, width, alpha) {
    const layers = [[5, 0.08], [2.2, 0.24], [1, 0.9], [0.4, 0.8]];
    for (const [mult, a] of layers) {
      ctx.strokeStyle = mult === 0.4 ? `rgba(255, 246, 220, ${alpha * a})` : `rgba(${rgb}, ${alpha * a})`;
      ctx.lineWidth = Math.max(0.6, width * mult);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  }

  function astroEllipseArc(rx, ry, rotation, a0, a1, rgb, width, alpha) {
    for (const [mult, a] of [[4, 0.10], [1.8, 0.3], [1, 0.95]]) {
      ctx.strokeStyle = `rgba(${rgb}, ${alpha * a})`;
      ctx.lineWidth = width * mult;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, rotation, a0, a1);
      ctx.stroke();
    }
  }

  function astroGlyph(text, x, y, size, rotation, alpha, hot = false, roman = false) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `${roman ? "" : "bold "}${size}px ${roman ? "Georgia" : "'Segoe UI Symbol', 'Noto Sans Symbols 2', serif"}`;
    if (hot) {
      ctx.shadowColor = "rgba(255, 214, 120, 0.9)";
      ctx.shadowBlur = size * 0.30;
    }
    ctx.fillStyle = hot ? "#fff8df" : "#ffda86";
    ctx.fillText(text, 0, 0);
    if (hot) ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  function drawAstrolabe(time) {
    if (astrolabe.alpha <= 0.01) return;
    const { cx, cy, radius: R } = astrolabe;
    const A = astrolabe.alpha;
    const gold = astrolabe.aligned ? 1 : 0;
    const pulse = 0.84 + 0.16 * Math.sin(time * 2.4);
    const boost = 1 + gold * 0.18;
    const step = Math.PI * 2 / 12;
    const rotM = astrolabe.ringAngle;
    const rotI = astrolabe.innerSpin + astrolabe.ringAngle * 0.22;
    const eyeRgb = gold ? "255, 224, 150" : "130, 185, 255";

    ctx.save();
    ctx.translate(cx, cy);
    const breath = 1 + (0.008 + gold * 0.012) * Math.sin(time * 3);
    ctx.scale(astrolabe.scale * breath, astrolabe.scale * breath);
    ctx.globalCompositeOperation = "lighter";

    const coreGlow = ctx.createRadialGradient(0, 0, 8, 0, 0, R * 1.48);
    coreGlow.addColorStop(0, gold ? `rgba(255, 224, 130, ${0.28 * A})` : `rgba(128, 170, 255, ${0.18 * A})`);
    coreGlow.addColorStop(0.65, `rgba(255, 196, 90, ${0.055 * A * pulse})`);
    coreGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = coreGlow;
    ctx.fillRect(-R * 1.5, -R * 1.5, R * 3, R * 3);

    // 外圈星座、罗马刻度与十二道放射刻线。
    astroRing(R, "255, 200, 95", 2.2, A * 0.72 * pulse * boost);
    astroRing(R * 0.94, "255, 200, 95", 1.5, A * 0.58 * pulse * boost);
    astroRing(R * 0.76, "255, 200, 95", 1, A * 0.46 * pulse * boost);
    for (let k = 0; k < 12; k++) {
      const a = -Math.PI / 2 + (k + 0.5) * step;
      astroLine(Math.cos(a) * R * 0.76, Math.sin(a) * R * 0.76,
        Math.cos(a) * R * 1.04, Math.sin(a) * R * 1.04,
        "255, 205, 100", 1, A * 0.38 * pulse * boost);
    }
    for (let k = 0; k < 12; k++) {
      const a = -Math.PI / 2 + k * step;
      astroGlyph(ROMAN[k], Math.cos(a) * R * 0.82, Math.sin(a) * R * 0.82,
        R * 0.07, a + Math.PI / 2, A * 0.42 * pulse, false, true);
      const hot = k === 0;
      astroGlyph(ZODIAC[k], Math.cos(a) * R * 0.94, Math.sin(a) * R * 0.94,
        R * (k === 0 ? 0.14 : 0.112), a + Math.PI / 2,
        A * (k === 0 ? 1 : 0.76) * pulse * boost, hot);
    }

    // 第二圈星座随手势旋转；与点灯版相同，使用独立的环层与金色符号。
    astroRing(R * 1.08, "255, 214, 120", 1.2, A * 0.55 * pulse * boost);
    astroRing(R * 1.22, "255, 214, 120", 1.2, A * 0.55 * pulse * boost);
    for (let k = 0; k < 12; k++) {
      const a = -Math.PI / 2 + k * step + rotM;
      const hot = k === 0;
      astroGlyph(ZODIAC[k], Math.cos(a) * R * 1.15, Math.sin(a) * R * 1.15,
        R * (k === 0 ? 0.125 : 0.088), a + Math.PI / 2,
        A * (k === 0 ? 0.98 : 0.58) * pulse * boost, hot);
    }
    const sealA = -Math.PI / 2 + rotM;
    drawFourPointStar(Math.cos(sealA) * R * 1.15, Math.sin(sealA) * R * 1.15,
      5 + gold * 4, "#fff4c2", A * (0.7 + gold * 0.3), time * 0.8);
    const gateA = -Math.PI / 2 + astrolabe.targetAngle;
    const gateX = Math.cos(gateA), gateY = Math.sin(gateA);
    astroLine(gateX * R * 0.99, gateY * R * 0.99, gateX * R * 1.29, gateY * R * 1.29,
      "255, 230, 160", 1.2, A * (gold ? 0.9 : 0.58));
    drawFourPointStar(gateX * R * 1.28, gateY * R * 1.28, gold ? 11 : 8,
      "#fff5c9", A * (0.72 + gold * 0.28), -time * 0.45);

    // 中心“灯眼”：十二束光、双层椭圆弧与瞳孔亮芯。
    for (let k = 0; k < 12; k++) {
      const a = rotI + k * step;
      astroLine(Math.cos(a) * R * 0.17, Math.sin(a) * R * 0.17,
        Math.cos(a) * R * 0.58, Math.sin(a) * R * 0.58,
        eyeRgb, 0.8, A * 0.22 * pulse * boost);
    }
    astroEllipseArc(R * 1.04, R * 0.5, rotI * 0.6, Math.PI * 0.10, Math.PI * 0.90,
      eyeRgb, 1.6, A * 0.5 * pulse * boost);
    astroEllipseArc(R * 1.04, R * 0.5, rotI * 0.6, Math.PI * 1.10, Math.PI * 1.90,
      eyeRgb, 1.6, A * 0.5 * pulse * boost);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = gold ? `rgba(72, 46, 12, ${0.62 * A})` : `rgba(10, 24, 64, ${0.62 * A})`;
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "lighter";
    astroRing(R * 0.38, eyeRgb, 2, A * 0.75 * pulse * boost);
    astroRing(R * 0.30, eyeRgb, 1.2, A * 0.55 * pulse * boost);
    const pupil = ctx.createRadialGradient(-R * 0.04, -R * 0.05, 0, 0, 0, R * 0.24);
    pupil.addColorStop(0, `rgba(255, 252, 244, ${0.95 * A})`);
    pupil.addColorStop(0.22, gold ? `rgba(255, 224, 150, ${0.65 * A})` : `rgba(130, 185, 255, ${0.52 * A})`);
    pupil.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = pupil;
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.24, 0, Math.PI * 2);
    ctx.fill();
    drawFourPointStar(0, 0, R * 0.09, "#fffcef", A * 0.9, -time * 0.35);

    // 星核试炼与终式蓄力共用灯眼聚光表现。
    if (state === "trial_charge" || state === "trial_release" || state === "stage6_charge" || state === "stage6_release") {
      ctx.strokeStyle = `rgba(255, 241, 168, ${0.9 * A})`;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.46, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * astrolabe.charge);
      ctx.stroke();
      const chargeGlow = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.34);
      chargeGlow.addColorStop(0, `rgba(255, 252, 225, ${(0.35 + astrolabe.charge * 0.6) * A})`);
      chargeGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = chargeGlow;
      ctx.beginPath();
      ctx.arc(0, 0, R * (0.18 + astrolabe.charge * 0.16), 0, Math.PI * 2);
      ctx.fill();
    }

    for (const m of ASTRO_MOTES) {
      const a = m.a0 + time * m.spd;
      const x = Math.cos(a) * R * m.rr;
      const y = Math.sin(a) * R * m.rr;
      const tw = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(time * 4 + m.tw));
      ctx.fillStyle = `rgba(255, 214, 120, ${0.24 * tw * A})`;
      ctx.beginPath();
      ctx.arc(x, y, m.sz * 2.6, 0, Math.PI * 2);
      ctx.fill();
      drawFourPointStar(x, y, m.sz * 1.8, "#fff6dc", tw * A, a);
    }
    ctx.restore();

    // 固定星轨、随机星序与星核蓄能共用节点和引导星渲染。
    const nodeVisible = ["stage2_trace", "stage2_pinch", "trial_trace", "trial_pinch", "trial_charge", "trial_release"].includes(state);
    if (astrolabe.nodes.length > 0 && nodeVisible) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = "rgba(255, 232, 140, 0.9)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      let started = false;
      for (const n of astrolabe.nodes) {
        if (n.lit) {
          if (!started) { ctx.moveTo(n.x, n.y); started = true; }
          else ctx.lineTo(n.x, n.y);
        }
      }
      ctx.stroke();

      const nextIdx = astrolabe.nodes.findIndex((n) => !n.lit);
      astrolabe.nodes.forEach((n, idx) => {
        const isNext = idx === nextIdx;
        const r = n.lit ? 18 : isNext ? 22 + Math.sin(time * 8) * 4 : 14;
        const g = ctx.createRadialGradient(n.x, n.y, 2, n.x, n.y, r * 2.2);
        g.addColorStop(0, n.lit ? "rgba(255, 244, 175, 0.95)" : isNext ? "rgba(135, 235, 255, 0.85)" : "rgba(180, 190, 255, 0.4)");
        g.addColorStop(1, "rgba(255, 244, 175, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(n.x, n.y, r * 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = n.lit ? "#fff8cc" : isNext ? "#9ef3ff" : "#9aa6d8";
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.lit ? 10 : 8, 0, Math.PI * 2);
        ctx.fill();
        if (state === "trial_charge" || state === "trial_release") {
          ctx.strokeStyle = "rgba(255, 241, 168, 0.95)";
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(n.x, n.y, 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (n.charge || 0));
          ctx.stroke();
        }
        if (n.lit) drawFourPointStar(n.x, n.y, 21, "#fff3b0", 0.75, time + idx);
        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = "#0a1028";
        ctx.font = "bold 13px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(idx + 1), n.x, n.y + 0.5);
        ctx.globalCompositeOperation = "lighter";
      });

      if (state === "stage2_trace" || state === "trial_trace" || state === "trial_charge") {
        const gx = handState.visible ? handState.indexX : pointer.x;
        const gy = handState.visible ? handState.indexY : pointer.y;
        const glow = ctx.createRadialGradient(gx, gy, 2, gx, gy, 34);
        glow.addColorStop(0, "rgba(255, 250, 200, 1)");
        glow.addColorStop(0.5, "rgba(120, 230, 255, 0.55)");
        glow.addColorStop(1, "rgba(120, 230, 255, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(gx, gy, 34, 0, Math.PI * 2);
        ctx.fill();
        drawFourPointStar(gx, gy, 10, "#fff9d8", 0.9, time);
      }
      ctx.restore();
    }
  }

  // ===== 怪物头顶血条：显示真实血量比例与完整数字 =====
  function drawMonsterHpBar(mx) {
    if (monster.alpha <= 0.01 || monster.hp <= 0) return;
    const ratio = clamp(monster.hp / monster.maxHp, 0, 1);
    const barW = 190, barH = 14;
    const barX = Math.round(mx - barW / 2);
    const barY = Math.max(126, Math.round(monster.y - 250));

    ctx.save();
    ctx.globalAlpha = monster.alpha;
    ctx.fillStyle = "rgba(6, 8, 24, 0.88)";
    ctx.fillRect(barX - 3, barY - 3, barW + 6, barH + 6);
    ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
    ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = "#a950e8";
    ctx.fillRect(barX, barY, Math.round(barW * ratio), barH);
    ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
    ctx.fillRect(barX, barY, Math.round(barW * ratio), 3);
    ctx.strokeStyle = "rgba(230, 190, 255, 0.9)";
    ctx.lineWidth = 2;
    ctx.strokeRect(barX - 3, barY - 3, barW + 6, barH + 6);

    ctx.font = 'bold 16px "Microsoft YaHei", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(0, 0, 0, 0.9)";
    ctx.strokeText(`${monster.hp} / ${monster.maxHp}`, mx, barY - 8);
    ctx.fillStyle = "#f2d8ff";
    ctx.fillText(`${monster.hp} / ${monster.maxHp}`, mx, barY - 8);
    ctx.restore();
  }

  // ===== 参考用户动图绘制的梭形魔法弹与命中爆发 =====
  const MAGIC_PALETTES = {
    1: { tail: "rgba(255, 149, 64, 0)", trail: "rgba(255, 178, 74, 0.72)", mid: "#ffd77e", core: "#fffdf0", aura: "rgba(255, 145, 55, 0.42)", rune: "#fff0a6" },
    2: { tail: "rgba(73, 170, 255, 0)", trail: "rgba(74, 222, 255, 0.72)", mid: "#70e7ff", core: "#f5ffff", aura: "rgba(70, 145, 255, 0.46)", rune: "#d4fbff" },
    3: { tail: "rgba(174, 104, 255, 0)", trail: "rgba(184, 133, 255, 0.74)", mid: "#c9a4ff", core: "#fffaff", aura: "rgba(154, 92, 255, 0.46)", rune: "#eddcff" },
    4: { tail: "rgba(255, 104, 181, 0)", trail: "rgba(255, 133, 203, 0.72)", mid: "#ff9fd7", core: "#fff8fd", aura: "rgba(255, 92, 181, 0.43)", rune: "#ffe0f2" },
    5: { tail: "rgba(80, 240, 203, 0)", trail: "rgba(100, 238, 218, 0.74)", mid: "#8ff5df", core: "#f4fffc", aura: "rgba(66, 220, 190, 0.44)", rune: "#d5fff5" },
    6: { tail: "rgba(190, 109, 255, 0)", trail: "rgba(255, 200, 95, 0.78)", mid: "#ffe28a", core: "#ffffff", aura: "rgba(255, 190, 80, 0.52)", rune: "#fff7d1" }
  };

  function drawFourPointStar(x, y, r, color, alpha = 1, rotation = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      const rr = i % 2 === 0 ? r : r * 0.16;
      const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawMagicProjectile(s) {
    const raw = clamp(s.t / s.travel, 0, 1);
    const q = raw * raw * (3 - 2 * raw);
    const hx = lerp(s.x0, s.x1, q);
    const hy = lerp(s.y0, s.y1, q) - Math.sin(q * Math.PI) * s.arc;
    const angle = Math.atan2((s.y1 - s.y0) - Math.cos(q * Math.PI) * Math.PI * s.arc, s.x1 - s.x0);
    const fade = s.t <= s.travel ? 1 : clamp(1 - (s.t - s.travel) / 0.28, 0, 1);
    const isFinal = s.power >= 6;
    const size = isFinal ? 1.26 : s.power === 2 ? 1.08 : 1;
    const length = isFinal ? 188 : 148;
    const pal = MAGIC_PALETTES[s.power];

    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(angle);
    ctx.scale(size, size);
    ctx.globalCompositeOperation = "lighter";

    const auraR = isFinal ? 72 : 64;
    const aura = ctx.createRadialGradient(8, 0, 0, 8, 0, auraR);
    aura.addColorStop(0, pal.aura);
    aura.addColorStop(0.45, pal.trail);
    aura.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.globalAlpha = fade * 0.38;
    ctx.fillStyle = aura;
    ctx.fillRect(-auraR, -auraR, auraR * 2, auraR * 2);

    // 梭形弹体：尾部收束，前部饱满，末端是明亮的魔法核心。
    const body = ctx.createLinearGradient(-length, 0, 40, 0);
    body.addColorStop(0, pal.tail);
    body.addColorStop(0.48, pal.trail);
    body.addColorStop(0.84, pal.mid);
    body.addColorStop(1, pal.core);
    ctx.globalAlpha = fade * 0.9;
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-length, 0);
    ctx.bezierCurveTo(-length * 0.62, -4, -48, -23, 7, -18);
    ctx.bezierCurveTo(27, -15, 39, -6, 40, 0);
    ctx.bezierCurveTo(28, 14, 4, 21, -22, 15);
    ctx.bezierCurveTo(-70, 9, -108, 3, -length, 0);
    ctx.fill();

    // 三层能量尾迹，保留动图中细长、流线型的轮廓。
    ctx.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      ctx.globalAlpha = fade * (0.12 + i * 0.17);
      ctx.strokeStyle = i === 2 ? pal.core : pal.mid;
      ctx.lineWidth = 12 - i * 4;
      ctx.beginPath();
      ctx.moveTo(-length * 0.94, 0);
      ctx.bezierCurveTo(-length * 0.58, Math.sin(s.t * 12 + s.seed + i) * 8, -42, -5 + i * 4, 25, 0);
      ctx.stroke();
    }

    // 环绕弹体的能量圈与符文，随飞行时间旋转而不是静态贴图。
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.translate(-48 + i * 29 + Math.sin(s.t * 9 + s.seed + i) * 4, 0);
      ctx.rotate(Math.sin(s.t * 7 + i) * 0.32);
      ctx.globalAlpha = fade * (0.32 + i * 0.12);
      ctx.strokeStyle = pal.rune;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 8, 25 - i * 3, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    for (let i = 0; i < 4; i++) {
      const rx = -112 + i * 29;
      const ry = Math.sin(s.t * 10 + s.seed + i * 1.7) * 9;
      drawFourPointStar(rx, ry, i % 2 ? 4 : 6, pal.rune, fade * 0.8, s.t * 2 + i);
    }

    const core = ctx.createRadialGradient(18, 0, 0, 18, 0, 30);
    core.addColorStop(0, pal.core);
    core.addColorStop(0.32, pal.mid);
    core.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.globalAlpha = fade;
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(18, 0, 30, 0, Math.PI * 2);
    ctx.fill();
    drawFourPointStar(27, 0, isFinal ? 18 : 15, pal.core, fade, 0);
    ctx.restore();
  }

  function drawMagicProjectiles() {
    for (const s of projectiles) drawMagicProjectile(s);
  }

  function drawImpactBursts() {
    for (const b of impactBursts) {
      const p = clamp(b.t / b.dur, 0, 1);
      const fade = 1 - p;
      const isFinal = b.power >= 6;
      const pal = MAGIC_PALETTES[b.power];
      const radius = (isFinal ? 176 : 112) * (0.22 + p * 0.78);

      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.globalCompositeOperation = "lighter";

      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
      glow.addColorStop(0, pal.core);
      glow.addColorStop(0.18, pal.aura);
      glow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.globalAlpha = fade * 0.72;
      ctx.fillStyle = glow;
      ctx.fillRect(-radius, -radius, radius * 2, radius * 2);

      // 双重冲击波与旋转符文魔法阵。
      for (let k = 0; k < 2; k++) {
        ctx.globalAlpha = fade * (0.75 - k * 0.25);
        ctx.strokeStyle = k === 0 ? pal.core : pal.mid;
        ctx.lineWidth = Math.max(1, (isFinal ? 7 : 4) * fade - k);
        ctx.beginPath();
        ctx.arc(0, 0, radius * (0.72 + k * 0.28), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.save();
      ctx.rotate(p * (isFinal ? 2.4 : -1.8));
      const runeR = radius * 0.55;
      ctx.strokeStyle = pal.rune;
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6;
        ctx.globalAlpha = fade * (i % 2 ? 0.42 : 0.85);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * (runeR - 5), Math.sin(a) * (runeR - 5));
        ctx.lineTo(Math.cos(a) * (runeR + 9), Math.sin(a) * (runeR + 9));
        ctx.stroke();
        if (i % 3 === 0) drawFourPointStar(Math.cos(a) * runeR, Math.sin(a) * runeR, 5, pal.rune, fade, a);
      }
      ctx.restore();

      // 放射状魔法光束与星芒碎片。
      ctx.lineCap = "round";
      for (let i = 0; i < 14; i++) {
        const a = i * Math.PI * 2 / 14 + b.power * 0.17;
        const inner = 18 + p * 26;
        const outer = 28 + p * (isFinal ? 164 : 108) * (0.76 + 0.24 * Math.sin(i * 2.31));
        ctx.globalAlpha = fade * 0.28;
        ctx.strokeStyle = pal.mid;
        ctx.lineWidth = isFinal ? 8 : 5;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
        ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
        ctx.stroke();
        ctx.globalAlpha = fade * 0.88;
        ctx.strokeStyle = pal.core;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        if (i % 2 === 0) drawFourPointStar(Math.cos(a) * outer, Math.sin(a) * outer, 5 + fade * 5, pal.rune, fade, a + p * 3);
      }
      drawFourPointStar(0, 0, (isFinal ? 86 : 56) * (1 - p * 0.55), pal.core, fade, p * 0.8);
      ctx.restore();
    }
  }

  function render(time) {
    ctx.save();
    if (screenShake > 0.2) {
      ctx.translate((Math.random() - 0.5) * screenShake, (Math.random() - 0.5) * screenShake);
    }

    drawBackground(time);
    drawAstrolabe(time);

    // 绘制主角（优先使用用户配置的动作模组，缺失时用内置像素绘）
    const px = player.x + player.lungeX;
    if (!playerAnim.draw(ctx, px, player.y)) {
      drawFallbackPlayer(px, player.y, time);
    }

    // 绘制怪物
    const mx = monster.x + monster.lungeX;
    const drewMonster = monsterAnim.draw(ctx, mx, monster.y, {
      alpha: monster.alpha,
      flashWhite: monster.flash,
      shakeX: (Math.random() - 0.5) * monster.shake
    });
    if (!drewMonster) {
      drawFallbackMonster(mx, monster.y, time);
    } else if (monster.shieldAlpha > 0.05) {
      // 若使用外部精灵图，额外叠加第二阶段暗影护盾环
      ctx.save();
      ctx.strokeStyle = `rgba(182, 118, 255, ${monster.shieldAlpha * 0.85})`;
      ctx.lineWidth = 4;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.arc(mx, monster.y - 90, 92, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    drawMagicProjectiles();
    drawImpactBursts();
    drawMonsterHpBar(mx);

    // 粒子渲染
    for (const p of particles) {
      const a = 1 - p.life / p.maxLife;
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), Math.ceil(p.r), Math.ceil(p.r));
    }
    ctx.globalAlpha = 1;

    // 飘字伤害
    for (const f of floatTexts) {
      ctx.save();
      ctx.globalAlpha = 1 - f.life / f.maxLife;
      ctx.font = `bold ${f.size}px "Microsoft YaHei", sans-serif`;
      ctx.textAlign = "center";
      ctx.fillStyle = "#000000";
      ctx.fillText(f.text, f.x + 2, f.y + 2);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }

    // 命中白光闪烁
    if (flashOverlay > 0.01) {
      ctx.fillStyle = `rgba(255, 246, 210, ${flashOverlay.toFixed(2)})`;
      ctx.fillRect(0, 0, W, H);
    }

    ctx.restore();
  }

  // ===== 启动循环 =====
  let lastTs = performance.now();
  function loop(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    update(dt);
    render(ts / 1000);
    requestAnimationFrame(loop);
  }

  resetBattle();
  startBattleBgm();
  initHandTracking();
  requestAnimationFrame(loop);
})();
