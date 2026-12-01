(function (global) {
  'use strict';

  /**
   * Sistema de Narração Neural (Web Speech API), Sintetizador de Trilha/SFX (Web Audio API)
   * e Gravação Sincronizada em Tempo Real via MediaRecorder a 8 Mbps.
   */

  class AudioExportEngine {
    constructor() {
      this.audioCtx = null;
      this.masterGain = null;
      this.streamDest = null;
      this.analyser = null;
      this.freqBuffer = null;
      this.schedulerTimer = null;
      this.voices = [];
      this.recorder = null;
      this.recordedChunks = [];
      this.isDisposed = false;

      this._loadVoices();
      if (global.speechSynthesis && 'onvoiceschanged' in global.speechSynthesis) {
        global.speechSynthesis.onvoiceschanged = () => this._loadVoices();
      }
    }

    _loadVoices() {
      if (!global.speechSynthesis) return;
      this.voices = global.speechSynthesis.getVoices() || [];
    }

    _selectBestPortugueseVoice() {
      if (!this.voices.length) this._loadVoices();
      const ptVoices = this.voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith('pt'));
      if (!ptVoices.length) return null;

      // Prioriza vozes neurais naturais do Google ou Microsoft em pt-BR
      const preferredOrder = [
        (v) => v.lang.toLowerCase() === 'pt-br' && /natural|google|luciana|francisca|antonio/i.test(v.name),
        (v) => v.lang.toLowerCase() === 'pt-br',
        (v) => v.lang.toLowerCase().startsWith('pt')
      ];

      for (const predicate of preferredOrder) {
        const match = ptVoices.find(predicate);
        if (match) return match;
      }
      return ptVoices[0];
    }

    initAudioGraph(bpm, category) {
      this.disposeAudio();
      this.isDisposed = false;

      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      this.audioCtx = new AudioCtx();

      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume();
      }

      const compressor = this.audioCtx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 18;
      compressor.ratio.value = 6;

      this.masterGain = this.audioCtx.createGain();
      this.masterGain.gain.value = 0.65;

      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 128;
      this.freqBuffer = new Uint8Array(this.analyser.frequencyBinCount);

      this.streamDest = this.audioCtx.createMediaStreamDestination();

      this.masterGain.connect(compressor);
      compressor.connect(this.analyser);
      this.analyser.connect(this.audioCtx.destination);
      compressor.connect(this.streamDest);

      this._startAmbientSoundtrack(bpm || 100, category || 'curiosidade');
    }

    _startAmbientSoundtrack(bpm, category) {
      const ctx = this.audioCtx;
      const beatSec = 60 / bpm;

      // Escalas musicais por categoria
      const scales = {
        suspense: [110.0, 116.54, 130.81, 164.81],
        tecnologia: [130.81, 155.56, 196.0, 233.08],
        curiosidade: [146.83, 174.61, 220.0, 261.63],
        motivacional: [130.81, 164.81, 196.0, 246.94],
        financas: [123.47, 146.83, 185.0, 220.0]
      };

      const notes = scales[category] || scales.curiosidade;
      let step = 0;

      const scheduleStep = () => {
        if (this.isDisposed || !this.audioCtx) return;
        const now = ctx.currentTime;

        // Pulso grave no tempo 1 e 3
        if (step % 2 === 0) {
          this._playSynthBass(notes[Math.floor(step / 4) % notes.length] * 0.5, now, beatSec * 1.6);
        }

        // Pad harmônico suave a cada 4 tempos
        if (step % 4 === 0) {
          const root = notes[(step / 4) % notes.length];
          this._playAmbientPad(root, now, beatSec * 3.8);
        }

        // Batida rítmica discreta
        this._playSoftPulse(now, step % 4 === 0 ? 0.08 : 0.035);

        step++;
      };

      scheduleStep();
      this.schedulerTimer = setInterval(scheduleStep, beatSec * 1000);
    }

    _playSynthBass(freq, startTime, duration) {
      const ctx = this.audioCtx;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, startTime);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(240, startTime);

      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.exponentialRampToValueAtTime(0.24, startTime + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);

      osc.start(startTime);
      osc.stop(startTime + duration + 0.05);
    }

    _playAmbientPad(freq, startTime, duration) {
      const ctx = this.audioCtx;
      [1, 1.5].forEach((ratio) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * ratio, startTime);

        gain.gain.setValueAtTime(0.001, startTime);
        gain.gain.linearRampToValueAtTime(0.075, startTime + duration * 0.3);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

        osc.connect(gain);
        gain.connect(this.masterGain);

        osc.start(startTime);
        osc.stop(startTime + duration + 0.05);
      });
    }

    _playSoftPulse(startTime, level) {
      const ctx = this.audioCtx;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(140, startTime);
      osc.frequency.exponentialRampToValueAtTime(42, startTime + 0.08);

      gain.gain.setValueAtTime(level, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.09);

      osc.connect(gain);
      gain.connect(this.masterGain);

      osc.start(startTime);
      osc.stop(startTime + 0.1);
    }

    triggerSFX(type) {
      if (!this.audioCtx || this.isDisposed) return;
      const ctx = this.audioCtx;
      const now = ctx.currentTime;

      if (type === 'impact') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(160, now);
        osc.frequency.exponentialRampToValueAtTime(34, now + 0.45);
        gain.gain.setValueAtTime(0.38, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.52);
      } else if (type === 'whoosh') {
        const bufferSize = ctx.sampleRate * 0.45;
        const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        const noise = ctx.createBufferSource();
        noise.buffer = noiseBuffer;

        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(320, now);
        filter.frequency.exponentialRampToValueAtTime(2200, now + 0.22);
        filter.frequency.exponentialRampToValueAtTime(480, now + 0.45);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.22, now + 0.18);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);
        noise.start(now);
      } else if (type === 'chime' || type === 'pulse') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(type === 'chime' ? 587.33 : 440, now);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.38);
      } else if (type === 'riser') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(180, now);
        osc.frequency.exponentialRampToValueAtTime(520, now + 0.7);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.08, now + 0.55);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.75);
      }
    }

    speakScene(text, durationSec) {
      if (!global.speechSynthesis || !text) return;
      try {
        global.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        const voice = this._selectBestPortugueseVoice();
        if (voice) {
          utterance.voice = voice;
          utterance.lang = voice.lang;
        } else {
          utterance.lang = 'pt-BR';
        }

        // Ajusta velocidade da fala para caber confortavelmente nos 6 segundos da cena
        const wordsCount = text.trim().split(/\s+/).length;
        const estimatedNaturalSec = wordsCount / 2.6;
        const rate = Math.max(0.95, Math.min(1.28, estimatedNaturalSec / Math.max(4.5, durationSec - 0.6)));
        utterance.rate = rate;
        utterance.pitch = 1.0;
        utterance.volume = 0.95;

        global.speechSynthesis.speak(utterance);
      } catch (err) {
        // Falha silenciosa caso speechSynthesis esteja bloqueado no ambiente
      }
    }

    stopSpeech() {
      if (global.speechSynthesis) {
        try {
          global.speechSynthesis.cancel();
        } catch (err) {}
      }
    }

    getAudioTelemetry() {
      if (!this.analyser || !this.freqBuffer) {
        return { energy: 0.15, freqData: null };
      }
      this.analyser.getByteFrequencyData(this.freqBuffer);
      let sum = 0;
      for (let i = 0; i < 24; i++) {
        sum += this.freqBuffer[i];
      }
      const energy = Math.min(1, sum / (24 * 255));
      return { energy, freqData: this.freqBuffer };
    }

    startRecording(canvasElement, onComplete, onError) {
      this.recordedChunks = [];

      const videoStream = canvasElement.captureStream(60);
      const tracks = [...videoStream.getVideoTracks()];

      if (this.streamDest && this.streamDest.stream) {
        tracks.push(...this.streamDest.stream.getAudioTracks());
      }

      const combinedStream = new MediaStream(tracks);

      const mimeCandidates = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm;codecs=h264,opus',
        'video/webm'
      ];

      let selectedMime = '';
      for (const mime of mimeCandidates) {
        if (global.MediaRecorder && MediaRecorder.isTypeSupported(mime)) {
          selectedMime = mime;
          break;
        }
      }

      const options = selectedMime
        ? { mimeType: selectedMime, videoBitsPerSecond: 8000000, audioBitsPerSecond: 192000 }
        : { videoBitsPerSecond: 8000000 };

      try {
        this.recorder = new MediaRecorder(combinedStream, options);
      } catch (err) {
        try {
          this.recorder = new MediaRecorder(combinedStream);
        } catch (fatalErr) {
          if (onError) onError(fatalErr);
          return null;
        }
      }

      this.recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          this.recordedChunks.push(event.data);
        }
      };

      this.recorder.onstop = () => {
        const blobType = selectedMime || 'video/webm';
        const videoBlob = new Blob(this.recordedChunks, { type: blobType });
        if (onComplete) onComplete(videoBlob);
      };

      this.recorder.onerror = (event) => {
        if (onError) onError(event.error || new Error('Erro na gravação MediaRecorder'));
      };

      this.recorder.start(250);

      return {
        stop: () => {
          if (this.recorder && this.recorder.state !== 'inactive') {
            this.recorder.stop();
          }
        }
      };
    }

    disposeAudio() {
      this.isDisposed = true;
      this.stopSpeech();
      if (this.schedulerTimer) {
        clearInterval(this.schedulerTimer);
        this.schedulerTimer = null;
      }
      if (this.audioCtx) {
        try {
          this.audioCtx.close();
        } catch (err) {}
        this.audioCtx = null;
      }
      this.masterGain = null;
      this.streamDest = null;
      this.analyser = null;
    }
  }

  global.AudioExportEngine = AudioExportEngine;
})(window);
