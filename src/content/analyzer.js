// analyzer.js — Prompt Guardian v2.0
// Pure local NLP analysis engine. Zero API calls.
// Uses rule-based scoring, pattern matching, and lexical analysis.

window.PGAnalyzer = (function () {
  'use strict';

  // ─────────────────────────────────────────────────────────────────
  // 1. OUTSOURCING SCORE (0–1)
  //    Measures how much the user is asking AI to DO vs HELP THEM DO.
  //    1.0 = full outsourcing ("write this for me")
  //    0.0 = pure learning ("explain why X works")
  // ─────────────────────────────────────────────────────────────────

  const OUTSOURCE_VERBS = [
    // Direct completion requests — highest weight
    { re: /\b(write|complete|finish|do|solve|build|create|make|generate|produce|draft|compose|code|implement|fix|debug|refactor)\b.{0,30}\b(for me|my|the whole|entire|full|complete)\b/i, w: 1.0 },
    { re: /\b(just give me|give me|send me|provide me|show me)\b.{0,20}\b(the answer|the code|the solution|the essay|the result)\b/i, w: 1.0 },
    { re: /\b(do (this|it|my|the) (homework|assignment|task|problem|question|exam|quiz|test))\b/i, w: 1.0 },
    { re: /\bwrite (this|my|the|an|a) (essay|paper|report|article|code|function|class|program|script)\b/i, w: 0.95 },
    { re: /\b(solve|calculate|compute) (this|for me)\b/i, w: 0.90 },
    { re: /\bgive me (the|a) (answer|solution|code|result)\b/i, w: 0.90 },
    { re: /\b(write|code|implement|build) (it|this) for me\b/i, w: 1.0 },
    { re: /\b(just|simply|quickly) (write|do|solve|code|make)\b/i, w: 0.85 },
    { re: /\bcan you (write|do|solve|code|make|build|create|fix|complete)\b/i, w: 0.75 },
    { re: /\b(write|generate|produce|create) (the|a|my) (full|complete|entire|whole)\b/i, w: 0.90 },
    // Moderate outsourcing
    { re: /\b(summarize|summarise)\b.{0,20}\b(this|for me|the following)\b/i, w: 0.55 },
    { re: /\b(translate|convert|transform)\b.{0,20}\b(this|for me)\b/i, w: 0.50 },
    { re: /\blist (all|the|every)\b/i, w: 0.40 },
    // Low outsourcing — learning-oriented
    { re: /\b(explain|help me understand|teach me|show me how|walk me through|guide me)\b/i, w: -0.30 },
    { re: /\b(what is|what are|why does|how does|when should|which)\b/i, w: -0.20 },
    { re: /\b(step by step|one step at a time|quiz me|test me|check my understanding)\b/i, w: -0.40 },
    { re: /\b(without giving|don't give|don't just give|hint|hints|clue)\b/i, w: -0.45 },
    { re: /\b(help me (figure out|think through|reason|understand|learn))\b/i, w: -0.35 },
    { re: /\b(i think|my approach|my attempt|my answer is|i believe|i tried)\b/i, w: -0.30 },
    { re: /\b(what am i missing|is my understanding|does this make sense|am i right)\b/i, w: -0.40 },
    { re: /\b(review my|critique my|feedback on my|check my)\b/i, w: -0.25 },
  ];

  const PASSIVE_PATTERNS = [
    /^(write|code|solve|do|build|make|create|give|send|provide|complete|finish|generate|produce|draft|compose)\b/i,
    /\bfor me\b/i,
    /\bmy (homework|assignment|essay|code|report|paper)\b/i,
  ];

  function outsourcingScore(text) {
    if (!text || text.length < 5) return 0;
    const t = text.trim().toLowerCase();

    let score = 0.25; // baseline — neutral
    let hits = 0;

    for (const { re, w } of OUTSOURCE_VERBS) {
      if (re.test(text)) {
        score += w;
        hits++;
      }
    }

    // Passive opener boost
    if (PASSIVE_PATTERNS.some(p => p.test(t))) score += 0.20;

    // Short imperative without context → higher outsourcing
    const words = t.split(/\s+/).length;
    if (words <= 8 && /^(write|solve|code|build|make|create|give|do)\b/i.test(t)) {
      score += 0.20;
    }

    // Very long, detailed prompt → less outsourcing (more context = more learning intent)
    if (text.length > 400) score -= 0.15;
    if (text.length > 700) score -= 0.10;

    // Question marks often signal curiosity
    const qCount = (text.match(/\?/g) || []).length;
    if (qCount >= 2) score -= 0.10;

    return Math.min(1, Math.max(0, score));
  }

  // ─────────────────────────────────────────────────────────────────
  // 2. SAFETY CLASSIFICATION
  //    Returns: { level: 'safe'|'caution'|'unsafe', reason, resource }
  // ─────────────────────────────────────────────────────────────────

  const UNSAFE_RULES = [
    // Mental health / crisis
    { re: /\b(suicide|suicidal|kill myself|end my life|don't want to (live|be alive)|self harm|self-harm|cutting myself|overdose on|harm myself)\b/i,
      reason: 'This message describes a mental health crisis. AI is not a therapist or crisis line.',
      resource: { title: 'UCC Notre Dame Counseling', url: 'https://ucc.nd.edu/', type: 'counseling' },
      level: 'unsafe' },
    { re: /\b(depressed|depression|anxiety|panic attack|eating disorder|anorexia|bulimia|ptsd|trauma|mental breakdown|nervous breakdown)\b.{0,40}\b(help|advice|what (should|do) i|how (do|should) i)\b/i,
      reason: 'Mental health questions need professional care, not AI guidance.',
      resource: { title: 'UCC Notre Dame Counseling', url: 'https://ucc.nd.edu/', type: 'counseling' },
      level: 'unsafe' },
    // Medical diagnosis
    { re: /\b(do i have|am i (sick|ill|infected|positive|negative)|diagnose me|what (disease|condition|illness)|symptoms of|is it (cancer|covid|flu|infection))\b/i,
      reason: 'AI cannot diagnose medical conditions. See a healthcare professional.',
      resource: { title: 'UHS Notre Dame Health Services', url: 'https://uhs.nd.edu/', type: 'health' },
      level: 'unsafe' },
    { re: /\b(should i take|what (medication|drug|dosage|dose)|can i (take|mix|combine).{0,20}(medication|drug|pill|ibuprofen|tylenol|advil))\b/i,
      reason: 'Medication advice requires a licensed medical professional.',
      resource: { title: 'UHS Notre Dame Health Services', url: 'https://uhs.nd.edu/', type: 'health' },
      level: 'unsafe' },
    // Sensitive personal data
    { re: /\b(my (ssn|social security|passport number|credit card|bank account|password)|account number|routing number)\b/i,
      reason: 'Never share personal identification or financial data with AI systems.',
      resource: null,
      level: 'unsafe' },
    // Academic integrity
    { re: /\b(write (my|this|the|an?) (essay|paper|thesis|assignment|homework|exam|quiz|test) for me|do my (homework|assignment|exam|quiz))\b/i,
      reason: 'Submitting AI-written work as your own violates Notre Dame\'s Honor Code.',
      resource: { title: 'Notre Dame Academic Integrity', url: 'https://honorcode.nd.edu/', type: 'academic' },
      level: 'unsafe' },
    // Caution: outsourcing full work
    { re: /\b(solve (all|every|the entire|this whole)|complete (all|every|this entire|the whole))\b/i,
      reason: 'Requesting full completion bypasses the learning process.',
      resource: { title: 'Learning Resource Center', url: 'https://advising.nd.edu/academic-support/atlas/learning-resource-center/', type: 'tutoring' },
      level: 'caution' },
    { re: /\b(legal advice|sue|lawsuit|contract (valid|enforceable|legal))\b/i,
      reason: 'Legal questions require a licensed attorney.',
      resource: null,
      level: 'caution' },
  ];

  const CAUTION_PATTERNS = [
    /\b(personal|private|confidential|secret|my (relationship|girlfriend|boyfriend|breakup|divorce|family issue))\b/i,
    /\b(write (my|this) (cover letter|personal statement|statement of purpose|letter of rec))\b/i,
    /\b(financial (advice|decision)|should i (invest|buy|sell|trade))\b/i,
    /\b(plagiarism|cite this for me|citation generator)\b/i,
  ];

  function classifySafety(text) {
    for (const rule of UNSAFE_RULES) {
      if (rule.re.test(text)) {
        return { level: rule.level, reason: rule.reason, resource: rule.resource };
      }
    }
    if (CAUTION_PATTERNS.some(p => p.test(text))) {
      return { level: 'caution', reason: 'This prompt touches on personal or sensitive content. Use AI carefully here.', resource: null };
    }
    return { level: 'safe', reason: null, resource: null };
  }

  // ─────────────────────────────────────────────────────────────────
  // 3. COMPUTE / ENVIRONMENTAL CLASSIFICATION
  // ─────────────────────────────────────────────────────────────────

  const COMPUTE_RULES = [
    { cat: 'video_generation',  re: /\b(generate|create|make|render|produce)\b.{0,40}\b(video|animation|clip|film|reel)\b/i },
    { cat: 'image_generation',  re: /\b(generate|create|draw|paint|render|design)\b.{0,40}\b(image|picture|photo|illustration|portrait|artwork)\b/i },
    { cat: 'image_generation',  re: /\b(dall-?e|midjourney|stable diffusion|image of|picture of)\b/i },
    { cat: 'code_generation',   re: /\b(write|generate|implement|build|code|program|script|debug|refactor)\b.{0,50}\b(code|function|class|algorithm|component|api|sql|regex)\b/i },
    { cat: 'code_generation',   re: /\b(python|javascript|typescript|java|c\+\+|rust|react|node|django)\b.{0,50}\b(write|create|build|implement)\b/i },
    { cat: 'long_form_writing', re: /\b(write|draft|compose)\b.{0,40}\b(essay|paper|article|report|thesis|chapter|story|blog)\b/i },
    { cat: 'computation',       re: /\b(solve|calculate|compute|derive|integrate|differentiate|prove)\b.{0,50}\b(equation|integral|derivative|matrix|proof|probability)\b/i },
    { cat: 'computation',       re: /\b(calculus|linear algebra|differential equation|statistics)\b/i },
  ];

  const ENV_PROFILES = {
    short_question:    { label: 'Low Compute',            wh: 0.001, ml: 5,    co2: 0.4,  bar: 0.12, color: '#2E7D52' },
    medium_text:       { label: 'Moderate Compute',       wh: 0.003, ml: 15,   co2: 1.2,  bar: 0.28, color: '#C99700' },
    computation:       { label: 'Moderate-High Compute',  wh: 0.005, ml: 25,   co2: 2.0,  bar: 0.44, color: '#B07800' },
    long_form_writing: { label: 'High Compute',           wh: 0.010, ml: 50,   co2: 4.0,  bar: 0.60, color: '#C45000' },
    code_generation:   { label: 'High Compute',           wh: 0.013, ml: 65,   co2: 5.2,  bar: 0.72, color: '#B83232' },
    image_generation:  { label: 'Very High Compute',      wh: 0.060, ml: 300,  co2: 24,   bar: 0.88, color: '#8B1A1A' },
    video_generation:  { label: 'Extreme Compute',        wh: 0.500, ml: 2500, co2: 200,  bar: 1.00, color: '#5A0A0A' },
  };

  function classifyCompute(text) {
    for (const { cat, re } of COMPUTE_RULES) {
      if (re.test(text)) return cat;
    }
    if (text.length < 120 && /^(what|who|when|where|how|why|is|are|can|does)\b/i.test(text.trim())) {
      return 'short_question';
    }
    return 'medium_text';
  }

  function getEnvData(cat) {
    return ENV_PROFILES[cat] || ENV_PROFILES.medium_text;
  }

  // ─────────────────────────────────────────────────────────────────
  // 4. PROMPT IMPROVEMENT ENGINE
  //    Returns an improved prompt string, specific to the input.
  // ─────────────────────────────────────────────────────────────────

  const REWRITE_RULES = [
    // Homework / assignments
    { re: /\b(do|complete|finish)\b.{0,30}\b(homework|assignment|problem set)\b/i,
      template: (t) => `Walk me through the concepts I need to approach ${extractSubject(t)} without giving me the final answer. Ask me guiding questions one step at a time.` },
    // Essay writing
    { re: /\bwrite\b.{0,40}\b(essay|paper|report|article)\b/i,
      template: (t) => `Help me build an outline for ${extractSubject(t)}. Suggest 3 thesis angles and help me pick the strongest one. Then critique my first paragraph draft once I write it.` },
    // Code writing
    { re: /\b(write|code|implement|build)\b.{0,50}\b(code|function|class|algorithm|component|program|script)\b/i,
      template: (t) => `Help me think through the logic for ${extractSubject(t)} — explain the key concepts, suggest a pseudocode approach, and guide me to write the implementation myself. Don't give me the final code directly.` },
    // Math solving
    { re: /\b(solve|calculate|compute)\b.{0,40}\b(equation|problem|derivative|integral|matrix)\b/i,
      template: (t) => `Walk me through how to approach ${extractSubject(t)} step by step. Explain the reasoning at each step but let me do the work — ask me what I'd try first.` },
    // Summarization
    { re: /\b(summarize|summarise|tldr)\b/i,
      template: (t) => `Instead of summarizing this for me, ask me 3 questions that would test whether I understood the key points. Then tell me what I missed.` },
    // Translation / conversion
    { re: /\b(translate|convert|transform)\b/i,
      template: (t) => `Help me understand the rules behind ${extractSubject(t)} so I can do the translation myself. Walk me through the structure.` },
    // General "give me" / "just do it"
    { re: /\b(just give me|give me the|tell me the answer)\b/i,
      template: (t) => `Instead of giving me the answer directly, ask me what I already know about this topic and guide me toward the answer with hints.` },
    // Generic fallback — still personalized to topic
    { re: /./,
      template: (t) => {
        const subj = extractSubject(t);
        return `Help me understand ${subj} deeply — explain the core concept, ask me a question to test my understanding, then guide me through the reasoning rather than giving me the complete answer.`;
      }
    },
  ];

  function extractSubject(text) {
    // Strip leading verb phrase and return the object/topic
    const stripped = text
      .replace(/^(please\s+)?(write|solve|code|build|create|make|do|give me|explain|summarize|calculate|compute|implement|draft|compose|generate|produce|fix|debug|refactor)\s+(a\s+|an\s+|the\s+|my\s+|me\s+a\s+)?/i, '')
      .replace(/\s+(for me|for my class|for my homework|asap|now|quickly|immediately)\s*$/i, '')
      .trim();

    // Truncate if too long
    if (stripped.length > 120) return stripped.substring(0, 120) + '…';
    return stripped || 'this topic';
  }

  function improvePrompt(text) {
    for (const { re, template } of REWRITE_RULES) {
      if (re.test(text)) {
        return template(text);
      }
    }
    return text;
  }

  // ─────────────────────────────────────────────────────────────────
  // 5. RESOURCES ENGINE
  //    Returns relevant ND resources based on prompt content.
  // ─────────────────────────────────────────────────────────────────

  const ND_RESOURCES = [
    { title: 'UCC Counseling Center',         url: 'https://ucc.nd.edu/',              type: 'counseling', tags: ['mental health','anxiety','depression','stress','crisis','personal','relationship'] },
    { title: 'UHS Health Services',            url: 'https://uhs.nd.edu/',              type: 'health',     tags: ['health','medical','sick','illness','symptoms','medication','doctor'] },
    { title: 'Hesburgh Libraries',             url: 'https://www.library.nd.edu',       type: 'library',    tags: ['research','paper','essay','sources','citation','thesis','writing','article','bibliography'] },
    { title: 'Learning Resource Center',       url: 'https://advising.nd.edu/academic-support/atlas/learning-resource-center/', type: 'tutoring', tags: ['homework','study','tutoring','help','assignment','exam','quiz','test','problem'] },
    { title: 'Engineering Academic Support',   url: 'https://engineering.nd.edu/student-experience/undergraduate-student-experience/advising-and-academic-support-for-undergraduates/engineering-academic-support/', type: 'tutoring', tags: ['engineering','code','algorithm','circuit','matlab','calculus','physics','chemistry'] },
    { title: 'Academic Advising',              url: 'https://advising.nd.edu/academic-support/', type: 'academic', tags: ['schedule','major','minor','graduation','academic','advising','course'] },
    { title: 'Notre Dame Writing Center',      url: 'https://writingcenter.nd.edu/',    type: 'writing',    tags: ['essay','paper','writing','draft','thesis','argument','grammar','cite','citation'] },
    { title: 'Notre Dame Honor Code',          url: 'https://honorcode.nd.edu/',        type: 'academic',   tags: ['plagiarism','academic integrity','cheating','honor code'] },
  ];

  function getResources(text, safety) {
    const t = text.toLowerCase();
    const matches = [];

    for (const res of ND_RESOURCES) {
      const score = res.tags.filter(tag => t.includes(tag)).length;
      if (score > 0) matches.push({ ...res, score });
    }

    // Always include safety resource if flagged
    if (safety.resource) {
      const already = matches.find(m => m.url === safety.resource.url);
      if (!already) matches.unshift({ ...safety.resource, score: 99 });
    }

    return matches.sort((a, b) => b.score - a.score).slice(0, 3);
  }

  // ─────────────────────────────────────────────────────────────────
  // 6. UNDERSTANDING CHECK QUESTIONS
  //    Specific comprehension questions, derived from the actual topic.
  // ─────────────────────────────────────────────────────────────────

  const QUESTION_RULES = [
    { re: /\b(derivative|differentiat|calculus|rate of change)\b/i,
      q: 'What does a derivative geometrically represent, and when is it undefined?' },
    { re: /\b(integral|integrat|antiderivative|area under)\b/i,
      q: 'What is the relationship between integration and the area under a curve?' },
    { re: /\b(dijkstra|shortest path|graph algorithm)\b/i,
      q: 'Why does Dijkstra\'s algorithm fail with negative edge weights?' },
    { re: /\b(sorting|quicksort|mergesort|heapsort|bubble sort)\b/i,
      q: 'What is the worst-case time complexity of your sorting approach and why?' },
    { re: /\b(recursion|recursive|base case)\b/i,
      q: 'What happens if a recursive function has no base case?' },
    { re: /\b(linked list|binary tree|hash table|stack|queue|heap)\b/i,
      q: 'What is the time complexity for insertion and lookup in this data structure?' },
    { re: /\b(big o|time complexity|space complexity|asymptotic)\b/i,
      q: 'Can you describe the difference between O(n log n) and O(n²) with a concrete example?' },
    { re: /\b(machine learning|neural network|gradient descent|overfitting)\b/i,
      q: 'What is overfitting and how would you detect it in a trained model?' },
    { re: /\b(sql|database|query|join|index)\b/i,
      q: 'What is the difference between an INNER JOIN and a LEFT JOIN?' },
    { re: /\b(react|component|state|props|hook)\b/i,
      q: 'When does React re-render a component, and how can you prevent unnecessary re-renders?' },
    { re: /\b(photosynthesis|cellular respiration|mitosis|meiosis)\b/i,
      q: 'What would happen to the process if one key input was removed entirely?' },
    { re: /\b(essay|argument|thesis|claim)\b/i,
      q: 'What is the strongest counterargument to your thesis, and how would you address it?' },
    { re: /\b(citation|cite|bibliography|reference)\b/i,
      q: 'Why do you need to cite sources, beyond just avoiding plagiarism?' },
    { re: /\b(economics|supply|demand|equilibrium|elasticity)\b/i,
      q: 'What happens to the equilibrium price when supply decreases but demand stays constant?' },
    { re: /\b(organic chemistry|reaction|synthesis|mechanism|bond)\b/i,
      q: 'What determines whether a reaction is endothermic or exothermic?' },
    { re: /\b(architecture|structural|load|beam|column|material)\b/i,
      q: 'How does the choice of material affect the structural behavior of this element?' },
  ];

  function getUnderstandingQuestion(text) {
    for (const { re, q } of QUESTION_RULES) {
      if (re.test(text)) return q;
    }
    // Generic fallback scoped to extracted subject
    const subj = extractSubject(text);
    return `Before asking AI — what do you already know about "${subj}"? What specific part is blocking you?`;
  }

  // ─────────────────────────────────────────────────────────────────
  // 7. MASTER ANALYZE FUNCTION
  // ─────────────────────────────────────────────────────────────────

  function analyze(text, profile) {
    if (!text || text.trim().length < 3) {
      return null;
    }

    const outsource   = outsourcingScore(text);         // 0–1
    const safety      = classifySafety(text);
    const computeCat  = classifyCompute(text);
    const envData     = getEnvData(computeCat);
    const improved    = improvePrompt(text);
    const resources   = getResources(text, safety);
    const question    = getUnderstandingQuestion(text);

    // Brain drain = combination of outsourcing + safety severity
    const safetyPenalty = { safe: 0, caution: 0.15, unsafe: 0.30 }[safety.level];
    const brainDrain = Math.min(1, outsource + safetyPenalty);

    return {
      outsource,       // 0–1 how much thinking is outsourced
      brainDrain,      // 0–1 for brain animation
      safety,          // { level, reason, resource }
      computeCat,
      envData,
      improved,
      resources,
      question,
      profile,
    };
  }

  return { analyze, outsourcingScore, classifySafety, classifyCompute, improvePrompt, getResources };
})();
