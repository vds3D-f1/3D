/**
 * video-engine.js — Motor Gráfico 1080x1920 @ 60 FPS
 * Modos: 3D Cinematográfico (Three.js), 2D Paralaxe Profissional e Tipografia Dinâmica.
 * Renderiza partículas volumétricas, geometria procedural, ondas sonoras reativas
 * e legendas cinéticas palavra por palavra.
 */
(function (global) {
  "use strict";

  const WIDTH = 1080;
  const HEIGHT = 1920;

  let mainCanvas = null;
  let ctx = null;
  let currentScript = null;
  let currentMode = "3d";

  // Estado Three.js (offscreen WebGL composto sobre o canvas 2D principal)
  let glCanvas = null;
  let renderer = null;
  let threeScene = null;
  let threeCamera = null;
  let heroGroup = null;
  let particleSystem = null;
  let pointLightA = null;
  let pointLightB = null;
  let threeReady = false;

  // Partículas e camadas 2D
  let stars2D = [];

  function initParticles2D() {
    stars2D = [];
    for (let i = 0; i < 110; i++) {
      stars2D.push({
        x: Math.random() * WIDTH,
        y: Math.random() * HEIGHT,
        z: 0.2 + Math.random() * 0.8,
        size: 1.5 + Math.random() * 4.5,
        speed: 18 + Math.random() * 65,
        alpha: 0.2 + Math.random() * 0.65
      });
    }
  }

  function initThreeEngine(palette) {
    threeReady = false;
    if (typeof global.THREE === "undefined") {
      return;
    }

    try {
      const THREE = global.THREE;
      glCanvas = document.createElement("canvas");
      glCanvas.width = WIDTH;
      glCanvas.height = HEIGHT;

      renderer = new THREE.WebGLRenderer({
        canvas: glCanvas,
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true
      });
      renderer.setSize(WIDTH, HEIGHT, false);
      renderer.setPixelRatio(1);

      threeScene = new THREE.Scene();
      threeScene.background = new THREE.Color(palette.bgPrimary);
      threeScene.fog = new THREE.FogExp2(palette.bgPrimary, 0.045);

      threeCamera = new THREE.PerspectiveCamera(52, WIDTH / HEIGHT, 0.1, 100);
      threeCamera.position.set(0, 0.4, 9);

      const ambient = new THREE.AmbientLight(0xffffff, 0.35);
      threeScene.add(ambient);

      pointLightA = new THREE.PointLight(palette.accent, 2.4, 30);
      pointLightA.position.set(4, 4, 5);
      threeScene.add(pointLightA);

      pointLightB = new THREE.PointLight(palette.particle, 1.8, 30);
      pointLightB.position.set(-4, -3, 4);
      threeScene.add(pointLightB);

      // Geometria procedural central + anéis orbitais
      heroGroup = new THREE.Group();

      const coreGeo = new THREE.IcosahedronGeometry(1.75, 1);
      const coreMat = new THREE.MeshStandardMaterial({
        color: palette.bgSecondary,
        emissive: palette.accent,
        emissiveIntensity: 0.22,
        metalness: 0.65,
        roughness: 0.28,
        flatShading: true
      });
      const coreMesh = new THREE.Mesh(coreGeo, coreMat);
      heroGroup.add(coreMesh);

      const wireGeo = new THREE.IcosahedronGeometry(2.1, 1);
      const wireMat = new THREE.MeshBasicMaterial({
        color: palette.accent,
        wireframe: true,
        transparent: true,
        opacity: 0.35
      });
      const wireMesh = new THREE.Mesh(wireGeo, wireMat);
      heroGroup.add(wireMesh);

      for (let r = 0; r < 2; r++) {
        const ringGeo = new THREE.TorusGeometry(2.8 + r * 0.75, 0.03, 16, 80);
        const ringMat = new THREE.MeshBasicMaterial({
          color: palette.particle,
          transparent: true,
          opacity: 0.45 - r * 0.15
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = Math.PI / 2.6 + r * 0.5;
        ring.rotation.y = r * 0.7;
        heroGroup.add(ring);
      }

      heroGroup.position.y = 0.7;
      threeScene.add(heroGroup);

      // Partículas volumétricas 3D
      const count = 420;
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        positions[i * 3] = (Math.random() - 0.5) * 18;
        positions[i * 3 + 1] = (Math.random() - 0.5) * 26;
        positions[i * 3 + 2] = (Math.random() - 0.5) * 16;
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      const pMat = new THREE.PointsMaterial({
        color: palette.particle,
        size: 0.085,
        transparent: true,
        opacity: 0.75
      });
      particleSystem = new THREE.Points(pGeo, pMat);
      threeScene.add(particleSystem);

      threeReady = true;
    } catch (err) {
      console.warn("WebGL indisponível, alternando para motor 2D:", err);
      threeReady = false;
    }
  }

  async function init(canvas, script, visualMode) {
    dispose();
    mainCanvas = canvas;
    mainCanvas.width = WIDTH;
    mainCanvas.height = HEIGHT;
    ctx = mainCanvas.getContext("2d", { alpha: false });
    currentScript = script;
    currentMode = visualMode || "3d";

    initParticles2D();

    if (currentMode === "3d") {
      initThreeEngine(script.palette);
    }
  }

  function render3DScene(elapsedMs, sceneIndex, audioLevel) {
    const t = elapsedMs / 1000;
    const sceneLocalT = (elapsedMs % 6000) / 6000;

    if (threeReady && renderer && threeScene && threeCamera) {
      const pulseScale = 1 + audioLevel * 0.16;
      heroGroup.scale.set(pulseScale, pulseScale, pulseScale);
      heroGroup.rotation.y = t * 0.42 + sceneIndex * 0.6;
      heroGroup.rotation.x = Math.sin(t * 0.5) * 0.25;

      particleSystem.rotation.y = -t * 0.08;
      particleSystem.position.y = Math.sin(t * 0.4) * 0.6;

      // Movimentos de câmera por cena
      const camProfiles = [
        () => {
          threeCamera.position.set(0, 0.3, 9.5 - sceneLocalT * 2.2);
          threeCamera.lookAt(0, 0.4, 0);
        },
        () => {
          const angle = (sceneLocalT - 0.5) * 1.1;
          threeCamera.position.set(Math.sin(angle) * 7.8, 0.8, Math.cos(angle) * 7.8);
          threeCamera.lookAt(0, 0.4, 0);
        },
        () => {
          threeCamera.position.set(0, -1.2 + sceneLocalT * 2.6, 8.2);
          threeCamera.lookAt(0, 0.5, 0);
        },
        () => {
          threeCamera.position.set(Math.sin(t) * 1.1, 0.4, 7.6 - sceneLocalT * 1.8);
          threeCamera.lookAt(0, 0.4, 0);
        },
        () => {
          threeCamera.position.set(0, 0.4, 6.8 + sceneLocalT * 3.4);
          threeCamera.lookAt(0, 0.4, 0);
        }
      ];

      (camProfiles[sceneIndex % camProfiles.length])();

      pointLightA.intensity = 2.0 + audioLevel * 2.5;
      renderer.render(threeScene, threeCamera);
      ctx.drawImage(glCanvas, 0, 0, WIDTH, HEIGHT);
    } else {
      // Fallback caso Three.js não carregue offline
      render2DParallaxScene(elapsedMs, sceneIndex, audioLevel);
    }
  }

  function render2DParallaxScene(elapsedMs, sceneIndex, audioLevel) {
    const t = elapsedMs / 1000;
    const palette = currentScript.palette;

    const grad = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    grad.addColorStop(0, palette.bgPrimary);
    grad.addColorStop(0.55, palette.bgSecondary);
    grad.addColorStop(1, "#050608");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Grade geométrica em paralaxe
    ctx.save();
    ctx.strokeStyle = palette.accent;
    ctx.globalAlpha = 0.08 + audioLevel * 0.08;
    ctx.lineWidth = 1.5;
    const offset = (t * 45) % 120;
    for (let x = -120; x < WIDTH + 120; x += 120) {
      ctx.beginPath();
      ctx.moveTo(x + Math.sin(t * 0.4) * 30, 0);
      ctx.lineTo(x - Math.sin(t * 0.4) * 30, HEIGHT);
      ctx.stroke();
    }
    for (let y = offset; y < HEIGHT; y += 120) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(WIDTH, y);
      ctx.stroke();
    }
    ctx.restore();

    // Camadas de círculos paralaxe centrais
    const centerX = WIDTH / 2 + Math.sin(t * 0.7 + sceneIndex) * 45;
    const centerY = HEIGHT * 0.38 + Math.cos(t * 0.5) * 30;
    for (let ring = 3; ring >= 1; ring--) {
      ctx.save();
      ctx.beginPath();
      const radius = ring * 130 + audioLevel * 55;
      ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
      ctx.strokeStyle = palette.accent;
      ctx.globalAlpha = 0.14 + (4 - ring) * 0.07;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }

    // Partículas com profundidade paralaxe
    stars2D.forEach((p) => {
      const py = (p.y - t * p.speed * p.z) % HEIGHT;
      const finalY = py < 0 ? py + HEIGHT : py;
      const px = p.x + Math.sin(t * 0.6 + p.z * 5) * 28 * p.z;

      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = palette.particle;
      ctx.beginPath();
      ctx.arc(px, finalY, p.size * p.z, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  function renderTypographyBackground(elapsedMs, sceneIndex, audioLevel) {
    const t = elapsedMs / 1000;
    const palette = currentScript.palette;

    ctx.fillStyle = palette.bgPrimary;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Barras cinéticas de fundo sutis
    ctx.save();
    ctx.fillStyle = palette.bgSecondary;
    for (let i = 0; i < 6; i++) {
      const y = ((i * 340 + t * 90) % (HEIGHT + 300)) - 150;
      ctx.globalAlpha = 0.45;
      ctx.fillRect(0, y, WIDTH, 90 + audioLevel * 40);
    }
    ctx.restore();

    // Número de cena gigante estilizado ao fundo
    ctx.save();
    ctx.font = "700 420px Inter, sans-serif";
    ctx.fillStyle = palette.accent;
    ctx.globalAlpha = 0.06 + audioLevel * 0.05;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`0${sceneIndex + 1}`, WIDTH / 2, HEIGHT * 0.32);
    ctx.restore();
  }

  function drawAudioWaveforms(elapsedMs, audioLevel) {
    const palette = currentScript.palette;
    const barCount = 36;
    const totalWidth = 760;
    const startX = (WIDTH - totalWidth) / 2;
    const baseY = HEIGHT * 0.84;
    const t = elapsedMs / 1000;

    ctx.save();
    for (let i = 0; i < barCount; i++) {
      const norm = i / barCount;
      const wave =
        Math.abs(Math.sin(t * 7.5 + i * 0.45)) * 0.55 +
        Math.abs(Math.cos(t * 4.2 - i * 0.3)) * 0.45;
      const height = 10 + wave * (45 + audioLevel * 120) * (1 - Math.abs(norm - 0.5) * 0.9);
      const x = startX + i * (totalWidth / barCount);

      ctx.fillStyle = palette.accent;
      ctx.globalAlpha = 0.45 + audioLevel * 0.45;
      ctx.fillRect(x, baseY - height / 2, 10, height);
    }
    ctx.restore();
  }

  function drawKineticCaptions(scene, sceneElapsedMs) {
    if (!scene || !scene.words || scene.words.length === 0) return;

    const palette = currentScript.palette;
    const maxLineWidth = 880;
    const lineHeight = 76;
    const centerY = currentMode === "typography" ? HEIGHT * 0.52 : HEIGHT * 0.62;

    ctx.save();
    ctx.font = "700 54px Inter, Roboto, sans-serif";
    ctx.textBaseline = "middle";

    // Quebra em linhas agrupadas (estilo retenção viral)
    const lines = [];
    let currentLine = [];
    let currentWidth = 0;
    const spaceWidth = ctx.measureText(" ").width;

    scene.words.forEach((item) => {
      const wWidth = ctx.measureText(item.word).width;
      if (currentLine.length > 0 && currentWidth + spaceWidth + wWidth > maxLineWidth) {
        lines.push(currentLine);
        currentLine = [item];
        currentWidth = wWidth;
      } else {
        currentWidth += (currentLine.length > 0 ? spaceWidth : 0) + wWidth;
        currentLine.push(item);
      }
    });
    if (currentLine.length > 0) lines.push(currentLine);

    const startY = centerY - ((lines.length - 1) * lineHeight) / 2;

    lines.forEach((line, lineIdx) => {
      const fullLineText = line.map((w) => w.word).join(" ");
      const lineWidth = ctx.measureText(fullLineText).width;
      let cursorX = (WIDTH - lineWidth) / 2;
      const y = startY + lineIdx * lineHeight;

      line.forEach((wordObj) => {
        const isActive =
          sceneElapsedMs >= wordObj.startMs && sceneElapsedMs <= wordObj.endMs;
        const isSpoken = sceneElapsedMs >= wordObj.startMs;
        const wordWidth = ctx.measureText(wordObj.word).width;

        if (isActive) {
          ctx.fillStyle = palette.accent;
          ctx.globalAlpha = 0.28;
          ctx.fillRect(cursorX - 10, y - 34, wordWidth + 20, 68);
        }

        ctx.globalAlpha = isSpoken ? 1 : 0.42;
        ctx.fillStyle = isActive ? palette.accent : palette.text;
        ctx.shadowColor = "rgba(0, 0, 0, 0.85)";
        ctx.shadowBlur = 14;
        ctx.textAlign = "left";
        ctx.fillText(wordObj.word, cursorX, y);

        cursorX += wordWidth + spaceWidth;
      });
    });

    ctx.restore();
  }

  function drawEditorialHUD(elapsedMs, sceneIndex) {
    const palette = currentScript.palette;
    const progress = Math.min(1, elapsedMs / 30000);

    ctx.save();
    // Cabeçalho técnico minimalista
    ctx.fillStyle = "rgba(19, 19, 20, 0.55)";
    ctx.fillRect(60, 72, WIDTH - 120, 68);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
    ctx.lineWidth = 2;
    ctx.strokeRect(60, 72, WIDTH - 120, 68);

    ctx.font = "600 24px 'Roboto Mono', monospace";
    ctx.fillStyle = palette.accent;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(currentScript.category.toUpperCase(), 90, 106);

    ctx.fillStyle = "#E3E3E3";
    ctx.textAlign = "right";
    ctx.fillText(`0${sceneIndex + 1}/05`, WIDTH - 90, 106);

    // Barra de progresso inferior discreta
    ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
    ctx.fillRect(60, HEIGHT - 90, WIDTH - 120, 8);
    ctx.fillStyle = palette.accent;
    ctx.fillRect(60, HEIGHT - 90, (WIDTH - 120) * progress, 8);
    ctx.restore();
  }

  function drawSceneTransition(sceneElapsedMs) {
    const fadeWindow = 280;
    let alpha = 0;

    if (sceneElapsedMs < fadeWindow) {
      alpha = 1 - sceneElapsedMs / fadeWindow;
    } else if (sceneElapsedMs > 6000 - fadeWindow) {
      alpha = (sceneElapsedMs - (6000 - fadeWindow)) / fadeWindow;
    }

    if (alpha > 0.01) {
      ctx.save();
      ctx.fillStyle = "#060709";
      ctx.globalAlpha = Math.min(0.85, alpha * 0.85);
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
      ctx.restore();
    }
  }

  function renderFrame(elapsedMs, sceneIndex, audioLevel) {
    if (!ctx || !currentScript) return;

    const clampedSceneIdx = Math.max(0, Math.min(4, sceneIndex));
    const scene = currentScript.scenes[clampedSceneIdx];
    const sceneElapsedMs = Math.max(0, elapsedMs - clampedSceneIdx * 6000);
    const level = Math.max(0, Math.min(1, audioLevel || 0));

    if (currentMode === "3d") {
      render3DScene(elapsedMs, clampedSceneIdx, level);
    } else if (currentMode === "2d") {
      render2DParallaxScene(elapsedMs, clampedSceneIdx, level);
    } else {
      renderTypographyBackground(elapsedMs, clampedSceneIdx, level);
    }

    // Vinheta cinematográfica
    const vignette = ctx.createRadialGradient(
      WIDTH / 2, HEIGHT / 2, WIDTH * 0.25,
      WIDTH / 2, HEIGHT / 2, HEIGHT * 0.72
    );
    vignette.addColorStop(0, "rgba(0,0,0,0)");
    vignette.addColorStop(1, "rgba(0,0,0,0.68)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    drawAudioWaveforms(elapsedMs, level);
    drawKineticCaptions(scene, sceneElapsedMs);
    drawEditorialHUD(elapsedMs, clampedSceneIdx);
    drawSceneTransition(sceneElapsedMs);
  }

  function dispose() {
    if (renderer) {
      renderer.dispose();
    }
    renderer = null;
    threeScene = null;
    threeCamera = null;
    heroGroup = null;
    particleSystem = null;
    glCanvas = null;
    threeReady = false;
  }

  global.VideoEngine = {
    init,
    renderFrame,
    dispose
  };
})(window);
