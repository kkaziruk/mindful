// shared_utils.js — Prompt Guardian v1.1
// Loaded first. Provides classification, env data, storage helpers, API relay.

window.PromptGuardian = (function () {
  'use strict';

  // ── Minimum prompt length to trigger interception ──────────────────
  const MIN_PROMPT_LENGTH = 12;

  // ── Compute Classification ─────────────────────────────────────────
  const PATTERNS = {
    video_generation: [
      /\b(generate|create|make|render|produce)\b.{0,40}\b(video|animation|clip|film|reel|footage)\b/i,
    ],
    image_generation: [
      /\b(generate|create|draw|paint|render|design|make|produce)\b.{0,40}\b(image|picture|photo|illustration|portrait|artwork|visual|graphic)\b/i,
      /\b(dall-?e|midjourney|stable diffusion|flux|image of|picture of|photo of)\b/i,
    ],
    code_generation: [
      /\b(write|generate|create|build|implement|code|program|script|refactor|debug|fix|complete|finish)\b.{0,50}\b(code|function|class|method|script|program|algorithm|component|module|api|endpoint|query|sql|regex|test|unittest)\b/i,
      /\b(python|javascript|typescript|java|c\+\+|c#|rust|go|kotlin|swift|react|vue|angular|node|express|django|flask|rails|spring)\b.{0,60}\b(write|create|build|implement|code|program)\b/i,
    ],
    long_form_writing: [
      /\b(write|draft|compose|create|generate)\b.{0,40}\b(essay|paper|article|report|thesis|dissertation|chapter|story|novel|blog post|cover letter|resume|cv|statement of purpose|letter of recommendation)\b/i,
    ],
    computation: [
      /\b(solve|calculate|compute|derive|integrate|differentiate|prove|simplify|find|evaluate|minimize|maximize)\b.{0,60}\b(equation|integral|derivative|matrix|determinant|proof|limit|sum|series|probability|optimization|formula)\b/i,
      /\b(math|calculus|statistics|linear algebra|differential equation|graph theory|number theory)\b/i,
    ],
  };

  function classifyPrompt(text) {
    if (!text || text.length < MIN_PROMPT_LENGTH) return 'medium_text';

    for (const [cat, patterns] of Object.entries(PATTERNS)) {
      if (patterns.some(p => p.test(text))) return cat;
    }

    // Short factual question heuristic
    if (
      text.length < 140 &&
      /^(what|who|when|where|how|why|is|are|can|does|did|do|which|explain|define|describe)\b/i.test(text.trim())
    ) {
      return 'short_question';
    }

    return 'medium_text';
  }

  // ── Environmental Data ─────────────────────────────────────────────
  // Estimates from: Patterson et al. 2021, Li et al. 2023 (water usage),
  // IEA Electricity 2024, Goldman et al. AI inference surveys.
  // These are representative per-query ranges, not exact measurements.

  const ENV = {
    short_question:    { label: 'Low Compute',              color: '#2E7D52', energyWh: 0.001, waterMl: 5,    co2g: 0.4,  bar: 0.12, tokens: '~150–400'          },
    medium_text:       { label: 'Moderate Compute',         color: '#C99700', energyWh: 0.003, waterMl: 15,   co2g: 1.2,  bar: 0.28, tokens: '~400–900'          },
    computation:       { label: 'Moderate-High Compute',    color: '#B07800', energyWh: 0.005, waterMl: 25,   co2g: 2.0,  bar: 0.44, tokens: '~500–1,400'        },
    long_form_writing: { label: 'High Compute',             color: '#C45000', energyWh: 0.010, waterMl: 50,   co2g: 4.0,  bar: 0.60, tokens: '~1,000–3,000'      },
    code_generation:   { label: 'High Compute',             color: '#B83232', energyWh: 0.013, waterMl: 65,   co2g: 5.2,  bar: 0.72, tokens: '~1,000–4,000'      },
    image_generation:  { label: 'Very High Compute',        color: '#8B1A1A', energyWh: 0.060, waterMl: 300,  co2g: 24,   bar: 0.88, tokens: 'N/A — diffusion'   },
    video_generation:  { label: 'Extremely High Compute',   color: '#5A0A0A', energyWh: 0.500, waterMl: 2500, co2g: 200,  bar: 1.00, tokens: 'N/A — video model' },
  };

  function getEnvironmentalData(category) {
    return ENV[category] || ENV.medium_text;
  }

  function formatEnergy(wh) {
    if (wh < 0.001) return `${(wh * 1e6).toFixed(0)} µWh`;
    if (wh < 1)     return `${(wh * 1000).toFixed(1)} mWh`;
    return `${wh.toFixed(2)} Wh`;
  }

  function formatWater(ml) {
    if (ml < 1000) return `${ml} mL`;
    return `${(ml / 1000).toFixed(1)} L`;
  }

  function getEnergyEquivalent(wh) {
    // 10W LED = 0.00278 Wh/sec
    const sec = wh / 0.00278;
    if (sec < 1)    return 'under 1 second LED bulb';
    if (sec < 60)   return `~${Math.round(sec)}s of a 10W LED`;
    if (sec < 3600) return `~${Math.round(sec / 60)} min of a 10W LED`;
    return `~${(sec / 3600).toFixed(1)} hr of a 10W LED`;
  }

  // ── Enabled check ──────────────────────────────────────────────────

  function isEnabled() {
    return new Promise(resolve => {
      chrome.runtime.sendMessage({ type: 'GET_PROFILE' }, res => {
        resolve(res?.enabled !== false);
      });
    });
  }

  // ── Profile ────────────────────────────────────────────────────────

  function loadProfile() {
    return new Promise(resolve => {
      chrome.runtime.sendMessage({ type: 'GET_PROFILE' }, res => {
        resolve(res?.profile || null);
      });
    });
  }

  // ── Stats recording ────────────────────────────────────────────────

  function recordAction(action) {
    // action: 'improved' | 'sentAnyway' | 'cancelled'
    chrome.runtime.sendMessage({ type: 'RECORD_ACTION', action });
  }

  // ── Analysis request ───────────────────────────────────────────────

  function requestAnalysis(promptText, profile, computeCategory) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(
        { type: 'ANALYZE_PROMPT', payload: { promptText, profile, computeCategory } },
        res => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message)); return;
          }
          if (res?.success) resolve(res.data);
          else reject(new Error(res?.error || 'Analysis failed'));
        }
      );
    });
  }

  // ── Prompt length gate ─────────────────────────────────────────────

  function shouldIntercept(text) {
    return text && text.trim().length >= MIN_PROMPT_LENGTH;
  }

  return {
    classifyPrompt,
    getEnvironmentalData,
    formatEnergy,
    formatWater,
    getEnergyEquivalent,
    isEnabled,
    loadProfile,
    recordAction,
    requestAnalysis,
    shouldIntercept,
    MIN_PROMPT_LENGTH,
  };

})();
