// Question generation for every exam task.
// The model only supplies content. Code owns the official wording of directions, validates every
// field strictly, builds diagrams from validated specs, shuffles tiles, and falls back to
// reviewed samples when the model cannot produce a valid item.

const crypto = require('crypto');
const { getExamConfig, getTaskConfig, getTrack, normalizeMode } = require('./examConfig');
const { getWordCount } = require('./score');
const { SPEC_SHAPE, buildDiagram, validateSpec } = require('./diagram');
const { cleanQueries } = require('./images');

class QuestionError extends Error {
  constructor(message) {
    super(message);
    this.code = 'bad_question';
  }
}

const jsonRule = 'Return only one valid JSON object. Do not include markdown fences, commentary, or keys outside the requested shape.';

function str(value, min, max, label) {
  const out = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (out.length < min) throw new QuestionError(`${label} is too short`);
  if (out.length > max) throw new QuestionError(`${label} is too long`);
  if (/\b(as an ai|here is|sure,|json)\b/i.test(out)) throw new QuestionError(`${label} contains assistant chatter`);
  return out;
}

function words(value, min, max, label) {
  const out = String(value ?? '').replace(/[ \t]+/g, ' ').trim();
  const count = getWordCount(out);
  if (count < min || count > max) throw new QuestionError(`${label} has ${count} words and needs ${min} to ${max}`);
  return out;
}

function list(value, min, max, label) {
  const items = Array.isArray(value) ? value : [];
  if (items.length < min || items.length > max) throw new QuestionError(`${label} needs ${min} to ${max} items`);
  return items;
}

function shuffleTiles(tiles, answer) {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const copy = [...tiles];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = crypto.randomInt(i + 1);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    const sameOrder = answer.every((tile, index) => copy[index] === tile);
    if (!sameOrder) return copy;
  }
  return [...tiles].reverse();
}

// ── Prompts ─────────────────────────────────────────────────────────────────

const ESSAY_ENDINGS = [
  /to what extent do you agree or disagree\??$/i,
  /discuss both (these )?views and give your own opinion\.?$/i,
  /do the advantages .* outweigh the disadvantages\??$/i,
  /what (are|is) the (main )?(causes?|problems?|reasons?).*(solutions?|measures?|effects?).*\??$/i,
  /what problems (does|do) .* (cause|create).*(what|how).*\??$/i,
  /\?$/,
];

function describeTopic(input) {
  return input.topicHint ? `Write the item on this theme and do not substitute another: ${input.topicHint}. ` : '';
}

