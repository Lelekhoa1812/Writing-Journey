// Theme seeds for question generation.
// Temperature alone collapses onto the model's favourite topics (the benchmark saw four IELTS
// essays in a row about governments and renewable energy). Code picks the theme, skipping the
// ones used lately, and the model writes the item around it.

const crypto = require('crypto');

const ESSAY_THEMES = [
  'remote work and office life', 'an ageing population and pensions', 'fast fashion and clothing waste', 'public funding for museums and galleries',
  'plastic packaging in supermarkets', 'school uniforms', 'children and daily screen time', 'tourism and local culture',
  'cycling lanes in crowded cities', 'online shopping versus high streets', 'zoos and wildlife protection', 'university degrees versus apprenticeships',
  'standardised exams in schools', 'social media and friendship', 'sugar taxes and public health', 'working a four-day week',
  'learning a second language in primary school', 'space exploration funding', 'international students and host cities', 'volunteering and community service',
  'electric cars and charging networks', 'homework for young children', 'celebrity influence on young people', 'the gig economy and job security',
  'organic food and its cost', 'public libraries in the digital age', 'competitive sport in schools', 'noise and crowding in cities',
  'artificial intelligence in the workplace', 'cash versus digital payments', 'museum entry fees', 'long working hours and family life',
  'food waste in restaurants and homes', 'preserving traditional crafts', 'banning cars from city centres', 'online courses versus classroom learning',
  'gap years before university', 'parents and teenagers online', 'reality television', 'water use and farming',
  'recycling rules for households', 'advertising aimed at children', 'moving from villages to cities', 'health education in schools',
  'the role of the arts in education', 'mass tourism and heritage sites', 'free public transport', 'animal testing for medicine',
];

const CHART_SUBJECTS = [
  'household energy sources in a European country', 'monthly rainfall in three cities', 'hours of weekly exercise by age group', 'coffee and tea consumption across five countries',
  'university enrolment by subject', 'smartphone ownership among age groups', 'passengers on different transport modes', 'electricity generation by source',
  'average house prices in four regions', 'tourist arrivals in four destinations', 'how workers commute in two cities', 'spending by households on categories',
  'library visits and book loans', 'population of three towns over decades', 'fish catches by country', 'recycling rates for materials',
  'online versus in-store sales for a retailer', 'daily water use in homes and factories', 'unemployment rates in four countries', 'sources of waste in a city',
];

const CHART_TYPES = ['line', 'bar', 'pie', 'table', 'process'];

const SCENES = [
  'a bakery counter', 'a train platform', 'a hotel reception desk', 'a bus stop in the rain', 'a hardware store', 'a farmers market',
  'a classroom science lesson', 'a hospital waiting room', 'a bicycle repair shop', 'a library reading area', 'a construction site', 'a coffee shop queue',
  'an office meeting room', 'a supermarket checkout', 'a park with a food stall', 'an airport check-in desk', 'a kitchen at a restaurant', 'a street crossing',
];

const EMAIL_SITUATIONS = [
  'a delayed delivery from a supplier', 'a gym membership change', 'a booking at a conference hotel', 'a request to reschedule a training session',
  'a question about an invoice', 'a new volunteer at a community centre', 'an apartment viewing', 'a team lunch plan',
  'a product return', 'a software licence renewal', 'a language course enrolment', 'a lost item at a station',
  'a request for a reference letter', 'an event ticket refund', 'a change to office opening hours', 'a repair appointment',
];

const CAMPUS = [
  'ordering at a campus cafe', 'asking about a library fine', 'planning a study group', 'a lab schedule change', 'buying a bus pass', 'a housing question',
  'booking a seminar room', 'a lost student card', 'a group project meeting', 'a bookshop textbook query', 'an internship talk', 'a gym class booking',
];

const ACADEMIC_FIELDS = [
  'urban ecology', 'behavioural economics', 'marine biology', 'public health', 'educational psychology', 'renewable materials',
  'archaeology', 'linguistics', 'transport planning', 'nutrition science', 'astronomy', 'history of printing',
  'workplace safety', 'agriculture and soil', 'climate and cities', 'sleep research',
];

const DISCUSSION_SUBJECTS = [
  'education', 'environmental science', 'sociology', 'economics', 'psychology', 'urban planning', 'health sciences', 'business',
  'communications', 'political science', 'history', 'technology and society',
];

const LISTS = {
  essay: ESSAY_THEMES,
  scene: SCENES,
  email: EMAIL_SITUATIONS,
  campus: CAMPUS,
  field: ACADEMIC_FIELDS,
  discussion: DISCUSSION_SUBJECTS,
  chart: CHART_SUBJECTS,
};

function listFor(mode, task) {
  const kind = task.kind;
  if (mode === 'IELTS' && kind === 'report') return 'chart';
  if (mode === 'IELTS' && kind === 'letter') return 'email';
  if (mode === 'TOEFL' && kind === 'build') return 'campus';
  if (mode === 'TOEFL' && kind === 'email') return 'email';
  if (mode === 'TOEFL') return 'discussion';
  if (mode === 'TOEIC' && kind === 'picture') return 'scene';
  if (mode === 'TOEIC' && kind === 'email') return 'email';
  if (mode === 'PTE' && kind === 'summary') return 'field';
  if (mode === 'PTE' && kind === 'email') return 'email';
  return 'essay';
}

function pick(list, recent = []) {
  const fresh = list.filter((item) => !recent.includes(item));
  const pool = fresh.length ? fresh : list;
  return pool[crypto.randomInt(pool.length)];
}

// Returns { listKey, theme, chartType? }. `recent` holds themes used lately for this list.
function chooseTheme(mode, task, recent = []) {
  const listKey = listFor(mode, task);
  const theme = pick(LISTS[listKey], recent);
  const chartType = listKey === 'chart' ? pick(CHART_TYPES, recent.filter((item) => CHART_TYPES.includes(item))) : undefined;
  return { listKey, theme, chartType };
}

function themeHint(chosen) {
  if (!chosen) return '';
  if (chosen.chartType) return `a ${chosen.chartType} chart about ${chosen.theme}`;
  return chosen.theme;
}

module.exports = { CHART_TYPES, LISTS, chooseTheme, listFor, themeHint };
