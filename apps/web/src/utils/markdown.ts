import DOMPurify from 'dompurify';
import { Marked } from 'marked';
import { Prism } from './prismLanguages';

export interface TocHeading {
  id: string;
  text: string;
  depth: 2 | 3;
}

export interface RenderedMarkdown {
  html: string;
  headings: TocHeading[];
}

const GITHUB_REPO_BLOB_BASE = 'https://github.com/MeaCore-Enterprise/tauri-easy-updater/blob/main';

const INTERNAL_DOC_FILE_MAP: Record<string, string> = {
  'getting-started.md': 'getting-started',
  'primeros-pasos.md': 'getting-started',
  'architecture-and-security.md': 'architecture-and-security',
  'arquitectura-y-seguridad.md': 'architecture-and-security',
  'rust-plugin-api.md': 'rust-plugin-api',
  'api-plugin-rust.md': 'rust-plugin-api',
  'frontend-sdk.md': 'frontend-sdk',
  'sdk-frontend.md': 'frontend-sdk',
  'cli-reference.md': 'cli-reference',
  'referencia-cli.md': 'cli-reference',
  'providers-and-ci.md': 'providers-and-ci',
  'proveedores-y-ci.md': 'providers-and-ci',
  'migration-v0-to-v1.md': 'migration-v0-to-v1',
  'migracion-v0-a-v1.md': 'migration-v0-to-v1',
  'security.md': 'security-policy',
  'changelog.md': 'changelog',
};

const LANGUAGE_ALIASES: Record<string, string> = {
  ts: 'typescript',
  tsx: 'tsx',
  js: 'javascript',
  jsx: 'jsx',
  rs: 'rust',
  rust: 'rust',
  sh: 'bash',
  shell: 'bash',
  bash: 'bash',
  zsh: 'bash',
  json: 'json',
  toml: 'toml',
  yml: 'yaml',
  yaml: 'yaml',
  html: 'markup',
  xml: 'markup',
  svelte: 'markup',
  vue: 'markup',
  diff: 'diff',
};

