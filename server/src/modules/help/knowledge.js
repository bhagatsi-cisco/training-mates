import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const manifestPath = fileURLToPath(new URL('../../../../docs/knowledge/manifest.json', import.meta.url));
const contentDir = path.dirname(manifestPath);
const STOP_WORDS = new Set([
  'a', 'about', 'an', 'and', 'are', 'as', 'at', 'be', 'can', 'do', 'does', 'for', 'from', 'help',
  'begin', 'beginning', 'get', 'how', 'i', 'in', 'is', 'it', 'me', 'my', 'of', 'on', 'or', 'please',
  'session', 'sessions', 'start', 'starting', 'the', 'to', 'use', 'what', 'when', 'where', 'which',
  'who', 'with', 'you', 'your',
]);
const MAX_CHUNK_CHARS = 900;
const MAX_RESULTS = 4;

function normalizedTokens(value) {
  return value.normalize('NFKC').toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

function queryTokens(value) {
  return [...new Set(normalizedTokens(value).filter((token) => token.length > 1 && !STOP_WORDS.has(token)))].slice(0, 12);
}

function cleanMarkdown(value) {
  return value
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[`*_>#~-]/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitArticle(text, title, articleId) {
  const rows = [];
  let heading = title;
  let paragraph = [];
  let codeBlock = false;
  const flush = () => {
    const body = cleanMarkdown(paragraph.join(' '));
    paragraph = [];
    if (!body) return;
    if (body.length <= MAX_CHUNK_CHARS) {
      rows.push({ articleId, title, heading, body });
      return;
    }
    const sentences = body.match(/[^.!?]+[.!?]?/g) ?? [body];
    let part = '';
    for (const sentence of sentences) {
      if (part.length && part.length + sentence.length > MAX_CHUNK_CHARS) {
        rows.push({ articleId, title, heading, body: part.trim() });
        part = '';
      }
      part += sentence;
    }
    if (part.trim()) rows.push({ articleId, title, heading, body: part.trim() });
  };

  for (const line of text.split(/\r?\n/)) {
    if (/^\s*```/.test(line)) {
      flush();
      codeBlock = !codeBlock;
      continue;
    }
    if (codeBlock) continue;
    const header = line.match(/^#{1,3}\s+(.+)$/);
    if (header) {
      flush();
      heading = cleanMarkdown(header[1]) || title;
    } else if (!line.trim()) {
      flush();
    } else {
      paragraph.push(line);
    }
  }
  flush();
  return rows;
}

function loadArticles() {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (!Array.isArray(manifest.articles) || !manifest.articles.length) throw new Error('Knowledge manifest must contain articles.');
  const ids = new Set();
  const records = [];
  const articles = [];
  for (const article of manifest.articles) {
    if (!/^[a-z0-9-]+$/.test(article.id) || ids.has(article.id)) throw new Error(`Invalid or duplicate knowledge id: ${article.id}`);
    if (!Array.isArray(article.audience) || !article.audience.length || article.audience.some((role) => !['student', 'instructor', 'admin'].includes(role))) {
      throw new Error(`Invalid audience for knowledge article: ${article.id}`);
    }
    if (path.basename(article.file) !== article.file || !article.file.endsWith('.md')) throw new Error(`Invalid knowledge article path: ${article.file}`);
    if (!article.title || !article.updated || !/^\d{4}-\d{2}-\d{2}$/.test(article.updated)) throw new Error(`Missing title or update date: ${article.id}`);
    ids.add(article.id);
    const text = fs.readFileSync(path.join(contentDir, article.file), 'utf8');
    const chunks = splitArticle(text, article.title, article.id);
    if (!chunks.length) throw new Error(`Knowledge article is empty: ${article.id}`);
    articles.push({ ...article, chunkCount: chunks.length });
    for (const chunk of chunks) records.push({ ...chunk, audience: article.audience });
  }
  return { articles, records };
}

function editDistance(left, right) {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row++) {
    const current = [row];
    for (let column = 1; column <= right.length; column++) {
      current[column] = Math.min(
        current[column - 1] + 1,
        previous[column] + 1,
        previous[column - 1] + (left[row - 1] === right[column - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[right.length];
}

function tokenSimilarity(query, candidate) {
  if (query === candidate) return 1;
  if (query.length < 3 || candidate.length < 3) return 0;
  if (query.includes(candidate) || candidate.includes(query)) return 0.86;
  const distance = editDistance(query, candidate);
  if (distance > 2 || Math.abs(query.length - candidate.length) > 2) return 0;
  return 1 - distance / Math.max(query.length, candidate.length);
}

function fuzzyScore(tokens, record) {
  const words = normalizedTokens(`${record.title} ${record.heading} ${record.body}`);
  let matched = 0;
  let strength = 0;
  for (const token of tokens) {
    let best = 0;
    for (const word of words) best = Math.max(best, tokenSimilarity(token, word));
    if (best >= 0.62) {
      matched++;
      strength += best;
    }
  }
  const coverage = matched / tokens.length;
  const minimumMatches = tokens.length <= 3 ? 1 : 2;
  const minimumCoverage = tokens.length <= 3 ? 0.3 : 0.4;
  if (matched < minimumMatches || coverage < minimumCoverage) return 0;
  return (strength / matched) * coverage;
}

export function createKnowledgeIndex() {
  const { articles, records } = loadArticles();
  const db = new Database(':memory:');
  db.exec(`CREATE VIRTUAL TABLE chunks USING fts5(
    article_id UNINDEXED, heading UNINDEXED, title, body,
    tokenize = 'unicode61 remove_diacritics 2'
  )`);
  const insert = db.prepare('INSERT INTO chunks (article_id, heading, title, body) VALUES (?, ?, ?, ?)');
  const insertAll = db.transaction((rows) => rows.forEach((row) => insert.run(row.articleId, row.heading, row.title, row.body)));
  insertAll(records);
  const articleById = new Map(articles.map((article) => [article.id, article]));
  const roleArticles = new Map(['student', 'instructor', 'admin'].map((role) => [
    role,
    articles.filter((article) => article.audience.includes(role)).map((article) => article.id),
  ]));

  return {
    articles: articles.map(({ id, title, audience, updated, chunkCount }) => ({ id, title, audience, updated, chunkCount })),
    search(question, role, limit = MAX_RESULTS) {
      if (typeof question !== 'string' || question.length > 500) return [];
      const tokens = queryTokens(question);
      const allowedIds = roleArticles.get(role) ?? [];
      if (!tokens.length || !allowedIds.length) return [];
      const placeholders = allowedIds.map(() => '?').join(',');
      const expression = tokens.map((token) => `"${token.replaceAll('"', '""')}"`).join(' OR ');
      const lexicalRows = db.prepare(`SELECT article_id, heading, title, body, bm25(chunks) AS rank
        FROM chunks WHERE chunks MATCH ? AND article_id IN (${placeholders}) ORDER BY rank LIMIT 16`)
        .all(expression, ...allowedIds);
      const ranked = new Map();
      lexicalRows.forEach((row, index) => {
        const relevance = fuzzyScore(tokens, row);
        if (relevance) ranked.set(`${row.article_id}:${row.heading}:${row.body}`, { ...row, score: 2 - index / 16 + relevance * 0.1 });
      });
      for (const row of records) {
        if (!row.audience.includes(role)) continue;
        const score = fuzzyScore(tokens, row);
        if (!score) continue;
        const key = `${row.articleId}:${row.heading}:${row.body}`;
        const current = ranked.get(key);
        if (!current || current.score < 1 + score) ranked.set(key, { ...row, score: 1 + score });
      }
      const sections = new Map();
      for (const row of [...ranked.values()].sort((a, b) => b.score - a.score || a.article_id?.localeCompare(b.article_id ?? '') || a.heading.localeCompare(b.heading))) {
        const articleId = row.article_id ?? row.articleId;
        const key = `${articleId}:${row.heading}`;
        if (!sections.has(key)) sections.set(key, row);
      }
      return [...sections.values()]
        .slice(0, Math.min(MAX_RESULTS, Math.max(1, limit)))
        .map((row) => {
          const articleId = row.article_id ?? row.articleId;
          const article = articleById.get(articleId);
          return { id: articleId, title: article.title, section: row.heading, excerpt: row.body };
        });
    },
    close() { db.close(); },
  };
}