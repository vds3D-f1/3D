(function (global) {
  'use strict';

  /**
   * Motor Gráfico 1080x1920 @ 60 FPS
   * Combina Three.js (WebGL 3D procedural com partículas e câmera dinâmica)
   * e HTML5 Canvas 2D (Paralaxe, Ondas Sonoras Reativas, Tipografia Cinética e Legendas).
   */

  const WIDTH = 1080;
  const HEIGHT = 1920;

  class VideoEngine {
    constructor(canvasElement) {
      this.canvas = canvasElement;
      this.ctx = this.canvas.getContext('2d', { alpha: false });
      this.project = null;

      // Buffer offscreen WebGL para Three.js
      this.glCanvas = document.createElement('canvas');
      this.glCanvas.width = WIDTH;
      this.glCanvas.height = HEIGHT;

      this.threeReady = false;
      this.renderer = null;
      this.scene3D = null;
      this.camera3D = null;
      this.coreGroup = null;
      this.ringMeshes = [];
      this.particles = null;
      this.keyLight = null;
      this.rimLight = null;

      // Camadas procedurais 2D para paralaxe
      this.stars2D = this._create2DLayers(140);

      this._initThreeJS();
    }

    _create2DLayers(count) {
      const items = [];
      for (let i = 0; i < count; i++) {
        items.push({
          x: Math.random() * WIDTH,
          y: Math.random() * HEIGHT,
          depth: 0.2 + Math.random() * 1.4,
          size: 1.5 + Math.random() * 4.5,
          alpha: 0.15 + Math.random() * 0.65,
          speedY: 12 + Math.random() * 42
        });
      }
      return items;
    }

    _initThreeJS() {
      if (!global.THREE) {
        this.threeReady = false;
        return;
      }
      try {
        const THREE = global.THREE;
        this.renderer = new THREE.WebGLRenderer({
          canvas: this.glCanvas,
          alpha: true,
          antialias: true,
          preserveDrawingBuffer: true
        });
        this.renderer.setPixelRatio(1);
        this.renderer.setSize(WIDTH, HEIGHT, false);

        this.scene3D = new THREE.Scene();
        this.scene3D.fog = new THREE.FogExp2(0x0b0f14, 0.045);

        this.camera3D = new THREE.PerspectiveCamera(48, WIDTH / HEIGHT, 0.1, 100);
        this.camera3D.position.set(0, 0.4, 8.5);

        const ambient = new THREE.AmbientLight(0xffffff, 0.45);
        this.scene3D.add(ambient);

        this.keyLight = new THREE.PointLight(0x8ab4f8, 2.2, 40);
        this.keyLight.position.set(4, 5, 6);
        this.scene3D.add(this.keyLight);

        this.rimLight = new THREE.PointLight(0x4b7bec, 1.8, 35);
        this.rimLight.position.set(-5, -3, 3);
        this.scene3D.add(this.rimLight);

        this.coreGroup = new THREE.Group();
        this.scene3D.add(this.coreGroup);

        // Geometria central procedural
        const icosaGeo = new THREE.IcosahedronGeometry(1.55, 1);
        const wireMat = new THREE.MeshStandardMaterial({
          color: 0x8ab4f8,
          emissive: 0x16243a,
          metalness: 0.75,
          roughness: 0.25,
          wireframe: true
        });
        this.wireMesh = new THREE.Mesh(icosaGeo, wireMat);
        this.coreGroup.add(this.wireMesh);

        const innerGeo = new THREE.OctahedronGeometry(0.95, 0);
        const solidMat = new THREE.MeshStandardMaterial({
          color: 0x1e293b,
          emissive: 0x1e3a5f,
          metalness: 0.85,
          roughness: 0.2,
          flatShading: true
        });
        this.innerMesh = new THREE.Mesh(innerGeo, solidMat);
        this.coreGroup.add(this.innerMesh);

        // Anéis orbitais
        this.ringMeshes = [];
        for (let r = 0; r < 3; r++) {
          const torusGeo = new THREE.TorusGeometry(2.2 + r * 0.55, 0.025, 12, 72);
          const torusMat = new THREE.MeshBasicMaterial({
            color: 0x8ab4f8,
            transparent: true,
            opacity: 0.45 - r * 0.1
          });
          const ring = new THREE.Mesh(torusGeo, torusMat);
          ring.rotation.x = Math.PI * 0.32 * (r + 1);
          ring.rotation.y = Math.PI * 0.18 * r;
          this.coreGroup.add(ring);
          this.ringMeshes.push(ring);
        }

        // Plano de grade espacial inferior
        const gridHelper = new THREE.GridHelper(32, 28, 0x8ab4f8, 0x1e2530);
        gridHelper.position.y = -3.8;
        this.scene3D.add(gridHelper);
        this.gridHelper = gridHelper;

        // Partículas volumétricas
        const particleCount = 480;
        const positions = new Float32Array(particleCount * 3);
        for (let i = 0; i < particleCount; i++) {
          positions[i * 3] = (Math.random() - 0.5) * 18;
          positions[i * 3 + 1] = (Math.random() - 0.5) * 24;
          positions[i * 3 + 2] = (Math.random() - 0.5) * 18;
        }
        const partGeo = new THREE.BufferGeometry();
        partGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const partMat = new THREE.PointsMaterial({
          color: 0x8ab4f8,
          size: 0.08,
          transparent: true,
          opacity: 0.75
        });
        this.particles = new THREE.Points(partGeo, partMat);
        this.scene3D.add(this.particles);

        this.threeReady = true;
      } catch (err) {
        this.threeReady = false;
      }
    }

    loadProject(project) {
      this.project = project;
      if (this.threeReady && project && project.palette) {
        const THREE = global.THREE;
        const accentHex = new THREE.Color(project.palette.accent);
        const bgHex = new THREE.Color(project.palette.bgPrimary);

        this.scene3D.fog.color.copy(bgHex);
        this.keyLight.color.copy(accentHex);
        this.wireMesh.material.color.copy(accentHex);
        this.particles.material.color.copy(new THREE.Color(project.palette.particle));
        this.ringMeshes.forEach((ring) => {
          ring.material.color.copy(accentHex);
        });
      }
      this.renderIdlePreview(project);
    }

    renderIdlePreview(project) {
      if (project) {
        this.project = project;
      }
      const fakeFreq = new Uint8Array(64);
      for (let i = 0; i < 64; i++) {
        fakeFreq[i] = 48 + Math.sin(i * 0.3) * 28;
      }
      this.renderFrame(0.35, 0.25, fakeFreq, true);
    }

    _getSceneState(elapsedSec) {
      if (!this.project || !this.project.scenes.length) {
        return { sceneIndex: 0, scene: null, localTime: 0, localProgress: 0 };
      }
      const clamped = Math.max(0, Math.min(29.999, elapsedSec));
      const sceneIndex = Math.min(4, Math.floor(clamped / 6));
      const scene = this.project.scenes[sceneIndex];
      const localTime = clamped - scene.startTime;
      const localProgress = Math.max(0, Math.min(1, localTime / scene.duration));
      return { sceneIndex, scene, localTime, localProgress };
    }

    _render3DBackground(elapsedSec, sceneState, audioEnergy) {
      const ctx = this.ctx;
      const palette = this.project.palette;

      // Gradiente cinematográfico de base
      const grad = ctx.createLinearGradient(0, 0, 0, HEIGHT);
      grad.addColorStop(0, palette.bgPrimary);
      grad.addColorStop(0.55, palette.bgSecondary);
      grad.addColorStop(1, palette.bgPrimary);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      if (!this.threeReady) {
        this._render2DParallax(elapsedSec, sceneState, audioEnergy);
        return;
      }

      const move = sceneState.scene ? sceneState.scene.cameraMove : 'dolly-in';
      const p = sceneState.localProgress;
      const pulse = 1 + audioEnergy * 0.18;

      // Movimento suave de câmera por cena
      let camX = 0;
      let camY = 0.35;
      let camZ = 8.4;

      if (move === 'dolly-in') {
        camZ = 9.2 - p * 2.4;
        camX = Math.sin(elapsedSec * 0.4) * 0.35;
      } else if (move === 'orbit-slow') {
        const angle = (p - 0.5) * 0.85;
        camX = Math.sin(angle) * 7.8;
        camZ = Math.cos(angle) * 7.8;
        camY = 0.6 + Math.sin(p * Math.PI) * 0.5;
      } else if (move === 'pan-right') {
        camX = -1.8 + p * 3.6;
        camZ = 7.6;
      } else if (move === 'tilt-up') {
        camY = -1.2 + p * 2.6;
        camZ = 8.0 - p * 0.8;
      } else if (move === 'zoom-pulse') {
        camZ = 7.8 - Math.sin(p * Math.PI) * 1.6 - audioEnergy * 0.5;
      }

      this.camera3D.position.set(camX, camY, camZ);
      this.camera3D.lookAt(0, 0, 0);

      // Animação dos objetos 3D
      this.coreGroup.position.y = 0.85 + Math.sin(elapsedSec * 1.4) * 0.18;
      this.coreGroup.scale.set(pulse, pulse, pulse);
      this.wireMesh.rotation.y = elapsedSec * 0.45;
      this.wireMesh.rotation.x = elapsedSec * 0.25;
      this.innerMesh.rotation.y = -elapsedSec * 0.7;
      this.innerMesh.rotation.z = elapsedSec * 0.3;

      this.ringMeshes.forEach((ring, idx) => {
        ring.rotation.z = elapsedSec * (0.25 + idx * 0.15) * (idx % 2 === 0 ? 1 : -1);
        ring.rotation.y += 0.004;
      });

      this.particles.rotation.y = elapsedSec * 0.08;
      this.particles.position.y = Math.sin(elapsedSec * 0.3) * 0.6;
      this.gridHelper.position.z = (elapsedSec * 1.2) % 1.14;

      this.renderer.render(this.scene3D, this.camera3D);
      ctx.drawImage(this.glCanvas, 0, 0, WIDTH, HEIGHT);
    }

    _render2DParallax(elapsedSec, sceneState, audioEnergy) {
      const ctx = this.ctx;
      const palette = this.project.palette;
      const p = sceneState.localProgress;
      const sceneOffset = sceneState.sceneIndex * 180;

      // Fundo atmosférico
      const bgGrad = ctx.createRadialGradient(
        WIDTH * 0.5,
        HEIGHT * 0.38,
        80,
        WIDTH * 0.5,
        HEIGHT * 0.45,
        HEIGHT * 0.85
      );
      bgGrad.addColorStop(0, palette.bgSecondary);
      bgGrad.addColorStop(1, palette.bgPrimary);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      // Halo central reativo ao áudio
      ctx.save();
      const haloRadius = 260 + audioEnergy * 110;
      const haloGrad = ctx.createRadialGradient(WIDTH / 2, HEIGHT * 0.42, 10, WIDTH / 2, HEIGHT * 0.42, haloRadius);
      haloGrad.addColorStop(0, palette.accentSoft);
      haloGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(WIDTH / 2, HEIGHT * 0.42, haloRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Camadas paralaxe geométricas (montanhas / planos arquitetônicos)
      for (let layer = 0; layer < 3; layer++) {
        const speed = 28 * (layer + 1);
        const shiftX = Math.sin(elapsedSec * 0.35 + layer) * speed - p * 40 * (layer + 1);
        const baseY = HEIGHT * (0.58 + layer * 0.11);

        ctx.save();
        ctx.fillStyle = layer === 0 ? 'rgba(255,255,255,0.03)' : layer === 1 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.35)';
        ctx.beginPath();
        ctx.moveTo(-120, HEIGHT);
        for (let x = -120; x <= WIDTH + 120; x += 90) {
          const wave = Math.sin((x + shiftX + sceneOffset) * 0.005 * (layer + 1)) * (55 - layer * 10);
          ctx.lineTo(x, baseY + wave);
        }
        ctx.lineTo(WIDTH + 120, HEIGHT);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Partículas de profundidade em paralaxe
      ctx.save();
      this.stars2D.forEach((star) => {
        const y = (star.y - elapsedSec * star.speedY * star.depth) % HEIGHT;
        const wrappedY = y < 0 ? y + HEIGHT : y;
        const x = (star.x + Math.sin(elapsedSec * 0.5 + star.depth) * 20 * star.depth) % WIDTH;
        ctx.globalAlpha = star.alpha * (0.65 + audioEnergy * 0.35);
        ctx.fillStyle = palette.particle;
        ctx.beginPath();
        ctx.arc(x < 0 ? x + WIDTH : x, wrappedY, star.size * star.depth * 0.6, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();

      // Retículo focal central
      ctx.save();
      ctx.strokeStyle = palette.accent;
      ctx.globalAlpha = 0.25 + audioEnergy * 0.25;
      ctx.lineWidth = 2;
      const ringR = 170 + Math.sin(elapsedSec * 1.5) * 10 + audioEnergy * 24;
      ctx.beginPath();
      ctx.arc(WIDTH / 2, HEIGHT * 0.42, ringR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.setLineDash([12, 14]);
      ctx.beginPath();
      ctx.arc(WIDTH / 2, HEIGHT * 0.42, ringR + 48, elapsedSec * 0.4, elapsedSec * 0.4 + Math.PI * 1.6);
      ctx.stroke();
      ctx.restore();
    }

    _renderKineticTypography(elapsedSec, sceneState, audioEnergy) {
      const ctx = this.ctx;
      const palette = this.project.palette;
      const p = sceneState.localProgress;

      ctx.fillStyle = palette.bgPrimary;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      // Grade editorial técnica
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.045)';
      ctx.lineWidth = 1;
      const gridStep = 108;
      const offsetY = (elapsedSec * 24) % gridStep;
      for (let x = gridStep; x < WIDTH; x += gridStep) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, HEIGHT);
        ctx.stroke();
      }
      for (let y = offsetY; y < HEIGHT; y += gridStep) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(WIDTH, y);
        ctx.stroke();
      }
      ctx.restore();

      // Faixa geométrica dinâmica no centro-topo
      ctx.save();
      const slideIn = Math.min(1, p * 4.5);
      const easeOut = 1 - Math.pow(1 - slideIn, 3);
      ctx.translate((1 - easeOut) * -120, 0);

      ctx.fillStyle = palette.accentSoft;
      ctx.fillRect(92, 340, 260, 44);
      ctx.fillStyle = palette.accent;
      ctx.fillRect(92, 340, 8, 44);

      ctx.font = '600 24px "Roboto Mono", monospace';
      ctx.fillStyle = palette.accent;
      ctx.textAlign = 'left';
      ctx.fillText(`CENA 0${sceneState.sceneIndex + 1} // 05`, 118, 370);

      // Título cinético da cena
      if (sceneState.scene) {
        ctx.font = '700 66px "Inter", sans-serif';
        ctx.fillStyle = palette.text;
        this._drawWrappedText(ctx, sceneState.scene.title.toUpperCase(), 92, 470, WIDTH - 184, 78);
      }

      // Barra de energia cinética
      ctx.fillStyle = palette.accent;
      ctx.fillRect(92, 610, (WIDTH - 184) * (0.2 + audioEnergy * 0.8), 6);
      ctx.restore();
    }

    _renderAudioWaveform(frequencyData, audioEnergy) {
      if (!frequencyData || !this.project) return;
      const ctx = this.ctx;
      const palette = this.project.palette;

      const bars = 40;
      const totalWidth = 760;
      const startX = (WIDTH - totalWidth) / 2;
      const baseY = 1615;
      const step = totalWidth / bars;

      ctx.save();
      for (let i = 0; i < bars; i++) {
        const freqIdx = Math.floor((i / bars) * (frequencyData.length * 0.7));
        const val = (frequencyData[freqIdx] || 0) / 255;
        const height = 10 + val * 96 + audioEnergy * 18;

        ctx.fillStyle = palette.accent;
        ctx.globalAlpha = 0.35 + val * 0.55;
        ctx.beginPath();
        ctx.roundRect(startX + i * step, baseY - height / 2, step * 0.58, height, 4);
        ctx.fill();
      }
      ctx.restore();
    }

    _renderCaptions(elapsedSec, sceneState) {
      if (!sceneState.scene || !sceneState.scene.words.length) return;

      const ctx = this.ctx;
      const palette = this.project.palette;
      const words = sceneState.scene.words;

      // Agrupar em blocos de 3 palavras por linha de retenção
      const chunkSize = 3;
      let activeWordIdx = words.findIndex((w) => elapsedSec >= w.start && elapsedSec <= w.end);
      if (activeWordIdx === -1) {
        activeWordIdx = elapsedSec < words[0].start ? 0 : words.length - 1;
      }

      const chunkIndex = Math.floor(activeWordIdx / chunkSize);
      const visibleWords = words.slice(chunkIndex * chunkSize, chunkIndex * chunkSize + chunkSize);

      ctx.save();
      ctx.font = '700 64px "Inter", sans-serif';
      ctx.textBaseline = 'middle';

      const spaceWidth = 22;
      const wordMetrics = visibleWords.map((w) => ({
        word: w,
        width: ctx.measureText(w.text).width
      }));

      const totalLineWidth =
        wordMetrics.reduce((sum, item) => sum + item.width, 0) +
        spaceWidth * Math.max(0, wordMetrics.length - 1);

      let cursorX = (WIDTH - totalLineWidth) / 2;
      const centerY = 1230;

      // Caixa sutil de contraste atrás da legenda
      ctx.fillStyle = 'rgba(10, 12, 16, 0.72)';
      ctx.beginPath();
      ctx.roundRect(cursorX - 38, centerY - 60, totalLineWidth + 76, 120, 18);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.lineWidth = 2;
      ctx.stroke();

      wordMetrics.forEach(({ word, width }) => {
        const isCurrent = elapsedSec >= word.start && elapsedSec <= word.end;
        const scale = isCurrent ? 1.08 : 1.0;

        ctx.save();
        ctx.translate(cursorX + width / 2, centerY);
        ctx.scale(scale, scale);

        if (isCurrent) {
          ctx.fillStyle = palette.accent;
          ctx.beginPath();
          ctx.roundRect(-width / 2 - 14, -40, width + 28, 80, 12);
          ctx.fill();
          ctx.fillStyle = '#0B1320';
        } else if (word.isEmphasis) {
          ctx.fillStyle = palette.accent;
        } else {
          ctx.fillStyle = palette.text;
        }

        ctx.textAlign = 'center';
        ctx.fillText(word.text, 0, 2);
        ctx.restore();

        cursorX += width + spaceWidth;
      });

      ctx.restore();
    }

    _renderEditorialHUD(elapsedSec, sceneState) {
      if (!this.project) return;
      const ctx = this.ctx;
      const palette = this.project.palette;

      // Vinheta cinematográfica
      const vignette = ctx.createRadialGradient(WIDTH / 2, HEIGHT / 2, WIDTH * 0.35, WIDTH / 2, HEIGHT / 2, HEIGHT * 0.75);
      vignette.addColorStop(0, 'rgba(0,0,0,0)');
      vignette.addColorStop(1, 'rgba(0,0,0,0.48)');
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      // Cabeçalho discreto de categoria e título do tema
      ctx.save();
      ctx.fillStyle = 'rgba(19, 19, 20, 0.72)';
      ctx.beginPath();
      ctx.roundRect(72, 92, WIDTH - 144, 124, 14);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.font = '600 22px "Roboto Mono", monospace';
      ctx.fillStyle = palette.accent;
      ctx.textAlign = 'left';
      ctx.fillText(this.project.categoryLabel.toUpperCase(), 102, 136);

      ctx.font = '600 30px "Inter", sans-serif';
      ctx.fillStyle = palette.text;
      const shortTopic = this.project.topic.length > 46
        ? this.project.topic.slice(0, 43) + '...'
        : this.project.topic;
      ctx.fillText(shortTopic, 102, 184);

      // Barra de progresso discreta de 30s no rodapé
      const progressRatio = Math.max(0, Math.min(1, elapsedSec / 30));
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(72, HEIGHT - 90, WIDTH - 144, 6);
      ctx.fillStyle = palette.accent;
      ctx.fillRect(72, HEIGHT - 90, (WIDTH - 144) * progressRatio, 6);

      ctx.font = '500 22px "Roboto Mono", monospace';
      ctx.fillStyle = 'rgba(227, 227, 227, 0.7)';
      ctx.textAlign = 'right';
      ctx.fillText(`${elapsedSec.toFixed(1)}s / 30.0s`, WIDTH - 72, HEIGHT - 110);
      ctx.restore();
    }

    _applyTransitionOverlay(sceneState) {
      if (!sceneState.scene) return;
      const t = sceneState.localTime;
      const transition = sceneState.scene.transition;
      const ctx = this.ctx;

      if (t < 0.35 && sceneState.sceneIndex > 0) {
        const alpha = 1 - t / 0.35;
        ctx.save();
        if (transition === 'flash-cut') {
          ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.55})`;
          ctx.fillRect(0, 0, WIDTH, HEIGHT);
        } else if (transition === 'wipe-vertical') {
          ctx.fillStyle = this.project.palette.bgPrimary;
          ctx.fillRect(0, 0, WIDTH, HEIGHT * alpha);
        } else if (transition === 'glitch-cut') {
          ctx.fillStyle = this.project.palette.accentSoft;
          for (let i = 0; i < 6; i++) {
            const barY = ((i * 310 + t * 900) % HEIGHT);
            ctx.fillRect(0, barY, WIDTH, 28 * alpha);
          }
        } else {
          ctx.fillStyle = `rgba(0, 0, 0, ${alpha * 0.65})`;
          ctx.fillRect(0, 0, WIDTH, HEIGHT);
        }
        ctx.restore();
      }
    }

    _drawWrappedText(ctx, text, x, y, maxWidth, lineHeight) {
      const words = text.split(' ');
      let line = '';
      let cursorY = y;

      for (let i = 0; i < words.length; i++) {
        const testLine = line + words[i] + ' ';
        const metrics = ctx.measureText(testLine);
        if (metrics.width > maxWidth && i > 0) {
          ctx.fillText(line.trim(), x, cursorY);
          line = words[i] + ' ';
          cursorY += lineHeight;
        } else {
          line = testLine;
        }
      }
      ctx.fillText(line.trim(), x, cursorY);
    }

    renderFrame(elapsedSec, audioEnergy, frequencyData, isIdle) {
      if (!this.project) {
        this.ctx.fillStyle = '#131314';
        this.ctx.fillRect(0, 0, WIDTH, HEIGHT);
        return;
      }

      const sceneState = this._getSceneState(elapsedSec);
      const mode = this.project.visualMode || '3d';

      if (mode === '3d') {
        this._render3DBackground(elapsedSec, sceneState, audioEnergy);
      } else if (mode === '2d') {
        this._render2DParallax(elapsedSec, sceneState, audioEnergy);
      } else {
        this._renderKineticTypography(elapsedSec, sceneState, audioEnergy);
      }

      this._renderAudioWaveform(frequencyData, audioEnergy);
      this._renderEditorialHUD(elapsedSec, sceneState);

      if (!isIdle) {
        this._renderCaptions(elapsedSec, sceneState);
        this._applyTransitionOverlay(sceneState);
      } else {
        this._renderCaptions(0.35, sceneState);
      }
    }
  }

  global.VideoEngine = VideoEngine;
})(window);
