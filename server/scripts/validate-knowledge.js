import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const knowledgeDir = path.join(repoRoot, 'docs', 'knowledge');
const manifestPath = path.join(knowledgeDir, 'manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const roles = new Set(['student', 'instructor', 'admin']);
const ids = new Set();
const indexedPaths = new Set();
const reviewed = Date.parse(`${manifest.reviewed}T00:00:00Z`);

if (!Number.isFinite(reviewed) || !Array.isArray(manifest.articles) || !manifest.articles.length) {
  throw new Error('Knowledge manifest requires a review date and at least one article.');
}

for (const article of manifest.articles) {
  if (!/^[a-z0-9-]+$/.test(article.id) || ids.has(article.id)) throw new Error(`Invalid or duplicate article id: ${article.id}`);
  if (path.basename(article.file ?? '') !== article.file || !article.file.endsWith('.md')) throw new Error(`Invalid article file path: ${article.file}`);
  if (!article.title || !Array.isArray(article.audience) || !article.audience.length || article.audience.some((role) => !roles.has(role))) {
    throw new Error(`Invalid title or audience for article ${article.id}.`);
  }
  const updated = Date.parse(`${article.updated}T00:00:00Z`);
  if (!Number.isFinite(updated) || updated > Date.now() || updated < reviewed) throw new Error(`Invalid update date for article ${article.id}.`);
  const articlePath = path.join(knowledgeDir, article.file);
  if (!fs.existsSync(articlePath) || indexedPaths.has(articlePath)) throw new Error(`Missing or duplicate article file: ${article.file}`);
  const contents = fs.readFileSync(articlePath, 'utf8');
  if (contents.trim().length < 80 || !/^#\s+.+/m.test(contents)) throw new Error(`Article is empty or has no title: ${article.file}`);
  if (/\b(?:sk-[A-Za-z0-9]{24,}|gh[pousr]_[A-Za-z0-9]{24,})\b/.test(contents)) throw new Error(`Potential credential found in indexed article: ${article.file}`);
  ids.add(article.id);
  indexedPaths.add(articlePath);
}

process.stdout.write(`Knowledge corpus valid: ${ids.size} allowlisted articles.\n`);