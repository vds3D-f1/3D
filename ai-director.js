/**
 * ai-director.js — Motor Semântico e Diretor Procedural de Roteiros (Zero API)
 * Analisa o tema digitado, identifica categoria/tom e gera 5 cenas de 6 segundos
 * (30s totais) com câmera, paleta de cores, transições, SFX e legendas sincronizadas.
 */
(function (global) {
  "use strict";

  const PROFILES = {
    suspense: {
      category: "Suspense / Mistério",
      tone: "Sombrio Abissal",
      keywords: [
        "oceano", "abismo", "profundo", "misterio", "misterioso", "escuro", "medo",
        "oculto", "desconhecido", "sombra", "desapareceu", "noite", "segredo", "silencio",
        "profundidade", "monstro", "terror", "enigma", "estranho", "buraco negro"
      ],
      palette: {
        bgPrimary: "#060911",
        bgSecondary: "#0F1B2E",
        accent: "#5C9CE6",
        particle: "#8AB4F8",
        text: "#F1F3F4"
      },
      musicStyle: "drone",
      sfxSequence: ["impact", "whoosh", "pulse", "whoosh", "impact"],
      transitions: ["fadeDark", "zoomCut", "glitchSlide", "fadeDark", "zoomOut"]
    },
    tecnologia: {
      category: "Tecnologia / Ciência",
      tone: "Cibernético Limpo",
      keywords: [
        "ia", "inteligencia", "artificial", "futuro", "robo", "codigo", "computador",
        "algoritmo", "espaco", "universo", "planeta", "quantum", "quantico", "chip",
        "sistema", "dados", "rede", "digital", "nave", "tecnologia", "engenharia"
      ],
      palette: {
        bgPrimary: "#090E16",
        bgSecondary: "#132238",
        accent: "#8AB4F8",
        particle: "#64D2FF",
        text: "#E8EAED"
      },
      musicStyle: "tech",
      sfxSequence: ["whoosh", "pulse", "whoosh", "impact", "pulse"],
      transitions: ["scanWipe", "zoomCut", "slideLeft", "scanWipe", "fadeDark"]
    },
    financas: {
      category: "Finanças / Negócios",
      tone: "Executivo Preciso",
      keywords: [
        "dinheiro", "rico", "riqueza", "investir", "investimento", "negocio", "empresa",
        "lucro", "mercado", "pix", "banco", "renda", "milhao", "economia", "vendas",
        "empreender", "capital", "patrimonio", "juros", "estrategia", "carreira"
      ],
      palette: {
        bgPrimary: "#0B1110",
        bgSecondary: "#142621",
        accent: "#81C995",
        particle: "#A8DAB5",
        text: "#F1F3F4"
      },
      musicStyle: "corporate",
      sfxSequence: ["impact", "pulse", "whoosh", "pulse", "impact"],
      transitions: ["slideUp", "zoomCut", "slideLeft", "fadeDark", "zoomOut"]
    },
    motivacional: {
      category: "Motivacional / Mentalidade",
      tone: "Cinematográfico Elevado",
      keywords: [
        "foco", "disciplina", "sucesso", "vencer", "mente", "habito", "tempo",
        "superar", "forca", "coragem", "objetivo", "sonho", "rotina", "evolucao",
        "produtividade", "consistencia", "meta", "atitude", "mudanca", "vida"
      ],
      palette: {
        bgPrimary: "#12100E",
        bgSecondary: "#261F18",
        accent: "#F6AD55",
        particle: "#FBD38D",
        text: "#F7FAFC"
      },
      musicStyle: "uplift",
      sfxSequence: ["impact", "whoosh", "impact", "whoosh", "impact"],
      transitions: ["zoomCut", "slideUp", "fadeDark", "zoomCut", "zoomOut"]
    },
    curiosidade: {
      category: "Curiosidade / Ciência Geral",
      tone: "Documentário Moderno",
      keywords: [
        "porque", "por que", "como", "fato", "curiosidade", "incrivel", "cerebro",
        "humano", "historia", "terra", "natureza", "animal", "agua", "tempo",
        "verdade", "mito", "descoberta", "planeta", "mundo", "ciencia"
      ],
      palette: {
        bgPrimary: "#0D1017",
        bgSecondary: "#1A2233",
        accent: "#8AB4F8",
        particle: "#C58AF9",
        text: "#E8EAED"
      },
      musicStyle: "ambient",
      sfxSequence: ["whoosh", "pulse", "whoosh", "pulse", "impact"],
      transitions: ["slideLeft", "zoomCut", "fadeDark", "slideUp", "zoomOut"]
    }
  };

  const CAMERA_MOVES = [
    "Push-In Lento",
    "Órbita Lateral",
    "Panorâmica Ascendente",
    "Zoom Dramático",
    "Recuo Cinematográfico"
  ];

  function normalizeText(text) {
    return (text || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  function detectCategory(topic) {
    const clean = normalizeText(topic);
    let bestKey = "curiosidade";
    let bestScore = 0;

    Object.keys(PROFILES).forEach((key) => {
      const profile = PROFILES[key];
      let score = 0;
      profile.keywords.forEach((kw) => {
        if (clean.includes(kw)) score += 1;
      });
      if (score > bestScore) {
        bestScore = score;
        bestKey = key;
      }
    });

    return { key: bestKey, profile: PROFILES[bestKey] };
  }

  function extractSubject(topic) {
    const trimmed = (topic || "").trim().replace(/\s+/g, " ");
    if (!trimmed) return "esse fenômeno pouco compreendido";
    const withoutQuestion = trimmed
      .replace(/^(por que|porque|como|o que e|qual e)\s+/i, "")
      .replace(/[?!.]+$/, "");
    return withoutQuestion.length > 4 ? withoutQuestion : trimmed;
  }

  function buildWordTimings(text, sceneDurationMs) {
    const words = (text || "").trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    const usableMs = sceneDurationMs * 0.9;
    const startOffset = sceneDurationMs * 0.05;
    const perWord = usableMs / words.length;

    return words.map((word, index) => ({
      word,
      startMs: startOffset + index * perWord,
      endMs: startOffset + (index + 1) * perWord
    }));
  }

  function buildNarrations(topic, categoryKey) {
    const subject = extractSubject(topic);
    const shortTopic = topic.trim().replace(/[?!.]+$/, "");

    const templates = {
      suspense: [
        `Poucos percebem o que realmente existe por trás de ${subject}.`,
        `Quando analisamos os dados mais profundos, a escala disso muda completamente.`,
        `Menos de cinco por cento desse território já foi observado com clareza.`,
        `A pressão extrema e a ausência total de luz escondem padrões que desafiam a lógica.`,
        `E o mais inquietante é saber que ainda estamos apenas na superfície.`
      ],
      tecnologia: [
        `Entenda em trinta segundos a engenharia por trás de ${subject}.`,
        `Cada camada desse sistema opera em sincronia milimétrica em tempo real.`,
        `O que antes exigia anos de cálculo hoje acontece em frações de segundo.`,
        `Essa arquitetura redefine limites de escala, velocidade e precisão.`,
        `Dominar como ${shortTopic} funciona é enxergar o próximo ciclo tecnológico.`
      ],
      financas: [
        `A maioria ignora o fator decisivo quando o assunto é ${subject}.`,
        `Não se trata apenas de volume, mas de consistência e leitura de risco.`,
        `Pequenos ajustes na estratégia mudam drasticamente o resultado composto.`,
        `Quem entende a estrutura por trás dos números antecipa movimentos do mercado.`,
        `A diferença entre estagnar e escalar está na execução diária.`
      ],
      motivacional: [
        `Tudo muda no instante em que você leva a sério ${subject}.`,
        `Resultados sólidos raramente nascem de picos de entusiasmo passageiro.`,
        `Eles são construídos na disciplina silenciosa quando ninguém está olhando.`,
        `Cada decisão repetida hoje molda o padrão do seu próximo nível.`,
        `Comece agora com o que você tem e sustente o ritmo até o fim.`
      ],
      curiosidade: [
        `Você já parou para pensar sobre ${shortTopic}?`,
        `A explicação real envolve detalhes que quase ninguém observa no dia a dia.`,
        `Quando colocamos em perspectiva, as proporções são realmente impressionantes.`,
        `A ciência mostra que pequenos mecanismos geram efeitos gigantescos.`,
        `É por isso que ${subject} continua fascinando pesquisadores no mundo todo.`
      ]
    };

    return templates[categoryKey] || templates.curiosidade;
  }

  function generateScript(topic, visualMode) {
    const { key, profile } = detectCategory(topic);
    const narrations = buildNarrations(topic, key);
    const sceneDurationMs = 6000;

    const scenes = narrations.map((narration, index) => ({
      index,
      startMs: index * sceneDurationMs,
      endMs: (index + 1) * sceneDurationMs,
      durationMs: sceneDurationMs,
      narration,
      text: narration,
      cameraMove: CAMERA_MOVES[index % CAMERA_MOVES.length],
      transition: profile.transitions[index % profile.transitions.length],
      sfx: profile.sfxSequence[index % profile.sfxSequence.length],
      words: buildWordTimings(narration, sceneDurationMs)
    }));

    return {
      topic: topic.trim(),
      visualMode: visualMode || "3d",
      categoryKey: key,
      category: profile.category,
      tone: profile.tone,
      palette: profile.palette,
      musicStyle: profile.musicStyle,
      totalDurationMs: 30000,
      scenes
    };
  }

  function refreshSceneWords(scene) {
    if (!scene) return;
    scene.words = buildWordTimings(scene.narration || scene.text || "", scene.durationMs || 6000);
  }

  global.AIDirector = {
    generateScript,
    refreshSceneWords
  };
})(window);