export function slugifyHeading(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/`+/g, '')
    .replace(/<[^>]*>/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function highlightCode(code: string, lang?: string): { html: string; label: string } {
  const normalized = (lang ?? '').trim().toLowerCase();
  const prismLang = LANGUAGE_ALIASES[normalized] ?? normalized;
  const grammar = prismLang ? Prism.languages[prismLang] : undefined;

  if (grammar) {
    return {
      html: Prism.highlight(code, grammar, prismLang),
      label: normalized || prismLang,
    };
  }
  return {
    html: escapeHtml(code),
    label: normalized || 'text',
  };
}

export function rewriteMarkdownHref(rawHref: string): { href: string; external: boolean } {
  const trimmed = rawHref.trim();
  if (!trimmed) {
    return { href: '#', external: false };
  }

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('data:')
  ) {
    return { href: '#', external: false };
  }

  if (lower.startsWith('http://') || lower.startsWith('https://') || lower.startsWith('mailto:')) {
    return { href: trimmed, external: true };
  }

  if (trimmed.startsWith('#')) {
    return { href: trimmed, external: false };
  }

  const [pathPart, hashPart] = trimmed.split('#');
  const cleanFileName = pathPart.split('/').pop()?.toLowerCase() ?? '';
  const mappedSlug = INTERNAL_DOC_FILE_MAP[cleanFileName];
  if (mappedSlug) {
    return {
      href: `/docs/${mappedSlug}${hashPart ? `#${hashPart}` : ''}`,
      external: false,
    };
  }

  // Relative non-doc repository files (e.g., ../templates/github-actions/release-updater.yml)
  const repoRelative = pathPart.replace(/^(\.\.\/)+/, '').replace(/^\.\//, '');
  return {
    href: `${GITHUB_REPO_BLOB_BASE}/${repoRelative}${hashPart ? `#${hashPart}` : ''}`,
    external: true,
  };
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .trim();
}

export function extractPlainText(markdown: string): string {
  return markdown
    .replace(/```[a-z0-9_-]*\n?/gi, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s*(\[![A-Z]+\])?/gm, '')
    .replace(/(^|\s)_+|_+(\s|$)/g, ' ')
    .replace(/[*~|>-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function renderMarkdownDocument(markdown: string, copyLabel: string): RenderedMarkdown {
  const headings: TocHeading[] = [];
  const usedIds = new Map<string, number>();

  const makeUniqueId = (rawText: string): string => {
    const base = slugifyHeading(rawText) || 'section';
    const count = usedIds.get(base) ?? 0;
    usedIds.set(base, count + 1);
    return count === 0 ? base : `${base}-${count + 1}`;
  };

  const marked = new Marked({
    gfm: true,
    breaks: false,
  });

  const renderer = new marked.Renderer();

  renderer.heading = function ({ tokens, depth }) {
    const innerHtml = this.parser.parseInline(tokens);
    const plain = stripInlineMarkdown(innerHtml.replace(/<[^>]*>/g, ''));
    const id = makeUniqueId(plain);
    if (depth === 2 || depth === 3) {
      headings.push({ id, text: plain, depth });
    }
    return `<h${depth} id="${id}">${innerHtml}</h${depth}>\n`;
  };

  renderer.code = function ({ text, lang }) {
    const { html, label } = highlightCode(text, lang);
    return (
      `<div class="md-code-block">` +
      `<div class="md-code-header">` +
      `<span class="md-code-lang">${escapeHtml(label)}</span>` +
      `<button type="button" class="copy-btn" data-copy-code="true">${escapeHtml(copyLabel)}</button>` +
      `</div>` +
      `<pre><code class="language-${escapeHtml(label)}">${html}</code></pre>` +
      `</div>\n`
    );
  };

  renderer.table = function (token) {
    const headerCells = token.header
      .map((cell) => `<th>${this.parser.parseInline(cell.tokens)}</th>`)
      .join('');
    const bodyRows = token.rows
      .map(
        (row) =>
          `<tr>${row.map((cell) => `<td>${this.parser.parseInline(cell.tokens)}</td>`).join('')}</tr>`,
      )
      .join('');
    return `<div class="md-table-wrap"><table><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table></div>\n`;
  };

  renderer.blockquote = function ({ tokens }) {
    const bodyHtml = this.parser.parse(tokens);
    const alertMatch = bodyHtml.match(
      /^\s*<p>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(?:<br\s*\/?>|\n)?([\s\S]*)$/i,
    );
    if (alertMatch) {
      const kind = alertMatch[1].toLowerCase();
      const title = alertMatch[1].toUpperCase();
      const rest = alertMatch[2].trim();
      const normalizedRest = rest.startsWith('<p>') ? rest : `<p>${rest}`;
      return (
        `<div class="md-alert md-alert-${kind}" role="note">` +
        `<p class="md-alert-title">${title}</p>` +
        `${normalizedRest}` +
        `</div>\n`
      );
    }
    return `<blockquote>${bodyHtml}</blockquote>\n`;
  };

  renderer.link = function ({ href, title, tokens }) {
    const textHtml = this.parser.parseInline(tokens);
    const resolved = rewriteMarkdownHref(href);
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
    if (resolved.external) {
      return `<a href="${escapeHtml(resolved.href)}" target="_blank" rel="noopener noreferrer"${titleAttr}>${textHtml}</a>`;
    }
    return `<a href="${escapeHtml(resolved.href)}" data-internal-link="true"${titleAttr}>${textHtml}</a>`;
  };

  const rawHtml = marked.parse(markdown, { renderer, async: false }) as string;
  const sanitizedHtml = DOMPurify.sanitize(rawHtml, {
    ADD_ATTR: ['target', 'rel', 'data-copy-code', 'data-internal-link', 'role'],
  });

  return {
    html: sanitizedHtml,
    headings,
  };
}
