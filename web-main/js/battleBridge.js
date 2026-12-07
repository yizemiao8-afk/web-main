/* ===== 第一场景 → 战斗关卡无缝衔接桥接模块 ===== */
window.BattleBridge = (() => {
  let initialDialogueDone = false;
  let battleActive = false;
  let battleCompleted = false;
  let hooks = {
    onEnterBattle: null,    // 进入战斗时暂停主循环并释放主摄像头
    onExitBattle: null,     // 战斗结束恢复主循环
    onBattleVictory: null   // 击败怪物后的剧情回调
  };

  // 嵌入 iframe 的战斗页没有独立用户激活时，浏览器会拦截其中的音频。
  // 正式流程改由主页面播放；主页面已有的首次点击 / 键盘交互可同时解锁音乐。
  const battleBgm = new Audio("assets/bgm/dark-forest-battle.mp3");
  battleBgm.loop = true;
  battleBgm.preload = "auto";
  battleBgm.volume = 0.42;

  function playBattleBgm() {
    if (!battleActive || !battleBgm.paused) return;
    battleBgm.play().catch(() => {
      // 若浏览器仍要求实体交互，下一次点击 / 按键会自动重试，不影响手势战斗。
    });
  }

  function stopBattleBgm() {
    battleBgm.pause();
    battleBgm.currentTime = 0;
  }

  function getEl(id) { return document.getElementById(id); }

  function init(options = {}) {
    hooks = { ...hooks, ...options };
    window.addEventListener("pointerdown", playBattleBgm);
    window.addEventListener("keydown", playBattleBgm);
    window.addEventListener("message", (event) => {
      const data = event.data;
      if (!data || typeof data !== "object") return;
      const frame = getEl("battle-frame");
      if (!frame || event.source !== frame.contentWindow) return;
      if (data.type === "battle-complete") {
        closeBattle(true, data.clearTime);
      } else if (data.type === "battle-exit") {
        closeBattle(false, 0);
      }
    });
  }

  // 在第一场景「初始对话结束」时调用一次
  function markInitialDialogueDone() {
    initialDialogueDone = true;
  }

  // 释放主页面的摄像头占用，避免 iframe 战斗页无法抢占摄像头
  function stopMainCameraIfAny() {
    const video = getEl("cam-preview");
    if (video && video.srcObject && typeof video.srcObject.getTracks === "function") {
      video.srcObject.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
    }
  }

  function enterBattle() {
    if (battleActive || battleCompleted) return;
    battleActive = true;
    playBattleBgm();

    const fade = getEl("scene-fade");
    const frame = getEl("battle-frame");
    if (fade) fade.classList.add("show");

    setTimeout(() => {
      stopMainCameraIfAny();
      if (typeof hooks.onEnterBattle === "function") hooks.onEnterBattle();

      if (frame) {
        frame.onload = () => {
          playBattleBgm();
          if (frame.contentWindow) frame.contentWindow.focus();
        };
        frame.src = "battle/battle.html";
        frame.classList.remove("hidden");
      }
      if (fade) {
        setTimeout(() => fade.classList.remove("show"), 120);
      }
    }, 450);
  }

  function closeBattle(victory, clearTime) {
    if (!battleActive) return;
    const fade = getEl("scene-fade");
    const frame = getEl("battle-frame");
    if (fade) fade.classList.add("show");

    setTimeout(() => {
      if (frame) {
        frame.onload = null;
        frame.classList.add("hidden");
        frame.src = "about:blank";
      }
      window.focus();
      battleActive = false;
      stopBattleBgm();
      if (victory) battleCompleted = true;

      if (victory && typeof hooks.onBattleVictory === "function") {
        hooks.onBattleVictory(clearTime);
      }
      if (typeof hooks.onExitBattle === "function") hooks.onExitBattle(victory);

      if (fade) {
        setTimeout(() => fade.classList.remove("show"), 180);
      }
    }, 420);
  }

  /**
   * 在第一场景主循环中调用：
   *  - 初始对话完成后，在屏幕/地图最右边绘制金色星光传送指引
   *  - 主角走到最右边即自动进入第二场景（战斗关卡）
   * @param {CanvasRenderingContext2D} ctx   主画布上下文（1152×648）
   * @param {number} playerX                 主角当前 X 坐标
   * @param {number} rightEdgeX              第一场景最右边界 X（默认 1120，若有卷轴则传关卡右端）
   * @param {number} cameraX                 相机偏移 X（无卷轴传 0）
   */
  function updateAndDrawRightEdge(ctx, playerX, rightEdgeX = 1110, cameraX = 0) {
    if (!initialDialogueDone || battleActive || battleCompleted) return;

    const screenX = rightEdgeX - cameraX;
    if (ctx && screenX > 0 && screenX <= 1180) {
      const t = performance.now() / 1000;
      const pulse = 0.55 + 0.45 * Math.sin(t * 4);

      ctx.save();
      const grad = ctx.createLinearGradient(screenX - 90, 0, screenX + 20, 0);
      grad.addColorStop(0, "rgba(255, 216, 144, 0)");
      grad.addColorStop(1, `rgba(255, 216, 144, ${(0.35 * pulse).toFixed(2)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(screenX - 90, 0, 110, 648);

      ctx.font = 'bold 20px "Microsoft YaHei", sans-serif';
      ctx.textAlign = "right";
      ctx.fillStyle = `rgba(255, 232, 160, ${(0.7 + 0.3 * pulse).toFixed(2)})`;
      ctx.shadowColor = "rgba(0,0,0,0.9)";
      ctx.shadowBlur = 6;
      ctx.fillText("前往幽林深处 ➔", screenX - 16 + Math.sin(t * 5) * 5, 310);
      ctx.restore();
    }

    if (playerX >= rightEdgeX - 28) {
      enterBattle();
    }
  }

  return {
    init,
    markInitialDialogueDone,
    updateAndDrawRightEdge,
    enterBattle,
    isBattleActive: () => battleActive,
    isBattleCompleted: () => battleCompleted,
    isBgmPlaying: () => battleActive && !battleBgm.paused
  };
})();