function buildQuestionPrompt(input) {
  const mode = normalizeMode(input.mode);
  const exam = getExamConfig(mode);
  const track = getTrack(mode, input.track);
  const task = getTaskConfig(mode, input.part, input.track);
  const lead = `You write authentic ${exam.label} writing practice items that follow the official format. Content must be original, culturally neutral, and realistic for the real test. ${describeTopic(input)}`;
  let shape;
  let rules;

  if (mode === 'IELTS' && task.kind === 'report') {
    shape = { statement: 'The line graph below shows ... (one sentence naming the chart type and what it shows, place and period)', chart: SPEC_SHAPE };
    rules = 'Invent plausible data. Choose line, bar, pie, table or process. Line charts need 4 to 8 time points and 2 to 3 series that cross or diverge. Bar charts 4 to 6 categories and 2 series. Pie charts 3 to 6 slices summing to 100 with unit "%". Tables 4 to 6 rows and 3 to 4 columns. Process diagrams 5 to 8 stages. Every chart must have at least one clear trend, contrast or ranking change worth reporting. The statement must name the correct chart type and must not state figures.';
  } else if (mode === 'IELTS' && task.kind === 'letter') {
    shape = { situation: 'A situation the writer is in (2 sentences, second person).', recipient: 'who the letter is to', register: 'formal | semi-formal | informal', bullets: ['explain ...', 'describe ...', 'suggest or ask ...'] };
    rules = 'Everyday General Training situations only. Exactly three bullet points, each an imperative phrase.';
  } else if (mode === 'IELTS') {
    shape = { questionType: 'opinion | discuss | advantages | problem-solution | two-part', question: 'Full prompt: a statement or two views, then the directive question.' };
    rules = 'Give a point of view, argument or problem on a social, educational, technological or environmental issue. End with exactly one standard directive such as "To what extent do you agree or disagree?", "Discuss both views and give your own opinion.", "Do the advantages outweigh the disadvantages?", or a two-part question. Do not add word counts or instructions. The code adds them.';
  } else if (mode === 'PTE' && task.kind === 'summary') {
    const high = track.id === 'core' ? 200 : 300;
    const low = track.id === 'core' ? 120 : 180;
    shape = { sourceText: `An academic or workplace passage of ${low} to ${high} words, 2 paragraphs worth of ideas in one block` };
    rules = `Informative, neutral passage with one main idea and 2 to 3 supporting points. ${low} to ${high} words exactly. No headings.`;
  } else if (mode === 'PTE' && task.kind === 'email') {
    shape = { situation: 'A workplace or everyday situation of at most 90 words ending with what the email must do', points: ['thing to cover', 'thing to cover', 'thing to cover'] };
    rules = 'Two or three points the email must cover. Realistic and specific.';
  } else if (mode === 'PTE') {
    shape = { question: 'A 2 to 3 sentence prompt giving a view or issue and asking for the writer\'s opinion or discussion.' };
    rules = 'Typical PTE Write Essay topics: education, technology, work, health, the environment, society.';
  } else if (mode === 'TOEFL' && task.kind === 'build') {
    shape = { items: [{ context: 'a short question or remark from the first speaker', prefix: 'words already printed at the start of the reply (may be empty)', answer: ['tile', 'tile', 'tile', 'tile', 'tile'], distractors: ['optional extra tile'], suffix: 'words printed after the blanks (may be empty)' }] };
    rules = `Create exactly ${task.practiceItems} items. Each is a two-speaker exchange: the first speaker says "context". The reply is one natural, grammatical sentence made of prefix + answer tiles in order + suffix. Each tile is 1 to 3 words. 4 to 7 answer tiles. 0 to 1 distractor that looks plausible but does not fit. Only ONE grammatical ordering must be possible. Everyday campus, travel and work settings. Include one item with an embedded clause and one with a question form.`;
  } else if (mode === 'TOEFL' && task.kind === 'email') {
    shape = { scenario: 'A text scenario in an academic or social setting, 2 to 4 sentences, second person, naming the recipient and a real problem or need.', recipient: 'who the email is to', goals: ['goal 1', 'goal 2', 'goal 3'] };
    rules = 'Exactly three goals. Each is an imperative such as "Describe the problem you experienced." Mix a social goal (say something positive or polite), a description goal and a request goal.';
  } else if (mode === 'TOEFL') {
    shape = { subject: 'class subject, e.g. social studies', professor: { name: 'Dr. Name', text: 'Professor post of 60 to 110 words introducing a topic and ending with a question that asks for a position.' }, posts: [{ name: 'Student', text: 'Student post 30 to 60 words taking one position with a reason.' }, { name: 'Student', text: 'Student post 30 to 60 words taking a different position with a reason.' }] };
    rules = 'Two student posts must take different positions. The professor question must allow a position. Neutral, academic topics.';
  } else if (mode === 'TOEIC' && task.kind === 'picture') {
    shape = { scene: 'A 25 to 50 word description of a clear everyday photograph: who is where, what they are doing, objects visible.', keywords: ['word or phrase 1', 'word or phrase 2'], imageQueries: ['photo caption style search query 1', 'photo caption style search query 2'] };
    rules = 'Business, travel, street, home or school scenes. Two key words or phrases of different types (for example a noun phrase and a conjunction or verb, like "airport terminal / so"). Both must be usable in a sentence about the scene. imageQueries are 2 or 3 short search queries for a real stock-style photo of this exact scene, written like a photo caption: 2 to 4 words, concrete nouns and actions (for example "airport check-in counter"), no style words such as photo, stock, illustration, vector, hd or background.';
  } else if (mode === 'TOEIC' && task.kind === 'email') {
    shape = { email: { from: 'sender', to: 'recipient', subject: 'subject line', body: 'Email body of 45 to 110 words' }, role: 'Respond as if you ... (one sentence giving the writer a role)', requirement: 'make at least TWO requests for information | ask TWO questions and give ONE piece of information | etc.', requiredTasks: 2 };
    rules = 'Workplace or community emails. requiredTasks is 2 or 3 and must match the requirement sentence.';
  } else {
    shape = { question: 'A single question about a familiar issue asking the writer to give and support an opinion (a choice between options or agree/disagree).' };
    rules = 'Familiar everyday issues: work, study, travel, technology, community. One prompt of one or two sentences in a standard TOEIC form, such as "Do you agree or disagree with the following statement? ..." or "Which do you prefer, X or Y? Explain why."';
  }

  return {
    name: `${exam.label} Question Generator Agent`,
    system: `${lead}${rules} ${jsonRule}`,
    user: `Exam: ${exam.fullName}\nTrack: ${track.label}\nTask: ${task.promptLabel}\n\nReturn JSON in this shape: ${JSON.stringify(shape)}`,
  };
}

