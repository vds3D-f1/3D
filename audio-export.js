/**
 * audio-export.js — Narração Neural Web Speech + Trilha/SFX Web Audio + MediaRecorder (8 Mbps)
 * Captura vídeo (60 FPS) e áudio sintetizado sincronizados em tempo real.
 */
(function (global) {
  "use strict";

  let audioCtx = null;
  let destinationNode = null;
  let analyserNode = null;
  let freqData = null;
  let masterGain = null;
  let musicIntervalId = null;

  let mediaRecorder = null;
  let recordedChunks = [];
  let activeStream = null;
  let stopResolver = null;
  let isRecording = false;
  let currentScript = null;

  const MUSIC_SCALES = {
    drone: [110, 130.81, 146.83, 164.81],      // A2 minor sombrio
    tech: [130.81, 164.81, 196.0, 246.94],     // C3 maj7 limpo
    corporate: [146.83, 185.0, 220.0, 277.18], // D3 executivo
    uplift: [164.81, 207.65, 246.94, 329.63],  // E3 motivacional
    ambient: [110, 146.83, 164.81, 220.0]      // A2 documentário
  };

  function selectPortugueseVoice() {
    if (!("speechSynthesis" in global)) return null;
    const voices = global.speechSynthesis.getVoices() || [];
    const ptVoices = voices.filter((v) =>
      (v.lang || "").toLowerCase().startsWith("pt")
    );
    if (ptVoices.length === 0) return null;

    // Prioriza vozes neurais / Google / Microsoft em Português do Brasil
    const priority = ptVoices.find((v) =>
      /google|neural|natural|francisca|antonio|luciana/i.test(v.name)
    );
    return priority || ptVoices.find((v) => v.lang.toLowerCase() === "pt-br") || ptVoices[0];
  }

  function speakText(text) {
    if (!("speechSynthesis" in global) || !text) return;
    try {
      global.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "pt-BR";
      utterance.rate = 1.06;
      utterance.pitch = 1.0;
      const voice = selectPortugueseVoice();
      if (voice) utterance.voice = voice;
      global.speechSynthesis.speak(utterance);
    } catch (_) {
      // Ignora falhas de permissão de fala em navegadores restritos
    }
  }

  function playSfx(type) {
    if (!audioCtx || !masterGain) return;
    const now = audioCtx.currentTime;

    if (type === "whoosh") {
      const bufferSize = Math.floor(audioCtx.sampleRate * 0.35);
      const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
      }

      const noise = audioCtx.createBufferSource();
      noise.buffer = buffer;

      const filter = audioCtx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(300, now);
      filter.frequency.exponentialRampToValueAtTime(1800, now + 0.32);

      const gain = audioCtx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);
      noise.start(now);
      noise.stop(now + 0.35);
    } else if (type === "impact") {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(135, now);
      osc.frequency.exponentialRampToValueAtTime(36, now + 0.45);

      gain.gain.setValueAtTime(0.45, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.5);
    } else {
      // pulse / batida sutil
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.16);

      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.2);
    }
  }

  function startSoundtrackLoop(style) {
    const scale = MUSIC_SCALES[style] || MUSIC_SCALES.ambient;
    let step = 0;

    const triggerPadNote = () => {
      if (!audioCtx || !masterGain || !isRecording) return;
      const now = audioCtx.currentTime;
      const freq = scale[step % scale.length];
      step += 1;

      const osc = audioCtx.createOscillator();
      const subOsc = audioCtx.createOscillator();
      const filter = audioCtx.createBiquadFilter();
      const gain = audioCtx.createGain();

      osc.type = style === "tech" ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, now);

      subOsc.type = "sine";
      subOsc.frequency.setValueAtTime(freq * 0.5, now);

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(900, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.16, now + 0.35);
      gain.gain.exponentialRampToValueAtTime(0.015, now + 1.45);

      osc.connect(filter);
      subOsc.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);

      osc.start(now);
      subOsc.start(now);
      osc.stop(now + 1.5);
      subOsc.stop(now + 1.5);
    };

    triggerPadNote();
    musicIntervalId = setInterval(triggerPadNote, 1500);
  }

  function getSupportedMimeType() {
    const candidates = [
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm",
      "video/mp4"
    ];
    if (typeof MediaRecorder === "undefined") return "";
    return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || "";
  }

  async function startRecording(canvas, script, options = {}) {
    abortRecording();
    currentScript = script;
    recordedChunks = [];
    isRecording = true;

    const AudioContextClass = global.AudioContext || global.webkitAudioContext;
    audioCtx = new AudioContextClass();
    if (audioCtx.state === "suspended") {
      await audioCtx.resume();
    }

    destinationNode = audioCtx.createMediaStreamDestination();
    analyserNode = audioCtx.createAnalyser();
    analyserNode.fftSize = 64;
    freqData = new Uint8Array(analyserNode.frequencyBinCount);

    masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.85;
    masterGain.connect(analyserNode);
    analyserNode.connect(destinationNode);
    masterGain.connect(audioCtx.destination);

    startSoundtrackLoop(script.musicStyle);

    const fps = options.fps || 60;
    const bitrate = options.bitrate || 8000000;
    const canvasStream = canvas.captureStream(fps);
    const combinedTracks = [
      ...canvasStream.getVideoTracks(),
      ...destinationNode.stream.getAudioTracks()
    ];
    activeStream = new MediaStream(combinedTracks);

    const mimeType = getSupportedMimeType();
    const recorderOpts = { videoBitsPerSecond: bitrate };
    if (mimeType) recorderOpts.mimeType = mimeType;

    mediaRecorder = new MediaRecorder(activeStream, recorderOpts);
    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        recordedChunks.push(e.data);
      }
    };

    mediaRecorder.start(250);
  }

  function onSceneChange(sceneIndex, scene) {
    if (!isRecording || !scene) return;
    playSfx(scene.sfx || "whoosh");
    speakText(scene.narration || scene.text || "");
  }

  function getAudioLevel() {
    if (!analyserNode || !freqData) return 0.15;
    analyserNode.getByteFrequencyData(freqData);
    let sum = 0;
    for (let i = 0; i < freqData.length; i++) {
      sum += freqData[i];
    }
    return Math.min(1, sum / (freqData.length * 180));
  }

  function cleanupAudio() {
    isRecording = false;
    if (musicIntervalId) {
      clearInterval(musicIntervalId);
      musicIntervalId = null;
    }
    if ("speechSynthesis" in global) {
      try {
        global.speechSynthesis.cancel();
      } catch (_) {}
    }
    if (activeStream) {
      activeStream.getTracks().forEach((track) => track.stop());
      activeStream = null;
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    analyserNode = null;
    destinationNode = null;
    masterGain = null;
  }

  function stopRecording() {
    return new Promise((resolve) => {
      if (!mediaRecorder || mediaRecorder.state === "inactive") {
        cleanupAudio();
        resolve(null);
        return;
      }

      stopResolver = resolve;
      mediaRecorder.onstop = () => {
        const mime = mediaRecorder.mimeType || "video/webm";
        const blob = new Blob(recordedChunks, { type: mime });
        recordedChunks = [];
        cleanupAudio();
        if (stopResolver) {
          stopResolver(blob);
          stopResolver = null;
        }
      };

      mediaRecorder.stop();
    });
  }

  function abortRecording() {
    if (mediaRecorder && mediaRecorder.state !== "inactive") {
      try {
        mediaRecorder.onstop = null;
        mediaRecorder.stop();
      } catch (_) {}
    }
    recordedChunks = [];
    mediaRecorder = null;
    cleanupAudio();
  }

  // Pré-carrega lista de vozes do navegador
  if ("speechSynthesis" in global) {
    global.speechSynthesis.getVoices();
  }

  global.AudioExport = {
    startRecording,
    stopRecording,
    abortRecording,
    onSceneChange,
    getAudioLevel
  };
})(window);
