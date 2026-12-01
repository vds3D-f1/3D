(function (global) {
  'use strict';

  /**
   * Motor Interno de Direção Semântica e Geração Procedural de Roteiros (Zero API)
   * Analisa o tema, identifica categoria/tom e estrutura 5 cenas exatas de 6 segundos (total 30s).
   */

  const CATEGORIES = {
    suspense: {
      label: 'Suspense e Mistério',
      bpm: 84,
      keywords: [
        'misterio', 'misterioso', 'oculto', 'segredo', 'sombra', 'desaparec', 'oceano',
        'profundo', 'abismo', 'espaco', 'escuro', 'noite', 'inexplicavel', 'medo',
        'enigma', 'silencio', 'bunker', 'subterraneo', 'teoria', 'desconhecido', 'fantasma',
        'anomalia', 'sinal', 'perdido', 'crime', 'estranho', 'assustador'
      ],
      palette: {
        bgPrimary: '#080B10',
        bgSecondary: '#111824',
        accent: '#68A3E8',
        accentSoft: 'rgba(104, 163, 232, 0.22)',
        text: '#EDF2F7',
        particle: '#8AB4F8'
      },
      cameras: ['dolly-in', 'orbit-slow', 'tilt-up', 'pan-right', 'zoom-pulse'],
      transitions: ['crossfade', 'glitch-cut', 'crossfade', 'flash-cut', 'crossfade'],
      sfx: ['impact', 'riser', 'whoosh', 'impact', 'pulse']
    },
    tecnologia: {
      label: 'Tecnologia e Futuro',
      bpm: 112,
      keywords: [
        'ia', 'inteligencia', 'artificial', 'tecnologia', 'algoritmo', 'codigo', 'robo',
        'computador', 'quantico', 'chip', 'dados', 'rede', 'futuro', 'software', 'app',
        'digital', 'neural', 'sistema', 'automacao', 'servidor', 'internet', 'cibernetico',
        'hardware', 'processador', 'engenharia', 'inovacao', 'cripto', 'blockchain'
      ],
      palette: {
        bgPrimary: '#0B0F14',
        bgSecondary: '#131B26',
        accent: '#8AB4F8',
        accentSoft: 'rgba(138, 180, 248, 0.22)',
        text: '#F1F5F9',
        particle: '#A5C8FF'
      },
      cameras: ['orbit-slow', 'dolly-in', 'pan-right', 'zoom-pulse', 'tilt-up'],
      transitions: ['glitch-cut', 'wipe-vertical', 'flash-cut', 'crossfade', 'wipe-vertical'],
      sfx: ['pulse', 'whoosh', 'chime', 'whoosh', 'impact']
    },
    curiosidade: {
      label: 'Curiosidade e Ciência',
      bpm: 102,
      keywords: [
        'porque', 'por que', 'como', 'fato', 'ciencia', 'universo', 'planeta', 'corpo',
        'cerebro', 'historia', 'mundo', 'animal', 'natureza', 'tempo', 'gravidade',
        'estrela', 'terra', 'agua', 'raro', 'incrivel', 'descobri', 'verdade', 'mito',
        'biologia', 'fisica', 'quimica', 'recorde', 'maior', 'menor'
      ],
      palette: {
        bgPrimary: '#0E1116',
        bgSecondary: '#18202B',
        accent: '#78C2AD',
        accentSoft: 'rgba(120, 194, 173, 0.22)',
        text: '#F0F4F8',
        particle: '#9ED8C8'
      },
      cameras: ['pan-right', 'dolly-in', 'orbit-slow', 'tilt-up', 'zoom-pulse'],
      transitions: ['crossfade', 'wipe-vertical', 'crossfade', 'flash-cut', 'crossfade'],
      sfx: ['chime', 'whoosh', 'pulse', 'whoosh', 'impact']
    },
    motivacional: {
      label: 'Motivacional e Foco',
      bpm: 96,
      keywords: [
        'sucesso', 'disciplina', 'foco', 'habito', 'mentalidade', 'vencer', 'meta',
        'objetivo', 'rotina', 'acordar', 'treino', 'superacao', 'vida', 'mudar',
        'evolucao', 'forca', 'consistencia', 'proposito', 'coragem', 'lideranca',
        'produtividade', 'trabalho', 'conquista', 'persistencia', 'sonho'
      ],
      palette: {
        bgPrimary: '#11100E',
        bgSecondary: '#1F1C18',
        accent: '#E2B66D',
        accentSoft: 'rgba(226, 182, 109, 0.22)',
        text: '#F7F4EF',
        particle: '#ECCB92'
      },
      cameras: ['tilt-up', 'dolly-in', 'pan-right', 'zoom-pulse', 'orbit-slow'],
      transitions: ['crossfade', 'flash-cut', 'crossfade', 'wipe-vertical', 'crossfade'],
      sfx: ['impact', 'riser', 'whoosh', 'impact', 'chime']
    },
    financas: {
      label: 'Finanças e Negócios',
      bpm: 106,
      keywords: [
        'dinheiro', 'investir', 'investimento', 'renda', 'juros', 'mercado', 'empresa',
        'negocio', 'lucro', 'vendas', 'pix', 'banco', 'riqueza', 'patrimonio', 'acao',
        'acoes', 'economia', 'inflacao', 'imposto', 'empreender', 'capital', 'preco',
        'cliente', 'escala', 'faturamento', 'caixa', 'divida', 'salario'
      ],
      palette: {
        bgPrimary: '#0A100D',
        bgSecondary: '#13201A',
        accent: '#81C995',
        accentSoft: 'rgba(129, 197, 149, 0.22)',
        text: '#EFF5F1',
        particle: '#A6DBB4'
      },
      cameras: ['dolly-in', 'pan-right', 'zoom-pulse', 'orbit-slow', 'tilt-up'],
      transitions: ['wipe-vertical', 'crossfade', 'flash-cut', 'wipe-vertical', 'crossfade'],
      sfx: ['chime', 'pulse', 'whoosh', 'impact', 'chime']
    }
  };

  function normalizeText(str) {
    return (str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  }

  function extractCoreSubject(rawTopic) {
    let clean = (rawTopic || '').trim().replace(/[?!.]+$/g, '');
    clean = clean.replace(/^(por que|porque|como|o que e|o segredo de|a verdade sobre|entenda)\s+/i, '');
    if (clean.length < 4) {
      return rawTopic.trim() || 'este fenômeno';
    }
    return clean.charAt(0).toLowerCase() + clean.slice(1);
  }

  function detectCategory(rawTopic) {
    const normalized = normalizeText(rawTopic);
    const scores = {
      suspense: 0,
      tecnologia: 0,
      curiosidade: 0,
      motivacional: 0,
      financas: 0
    };

    Object.keys(CATEGORIES).forEach((catKey) => {
      CATEGORIES[catKey].keywords.forEach((kw) => {
        if (normalized.includes(kw)) {
          scores[catKey] += kw.length > 5 ? 2 : 1;
        }
      });
    });

    let bestCategory = 'curiosidade';
    let bestScore = -1;

    Object.keys(scores).forEach((catKey) => {
      if (scores[catKey] > bestScore) {
        bestScore = scores[catKey];
        bestCategory = catKey;
      }
    });

    if (bestScore === 0) {
      bestCategory = 'curiosidade';
    }

    return bestCategory;
  }

  function buildTemplatesByCategory(categoryKey, topic, subject) {
    const cleanTopic = topic.trim().replace(/[?!.]+$/g, '');

    const bank = {
      suspense: [
        {
          title: 'Gancho de Tensão',
          narration: `Pouca gente percebe o que realmente está oculto quando analisamos ${subject}.`
        },
        {
          title: 'Escala do Desconhecido',
          narration: `Os registros oficiais revelam apenas uma fração mínima desse ambiente extremo.`
        },
        {
          title: 'O Ponto Crítico',
          narration: `Em condições reais, cada detalhe altera completamente nossa percepção de risco.`
        },
        {
          title: 'A Evidência Central',
          narration: `É exatamente nesse limite que os sensores comuns deixam de responder.`
        },
        {
          title: 'Conclusão Aberta',
          narration: `Compreender ${subject} mostra quanto ainda não foi totalmente explorado.`
        }
      ],
      tecnologia: [
        {
          title: 'Abertura Direta',
          narration: `A arquitetura por trás de ${subject} mudou a velocidade da engenharia moderna.`
        },
        {
          title: 'Processamento em Camadas',
          narration: `Cada ciclo executa milhares de verificações em frações de milissegundos.`
        },
        {
          title: 'Eficiência Estrutural',
          narration: `O grande salto acontece quando o sistema elimina gargalos e opera em paralelo.`
        },
        {
          title: 'Impacto Prático',
          narration: `Isso transforma tarefas complexas em fluxos contínuos de alta precisão.`
        },
        {
          title: 'Síntese Técnica',
          narration: `Dominar os fundamentos de ${subject} define quem constrói o próximo padrão.`
        }
      ],
      curiosidade: [
        {
          title: 'Pergunta de Retenção',
          narration: `Você já parou para pensar por que ${cleanTopic} funciona exatamente assim?`
        },
        {
          title: 'Contexto Factual',
          narration: `A explicação envolve forças invisíveis que atuam em escalas difíceis de imaginar.`
        },
        {
          title: 'Comparação Direta',
          narration: `Quando colocamos os números lado a lado, o contraste surpreende imediatamente.`
        },
        {
          title: 'Mecanismo Oculto',
          narration: `Esse equilíbrio preciso sustenta o fenômeno do início ao fim sem interrupções.`
        },
        {
          title: 'Fechamento Memorável',
          narration: `Agora fica claro por que ${subject} continua intrigando pesquisadores no mundo todo.`
        }
      ],
      motivacional: [
        {
          title: 'Quebra de Padrão',
          narration: `A diferença entre intenção e resultado real começa na construção de ${subject}.`
        },
        {
          title: 'Pressão do Processo',
          narration: `Ninguém sustenta resultados sólidos sem atravessar os dias em que nada parece avançar.`
        },
        {
          title: 'Ajuste de Rota',
          narration: `Disciplina é executar o plano mesmo quando a motivação inicial desaparece.`
        },
        {
          title: 'Efeito Composto',
          narration: `Pequenas entregas diárias acumulam uma vantagem impossível de ignorar ao longo do tempo.`
        },
        {
          title: 'Chamada de Ação',
          narration: `Transforme ${subject} em método hoje e deixe a consistência responder por você.`
        }
      ],
      financas: [
        {
          title: 'Alerta Financeiro',
          narration: `A maioria perde margem todos os meses por ignorar a lógica de ${subject}.`
        },
        {
          title: 'Fluxo de Capital',
          narration: `Dinheiro parado sem estratégia perde poder de compra silenciosamente a cada ciclo.`
        },
        {
          title: 'Alavanca de Crescimento',
          narration: `Quando você mede custo, retorno e tempo juntos, cada decisão fica previsível.`
        },
        {
          title: 'Escala Inteligente',
          narration: `É a consistência na alocação que separa renda pontual de patrimônio duradouro.`
        },
        {
          title: 'Diretriz Final',
          narration: `Trate ${subject} com método numérico e proteja o crescimento do seu caixa.`
        }
      ]
    };

    return bank[categoryKey] || bank.curiosidade;
  }

  function extractEmphasisWords(text, topicKeywords) {
    const words = text.replace(/[.,!?;:()"]/g, '').split(/\s+/).filter(Boolean);
    const emphasis = new Set();

    words.forEach((w) => {
      const norm = normalizeText(w);
      if (norm.length >= 7 || topicKeywords.includes(norm)) {
        emphasis.add(norm);
      }
    });

    if (emphasis.size === 0 && words.length > 1) {
      emphasis.add(normalizeText(words[words.length - 1]));
    }

    return Array.from(emphasis);
  }

  function rebuildWordTimings(scene, topicWords) {
    const rawWords = (scene.narration || '').trim().split(/\s+/).filter(Boolean);
    const emphasisList = scene.emphasisWords && scene.emphasisWords.length
      ? scene.emphasisWords
      : extractEmphasisWords(scene.narration || '', topicWords || []);

    if (rawWords.length === 0) {
      scene.words = [];
      return scene;
    }

    // Distribuição proporcional pelo peso silábico/comprimento dentro da janela útil (5.4s de 6.0s)
    const usableDuration = Math.max(4.5, (scene.duration || 6) - 0.55);
    const leadOffset = 0.2;
    const weights = rawWords.map((w) => Math.max(2, w.replace(/[^a-zA-ZÀ-ÿ0-9]/g, '').length));
    const totalWeight = weights.reduce((acc, val) => acc + val, 0);

    let cursor = scene.startTime + leadOffset;
    scene.words = rawWords.map((wordText, i) => {
      const span = (weights[i] / totalWeight) * usableDuration;
      const start = cursor;
      const end = cursor + span;
      cursor = end;
      const cleanNorm = normalizeText(wordText.replace(/[.,!?;:()"]/g, ''));
      const isEmphasis = emphasisList.includes(cleanNorm);

      return {
        text: wordText,
        start,
        end,
        isEmphasis
      };
    });

    scene.emphasisWords = emphasisList;
    return scene;
  }

  function analyzeAndGenerate(topic, visualMode) {
    const safeTopic = (topic || '').trim() || 'Por que o oceano profundo é mais misterioso que o espaço';
    const categoryKey = detectCategory(safeTopic);
    const catConfig = CATEGORIES[categoryKey];
    const subject = extractCoreSubject(safeTopic);
    const templates = buildTemplatesByCategory(categoryKey, safeTopic, subject);

    const topicWords = normalizeText(safeTopic)
      .split(/\s+/)
      .filter((w) => w.length >= 4);

    const scenes = templates.map((tpl, idx) => {
      const startTime = idx * 6;
      const duration = 6;
      const scene = {
        index: idx,
        startTime,
        endTime: startTime + duration,
        duration,
        title: tpl.title,
        narration: tpl.narration,
        cameraMove: catConfig.cameras[idx % catConfig.cameras.length],
        transition: catConfig.transitions[idx % catConfig.transitions.length],
        sfx: catConfig.sfx[idx % catConfig.sfx.length],
        emphasisWords: extractEmphasisWords(tpl.narration, topicWords),
        words: []
      };
      return rebuildWordTimings(scene, topicWords);
    });

    return {
      id: 'proj_' + Date.now(),
      topic: safeTopic,
      category: categoryKey,
      categoryLabel: catConfig.label,
      bpm: catConfig.bpm,
      visualMode: visualMode || '3d',
      palette: Object.assign({}, catConfig.palette),
      scenes
    };
  }

  global.AIDirector = {
    analyzeAndGenerate,
    rebuildWordTimings
  };
})(window);