// ── Normalisation: validate content and compose official wording ───────────

function normalizeQuestion(raw, input) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new QuestionError('question must be an object');
  const mode = normalizeMode(input.mode);
  const task = getTaskConfig(mode, input.part, input.track);
  const track = getTrack(mode, input.track);
  const out = { stimulus: { kind: task.kind } };

  if (mode === 'IELTS' && task.kind === 'report') {
    const diagram = buildDiagram(raw.chart);
    const statement = str(raw.statement, 30, 260, 'statement');
    const typeWord = { line: /line graph|graph/i, bar: /bar (chart|graph)|chart/i, pie: /pie chart|chart/i, table: /table/i, process: /diagram|process/i }[diagram.spec.kind];
    if (!typeWord.test(statement)) throw new QuestionError(`the statement does not name the ${diagram.spec.kind} chart`);
    const allowed = new Set([...diagram.spec.categories || [], diagram.spec.title].join(' ').match(/\d[\d,.]*/g) || []);
    (statement.match(/\d[\d,.]*/g) || []).map((number) => number.replace(/[.,]+$/, '')).forEach((number) => {
      if (!allowed.has(number)) throw new QuestionError(`the statement quotes ${number}, which is not in the chart labels`);
    });
    out.question = `${statement}\n\nSummarise the information by selecting and reporting the main features, and make comparisons where relevant.`;
    out.stimulus.visual = { svg: diagram.svg, facts: diagram.facts, spec: diagram.spec };
  } else if (mode === 'IELTS' && task.kind === 'letter') {
    const bullets = list(raw.bullets, 3, 3, 'bullets').map((item, index) => str(item, 8, 140, `bullet ${index + 1}`));
    const register = String(raw.register || '').toLowerCase();
    if (!['formal', 'semi-formal', 'informal'].includes(register)) throw new QuestionError('register must be formal, semi-formal or informal');
    const situation = str(raw.situation, 40, 420, 'situation');
    const recipient = str(raw.recipient, 3, 80, 'recipient');
    const greeting = register === 'formal' ? 'Dear Sir or Madam,' : 'Dear ...,';
    out.question = [
      situation,
      `Write a letter to ${recipient}. In your letter,`,
      ...bullets.map((item) => `- ${item}`),
      'Write at least 150 words.',
      'You do NOT need to write any addresses.',
      `Begin your letter as follows: ${greeting}`,
    ].join('\n');
    out.stimulus.register = register;
    out.stimulus.bullets = bullets;
  } else if (mode === 'IELTS') {
    const question = str(raw.question, 60, 700, 'question');
    if (!ESSAY_ENDINGS.some((pattern) => pattern.test(question))) throw new QuestionError('the question does not end with a standard directive');
    out.question = `${question}\n\nGive reasons for your answer and include any relevant examples from your own knowledge or experience.\n\nWrite at least 250 words.`;
    out.stimulus.questionType = String(raw.questionType || '').slice(0, 24);
  } else if (mode === 'PTE' && task.kind === 'summary') {
    const high = track.id === 'core' ? 200 : 300;
    const low = track.id === 'core' ? 100 : 160;
    const passage = words(raw.sourceText, low, high, 'sourceText');
    out.stimulus.text = passage;
    out.question = track.id === 'core'
      ? `Read the passage below and summarize it in 25 to 50 words.\n\n${passage}`
      : `Read the passage below and summarize it using one sentence. Type your response in the box at the bottom of the screen. You have 10 minutes to finish this task. Your response will be judged on the quality of your writing and on how well your response presents the key points in the passage.\n\n${passage}`;
  } else if (mode === 'PTE' && task.kind === 'email') {
    const points = list(raw.points, 2, 3, 'points').map((item, index) => str(item, 6, 120, `point ${index + 1}`));
    const situation = words(raw.situation, 25, 100, 'situation');
    out.question = `Read a description of a situation. Then write an email about the situation. You will have 9 minutes. You should write 50 to 120 words. Write an email to the person involved.\n\n${situation}\n\nCover: ${points.join('; ')}.`;
    out.stimulus.points = points;
  } else if (mode === 'PTE') {
    const prompt = words(raw.question, 18, 90, 'question');
    out.question = `${prompt}\n\nWrite a 200 to 300 word essay. You have 20 minutes.`;
  } else if (mode === 'TOEFL' && task.kind === 'build') {
    const makeItem = (item, index) => {
      const label = `item ${index + 1}`;
      const answer = list(item.answer, 4, 7, `${label} answer`).map((tile) => str(tile, 1, 34, `${label} tile`));
      const distractors = (Array.isArray(item.distractors) ? item.distractors : []).slice(0, 1).map((tile) => str(tile, 1, 34, `${label} distractor`));
      const tiles = [...answer, ...distractors];
      const unique = new Set(tiles.map((tile) => tile.toLowerCase()));
      if (unique.size !== tiles.length) throw new QuestionError(`${label} has duplicate tiles`);
      const prefix = String(item.prefix || '').trim();
      const suffix = String(item.suffix || '').trim();
      const sentence = `${prefix} ${answer.join(' ')} ${suffix}`.replace(/\s+/g, ' ').replace(/\s+([.,;:!?])/g, '$1').trim();
      if (!/^[A-Z"']/.test(sentence)) throw new QuestionError(`${label} reply should start with a capital letter`);
      return {
        context: str(item.context, 8, 140, `${label} context`),
        prefix,
        suffix,
        blanks: answer.length,
        tiles: shuffleTiles(tiles, answer),
        answer,
        sentence,
      };
    };
    // Keep every valid item. If the model spoiled a few, stock items fill the gaps, so one bad item
    // no longer replaces the whole set.
    const given = Array.isArray(raw.items) ? raw.items : [];
    const items = [];
    given.forEach((item, index) => {
      if (items.length >= task.practiceItems) return;
      try { items.push(makeItem(item, items.length)); } catch (error) { /* drop this item */ }
    });
    if (items.length < 3) throw new QuestionError('fewer than three usable items');
    const stock = fallbackRaw(input).items || [];
    for (let i = 0; items.length < task.practiceItems && i < stock.length; i += 1) {
      const ctx = String(stock[i].context || '').toLowerCase();
      if (items.some((item) => item.context.toLowerCase() === ctx)) continue;
      items.push(makeItem(stock[i], items.length));
    }
    if (items.length !== task.practiceItems) throw new QuestionError(`items needs ${task.practiceItems} usable items`);
    out.stimulus.items = items;
    out.question = 'Make an appropriate sentence for each exchange. Move the words and phrases into the blanks.\n\n' + items.map((item, index) => `${index + 1}. ${item.context}\n   ${item.prefix} ${'_____ '.repeat(item.blanks)}${item.suffix}`.replace(/\s+\n/g, '\n')).join('\n\n');
  } else if (mode === 'TOEFL' && task.kind === 'email') {
    const goals = list(raw.goals, 3, 3, 'goals').map((item, index) => str(item, 8, 120, `goal ${index + 1}`));
    const scenario = str(raw.scenario, 80, 600, 'scenario');
    const recipient = str(raw.recipient, 3, 80, 'recipient');
    out.question = [scenario, `Write an email to ${recipient}. In your email, do the following.`, ...goals.map((goal) => goal.replace(/\.?$/, '.')), 'Write as much as you can and in complete sentences.'].join('\n');
    out.stimulus.goals = goals;
  } else if (mode === 'TOEFL') {
    const subject = str(raw.subject, 3, 40, 'subject');
    // A post that asks its question and then keeps talking is cut at the question. No question at all is rejected.
    const cutAtQuestion = (value) => { const text = String(value ?? '').trim(); const last = text.lastIndexOf('?'); return last > 0 ? text.slice(0, last + 1) : text; };
    const professor = { name: str(raw.professor?.name, 3, 40, 'professor name'), text: words(cutAtQuestion(raw.professor?.text), 40, 120, 'professor post') };
    const posts = list(raw.posts, 2, 2, 'posts').map((post, index) => ({ name: str(post?.name, 2, 24, `student ${index + 1} name`), text: words(post?.text, 18, 70, `student post ${index + 1}`) }));
    if (!/\?\s*$/.test(professor.text)) throw new QuestionError('the professor post must end with a question');
    out.question = [
      `Your professor is teaching a class on ${subject}. Write a post responding to the professor's question. In your response, you should do the following.`,
      '• Express and support your opinion.',
      '• Make a contribution to the discussion in your own words.',
      'An effective response will contain at least 100 words.',
      '',
      `${professor.name}: ${professor.text}`,
      ...posts.map((post) => `${post.name}: ${post.text}`),
    ].join('\n');
    out.stimulus.subject = subject;
    out.stimulus.professor = professor;
    out.stimulus.posts = posts;
  } else if (mode === 'TOEIC' && task.kind === 'picture') {
    const keywords = list(raw.keywords, 2, 2, 'keywords').map((item, index) => str(item, 1, 28, `keyword ${index + 1}`));
    if (keywords[0].toLowerCase() === keywords[1].toLowerCase()) throw new QuestionError('keywords must differ');
    const scene = words(raw.scene, 20, 60, 'scene');
    out.question = pictureQuestionText(scene, keywords);
    out.stimulus.scene = scene;
    out.stimulus.keywords = keywords;
    // Search queries for a real photo. They stay server-side (publicStimulus removes them).
    out.stimulus.imageQueries = cleanQueries(raw.imageQueries, scene);
  } else if (mode === 'TOEIC' && task.kind === 'email') {
    const email = {
      from: str(raw.email?.from, 3, 60, 'email from'),
      to: str(raw.email?.to, 3, 60, 'email to'),
      subject: str(raw.email?.subject, 3, 90, 'email subject'),
      body: words(raw.email?.body, 35, 120, 'email body'),
    };
    // The directions follow ETS wording. A model that omits them gets the standard form.
    const role = String(raw.role || '').trim().length >= 12 ? str(raw.role, 12, 160, 'role') : `Respond to the email as if you are ${email.to}.`;
    const requirement = String(raw.requirement || '').trim().length >= 10 ? str(raw.requirement, 10, 160, 'requirement') : 'ask at least TWO questions and make ONE request';
    const tasks = Number(raw.requiredTasks) || 2;
    if (![2, 3].includes(tasks)) throw new QuestionError('requiredTasks must be 2 or 3');
    out.question = `From: ${email.from}\nTo: ${email.to}\nSubject: ${email.subject}\n\n${email.body}\n\nDirections: Respond to the email. ${role.replace(/\.?$/, '.')} In your email, ${requirement.replace(/\.?$/, '.')}`;
    out.stimulus.email = email;
    out.stimulus.requiredTasks = tasks;
  } else {
    const prompt = str(raw.question, 40, 360, 'question');
    // Real Question 8 prompts end in a question or an opinion directive.
    if (!/\?/.test(prompt) && !/(your opinion|agree or disagree|explain why|which (do|would) you|prefer)/i.test(prompt)) throw new QuestionError('the prompt must ask for an opinion');
    out.question = `Directions: In this part of the test, you will write an essay in response to a question that asks you to state, explain, and support your opinion on an issue. Typically, an effective essay will contain a minimum of 300 words.\n\n${prompt}\n\nGive reasons or examples to support your opinion.`;
  }
  return out;
}

// ── Reviewed fallbacks ──────────────────────────────────────────────────────

// The TOEIC picture item text. Also used to rebuild an item around a real photo once one is found.
function pictureQuestionText(scene, keywords) {
  return `Directions: Write ONE sentence that is based on the picture. Use the TWO words or phrases given. You can change the forms of the words and you can use them in any order.\n\nPicture (described): ${scene}\n\nWords: ${keywords.join(' / ')}`;
}

function fallbackRaw(input) {
  const mode = normalizeMode(input.mode);
  const task = getTaskConfig(mode, input.part, input.track);
  const track = getTrack(mode, input.track);
  if (mode === 'IELTS' && task.kind === 'report') {
    return {
      statement: 'The line graph below shows the average number of hours per week that people in three age groups spent using the internet in one country between 2000 and 2020.',
      chart: { kind: 'line', title: 'Weekly internet use by age group, 2000 to 2020', unit: 'hours', xLabel: 'Year', yLabel: 'Hours per week', categories: ['2000', '2005', '2010', '2015', '2020'], series: [{ name: 'Aged 18-24', values: [4, 9, 16, 22, 27] }, { name: 'Aged 25-44', values: [6, 10, 14, 17, 19] }, { name: 'Aged 65+', values: [0.5, 1.5, 3, 6, 11] }] },
    };
  }
  if (mode === 'IELTS' && task.kind === 'letter') {
    return { situation: 'You recently bought a pair of headphones online, but they stopped working after one week.', recipient: 'the customer service manager of the shop', register: 'formal', bullets: ['describe the problem with the headphones', 'explain what you have already done to fix it', 'say what you would like the shop to do'] };
  }
  if (mode === 'IELTS') {
    return { questionType: 'opinion', question: 'Some people think that governments should spend more money on public transport than on building new roads. To what extent do you agree or disagree?' };
  }
  if (mode === 'PTE' && task.kind === 'summary') {
    return { sourceText: 'Many universities are redesigning their libraries to support both digital research and collaborative learning. Although online databases have reduced the need for large print collections, students still value quiet study areas, expert research support and shared spaces for group projects. Librarians report that the number of physical visits has stayed steady even as downloads have grown, because students use the building to focus and to meet. As a result, modern libraries increasingly combine technology access with flexible learning environments. Some campuses have replaced shelves with movable furniture, added booking systems for group rooms and extended opening hours into the night. Critics argue that the cost of these changes diverts funds from teaching, but supporters reply that the library is one of the few places where every student, whatever their course, can find the space and help they need to succeed. Surveys on several campuses suggest that students who use library study rooms regularly report lower stress before examinations and a stronger sense of belonging, which administrators now treat as a reason to protect library budgets.' };
  }
  if (mode === 'PTE' && task.kind === 'email') {
    return { situation: 'You work in a small office. Your team has booked a meeting room for next Tuesday, but you have just learned that a client will visit that day and needs the room. You must write to your colleague who made the booking.', points: ['explain why the room is needed', 'suggest a different time or room', 'ask for a reply by Friday'] };
  }
  if (mode === 'PTE') {
    return { question: 'Some people believe that technology makes students more independent learners. Others think it makes them rely too much on devices. Discuss both views and give your own opinion.' };
  }
  if (mode === 'TOEFL' && task.kind === 'build') {
    return { items: [
      { context: 'How was the guided tour of the museum?', prefix: 'The', answer: ['guide', 'who', 'led us through', 'the gallery', 'was'], distractors: ['were'], suffix: 'very knowledgeable.' },
      { context: 'Why are you late for the lab?', prefix: 'I', answer: ['missed', 'the bus', 'because', 'it', 'left early'], distractors: [], suffix: 'today.' },
      { context: 'Could you tell me where the library is?', prefix: 'It', answer: ['is', 'next to', 'the', 'student', 'centre'], distractors: ['at'], suffix: 'on campus.' },
      { context: 'Have you finished the report?', prefix: 'Not yet, but', answer: ['I', 'will', 'send', 'it', 'to you'], distractors: [], suffix: 'tonight.' },
      { context: 'Do you know what time the seminar starts?', prefix: 'I', answer: ['am', 'not sure', 'when', 'it', 'begins'], distractors: ['do'], suffix: 'exactly.' },
    ] };
  }
  if (mode === 'TOEFL' && task.kind === 'email') {
    return { scenario: 'You joined a university sports club last month and enjoy the weekly training. However, you paid the membership fee online and have not received a confirmation receipt, which you need for a travel discount.', recipient: 'the club treasurer', goals: ['Say what you enjoy about the club.', 'Describe the problem with your payment.', 'Ask the treasurer to send a receipt.'] };
  }
  if (mode === 'TOEFL') {
    return { subject: 'urban planning', professor: { name: 'Dr. Okafor', text: 'Many cities are deciding whether to close central streets to cars and turn them into pedestrian areas. Supporters point to cleaner air and livelier public spaces, while critics worry about access and business. Do you think cities should close their central streets to cars? Why or why not?' }, posts: [{ name: 'Mia', text: 'I think they should. Fewer cars means less pollution, and people spend more time and money in shops when they can walk safely.' }, { name: 'Daniel', text: 'I disagree. Older people and workers who carry goods need cars to reach the centre, and shops can lose customers who cannot park.' }] };
  }
  if (mode === 'TOEIC' && task.kind === 'picture') {
    return { scene: 'Two people in business clothes stand at a counter in a busy airport terminal. One of them is handing a passport to a staff member while a suitcase rests beside the counter and travellers queue behind them.', keywords: ['passport', 'while'], imageQueries: ['passenger handing passport to agent at airport check-in counter', 'travellers queue with suitcase in airport terminal'] };
  }
  if (mode === 'TOEIC' && task.kind === 'email') {
    return { email: { from: 'Riverside Community Centre', to: 'New members', subject: 'Welcome to the centre', body: 'Welcome to Riverside Community Centre. We offer classes in cooking, languages and fitness, and our staff are happy to help you choose a programme. Our summer timetable will be published next week. If you have questions about joining a class or using our facilities, please contact us at any time.' }, role: 'Respond as if you have just joined the centre', requirement: 'make at least TWO requests for information', requiredTasks: 2 };
  }
  return { question: 'Some people prefer to work for a large company, while others prefer a small company. Which do you think is better, and why?' };
}

// ── Verification ────────────────────────────────────────────────────────────

function verifyPrompt(input, composed) {
  const task = getTaskConfig(input.mode, input.part, input.track);
  const facts = composed.stimulus.visual?.facts?.join(' ') || 'none';
  return {
    name: 'Question Verifier Agent',
    system: `You check a ${task.promptLabel} practice item for real-exam fit. Report only a real, specific defect: a grammar mistake in the item, an instruction that does not match the official format, unsafe or offensive content, a topic that needs one country's insider knowledge, two correct readings, a sentence that contradicts the chart facts, or tiles that allow a second grammatical order. Every defect must quote the exact words from the item text where it occurs. Style preferences, redundancy and missing detail are not defects. If you find none, answer ok true. ${jsonRule}`,
    user: `Item text:\n${composed.question}\n\nChart facts (computed by code, always correct): ${facts}\n\nReturn JSON: {"ok":true,"problems":[{"quote":"exact words from the item text","reason":"one short sentence"}]}`,
  };
}

const squash = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// A verdict only blocks an item when it quotes words that really appear in it. A vague rejection is dropped.
function normalizeVerdict(value, itemText = '') {
  const data = value && typeof value === 'object' ? value : {};
  const haystack = squash(itemText);
  const problems = (Array.isArray(data.problems) ? data.problems : [])
    .map((item) => ({ quote: String(item?.quote || ''), reason: String(item?.reason || '') }))
    .filter((item) => item.reason && squash(item.quote).length >= 4 && (!haystack || haystack.includes(squash(item.quote))));
  return { ok: problems.length === 0, issues: problems.slice(0, 4).map((item) => `"${item.quote}": ${item.reason}`) };
}

function buildPayload(input, composed, extra = {}) {
  const mode = normalizeMode(input.mode);
  const task = getTaskConfig(mode, input.part, input.track);
  const track = getTrack(mode, input.track);
  const id = crypto.createHash('sha1').update(JSON.stringify(composed)).digest('hex').slice(0, 16);
  return {
    id,
    mode,
    track: track.id,
    part: task.id,
    taskLabel: task.label,
    question: composed.question,
    instructions: '',
    sourceText: composed.stimulus.text || '',
    stimulus: composed.stimulus,
    recommendedWords: task.recommendedWords,
    timeMinutes: task.timeMinutes,
    ...extra,
  };
}

// Anti-repeat for essay prompts. The topic sentence opens the prompt, so its first content words identify the item.
// Generic words are dropped so two items on different topics do not match on wording like "the" or "should".
const OPENING_STOP = new Set('the a an of to and or in on for with by is are be that this which who their they it as at from do does some people many more most should why how what about around its into than then also'.split(' '));
const OPENING_WORDS = 12;

function openingOf(question) {
  const words = String(question || '').toLowerCase().match(/[a-z]+/g) || [];
  return words.filter((word) => word.length > 2 && !OPENING_STOP.has(word)).slice(0, OPENING_WORDS).join(' ');
}

// True when the opening shares at least half of its distinct words with a recent opening (Jaccard).
function overlapsRecent(opening, recent = [], threshold = 0.5) {
  const mine = new Set(String(opening || '').split(' ').filter(Boolean));
  if (mine.size < 4) return false;
  return recent.some((item) => {
    const theirs = new Set(String(item || '').split(' ').filter(Boolean));
    if (!theirs.size) return false;
    let shared = 0;
    for (const word of mine) if (theirs.has(word)) shared += 1;
    return shared / (mine.size + theirs.size - shared) >= threshold;
  });
}

module.exports = {
  openingOf,
  overlapsRecent,
  pictureQuestionText,
  QuestionError,
  buildPayload,
  buildQuestionPrompt,
  fallbackRaw,
  normalizeQuestion,
  normalizeVerdict,
  verifyPrompt,
};
