import type { Locale } from '../i18n/ui';
import { extractPlainText, slugifyHeading } from '../utils/markdown';

// Single Source of Truth: build-time raw imports directly from the repository
import gettingStartedEn from '../../../../docs/getting-started.md?raw';
import gettingStartedEs from '../../../../docs/es/primeros-pasos.md?raw';
import architectureEn from '../../../../docs/architecture-and-security.md?raw';
import architectureEs from '../../../../docs/es/arquitectura-y-seguridad.md?raw';
import rustApiEn from '../../../../docs/rust-plugin-api.md?raw';
import rustApiEs from '../../../../docs/es/api-plugin-rust.md?raw';
import frontendSdkEn from '../../../../docs/frontend-sdk.md?raw';
import frontendSdkEs from '../../../../docs/es/sdk-frontend.md?raw';
import cliRefEn from '../../../../docs/cli-reference.md?raw';
import cliRefEs from '../../../../docs/es/referencia-cli.md?raw';
import providersCiEn from '../../../../docs/providers-and-ci.md?raw';
import providersCiEs from '../../../../docs/es/proveedores-y-ci.md?raw';
import migrationEn from '../../../../docs/migration-v0-to-v1.md?raw';
import migrationEs from '../../../../docs/es/migracion-v0-a-v1.md?raw';
import securityPolicyMd from '../../../../SECURITY.md?raw';
import changelogMd from '../../../../CHANGELOG.md?raw';

export type DocGroupId = 'fundamentals' | 'reference' | 'operations';

export interface DocPageMeta {
  slug: string;
  group: DocGroupId;
  title: Record<Locale, string>;
  description: Record<Locale, string>;
  repoPath: Record<Locale, string>;
  content: Record<Locale, string>;
  englishOnly?: boolean;
}

export const DOC_GROUP_LABELS: Record<DocGroupId, Record<Locale, string>> = {
  fundamentals: {
    en: 'Fundamentals',
    es: 'Fundamentos',
  },
  reference: {
    en: 'API & SDK Reference',
    es: 'Referencia API y SDK',
  },
  operations: {
    en: 'Operations & Governance',
    es: 'Operación y Gobernanza',
  },
};

export const DOC_PAGES: DocPageMeta[] = [
  {
    slug: 'getting-started',
    group: 'fundamentals',
    title: {
      en: 'Getting Started',
      es: 'Primeros Pasos',
    },
    description: {
      en: 'Install the Tauri v2 Rust plugin, grant capabilities, connect the frontend SDK, and ship your first release.',
      es: 'Instala el plugin Rust de Tauri v2, habilita capacidades, conecta el SDK frontend y publica tu primer release.',
    },
    repoPath: {
      en: 'docs/getting-started.md',
      es: 'docs/es/primeros-pasos.md',
    },
    content: {
      en: gettingStartedEn,
      es: gettingStartedEs,
    },
  },
  {
    slug: 'architecture-and-security',
    group: 'fundamentals',
    title: {
      en: 'Architecture & Security',
      es: 'Arquitectura y Seguridad',
    },
    description: {
      en: 'Full threat model, trust boundaries, keyless hardening, Ed25519 signing, anti-SSRF, and anti-TOCTOU.',
      es: 'Modelo de amenazas, fronteras de confianza, modo keyless blindado, firmas Ed25519, anti-SSRF y anti-TOCTOU.',
    },
    repoPath: {
      en: 'docs/architecture-and-security.md',
      es: 'docs/es/arquitectura-y-seguridad.md',
    },
    content: {
      en: architectureEn,
      es: architectureEs,
    },
  },
  {
    slug: 'rust-plugin-api',
    group: 'reference',
    title: {
      en: 'Rust Plugin API',
      es: 'API del Plugin Rust',
    },
    description: {
      en: 'Builder options, SecurityPolicy hardening, IPC commands, Tauri v2 capabilities, and error codes.',
      es: 'Opciones del Builder, SecurityPolicy, comandos IPC, capacidades Tauri v2 y códigos de error.',
    },
    repoPath: {
      en: 'docs/rust-plugin-api.md',
      es: 'docs/es/api-plugin-rust.md',
    },
    content: {
      en: rustApiEn,
      es: rustApiEs,
    },
  },
  {
    slug: 'frontend-sdk',
    group: 'reference',
    title: {
      en: 'Frontend SDK',
      es: 'SDK Frontend',
    },
    description: {
      en: 'Framework-agnostic UpdaterClient, delivery modes, providers, React hooks, UpdateBanner, and UpdateModal.',
      es: 'UpdaterClient agnóstico, modos de entrega, proveedores, hooks React, UpdateBanner y UpdateModal.',
    },
    repoPath: {
      en: 'docs/frontend-sdk.md',
      es: 'docs/es/sdk-frontend.md',
    },
    content: {
      en: frontendSdkEn,
      es: frontendSdkEs,
    },
  },
  {
    slug: 'cli-reference',
    group: 'reference',
    title: {
      en: 'CLI Reference (tauri-eu)',
      es: 'Referencia CLI (tauri-eu)',
    },
    description: {
      en: 'Complete reference for init, keygen, generate-manifest, validate, and publish commands.',
      es: 'Referencia completa de los comandos init, keygen, generate-manifest, validate y publish.',
    },
    repoPath: {
      en: 'docs/cli-reference.md',
      es: 'docs/es/referencia-cli.md',
    },
    content: {
      en: cliRefEn,
      es: cliRefEs,
    },
  },
  {
    slug: 'providers-and-ci',
    group: 'operations',
    title: {
      en: 'Providers & CI/CD',
      es: 'Proveedores y CI/CD',
    },
    description: {
      en: 'Configure GitHub Releases, S3 / Cloudflare R2, generic HTTPS hosting, release channels, and GitHub Actions.',
      es: 'Configura GitHub Releases, S3 / Cloudflare R2, servidores HTTPS, canales de release y GitHub Actions.',
    },
    repoPath: {
      en: 'docs/providers-and-ci.md',
      es: 'docs/es/proveedores-y-ci.md',
    },
    content: {
      en: providersCiEn,
      es: providersCiEs,
    },
  },
  {
    slug: 'migration-v0-to-v1',
    group: 'operations',
    title: {
      en: 'Migration (v0.1 → v1.0)',
      es: 'Migración (v0.1 → v1.0)',
    },
    description: {
      en: 'Step-by-step upgrade guide from legacy v0.1 Tauri v1 to hardened Tauri v2 v1.0.',
      es: 'Guía paso a paso para actualizar desde v0.1 en Tauri v1 a v1.0 blindado en Tauri v2.',
    },
    repoPath: {
      en: 'docs/migration-v0-to-v1.md',
      es: 'docs/es/migracion-v0-a-v1.md',
    },
    content: {
      en: migrationEn,
      es: migrationEs,
    },
  },
  {
    slug: 'security-policy',
    group: 'operations',
    title: {
      en: 'Security Policy',
      es: 'Política de Seguridad',
    },
    description: {
      en: 'Supported versions, vulnerability disclosure process, and cryptographic verification policy.',
      es: 'Versiones soportadas, reporte responsable de vulnerabilidades y política criptográfica.',
    },
    repoPath: {
      en: 'SECURITY.md',
      es: 'SECURITY.md',
    },
    content: {
      en: securityPolicyMd,
      es: securityPolicyMd,
    },
    englishOnly: true,
  },
  {
    slug: 'changelog',
    group: 'operations',
    title: {
      en: 'Changelog',
      es: 'Registro de Cambios',
    },
    description: {
      en: 'Release history and detailed changelog for tauri-easy-updater.',
      es: 'Historial de lanzamientos y cambios detallados de tauri-easy-updater.',
    },
    repoPath: {
      en: 'CHANGELOG.md',
      es: 'CHANGELOG.md',
    },
    content: {
      en: changelogMd,
      es: changelogMd,
    },
    englishOnly: true,
  },
];

export function getDocBySlug(slug: string): DocPageMeta | undefined {
  return DOC_PAGES.find((doc) => doc.slug === slug);
}

export function getAdjacentDocs(slug: string): {
  prev: DocPageMeta | null;
  next: DocPageMeta | null;
} {
  const index = DOC_PAGES.findIndex((doc) => doc.slug === slug);
  if (index === -1) return { prev: null, next: null };
  return {
    prev: index > 0 ? DOC_PAGES[index - 1] : null,
    next: index < DOC_PAGES.length - 1 ? DOC_PAGES[index + 1] : null,
  };
}

export interface SearchHit {
  slug: string;
  anchor?: string;
  title: string;
  category: string;
  snippet: string;
  score: number;
}

interface SearchDocIndexItem {
  slug: string;
  group: DocGroupId;
  title: string;
  description: string;
  headings: Array<{ text: string; id: string }>;
  plainBody: string;
}

function extractHeadingsForIndex(markdown: string): Array<{ text: string; id: string }> {
  const result: Array<{ text: string; id: string }> = [];
  const used = new Map<string, number>();
  let inFence = false;

  for (const line of markdown.split('\n')) {
    if (line.trim().startsWith('```')) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const match = line.match(/^#{2,3}\s+(.+)$/);
    if (match) {
      const text = match[1].replace(/`+/g, '').trim();
      const base = slugifyHeading(text) || 'section';
      const count = used.get(base) ?? 0;
      used.set(base, count + 1);
      const id = count === 0 ? base : `${base}-${count + 1}`;
      result.push({ text, id });
    }
  }
  return result;
}

const SEARCH_INDEX: Record<Locale, SearchDocIndexItem[]> = {
  en: DOC_PAGES.map((doc) => ({
    slug: doc.slug,
    group: doc.group,
    title: doc.title.en,
    description: doc.description.en,
    headings: extractHeadingsForIndex(doc.content.en),
    plainBody: extractPlainText(doc.content.en),
  })),
  es: DOC_PAGES.map((doc) => ({
    slug: doc.slug,
    group: doc.group,
    title: doc.title.es,
    description: doc.description.es,
    headings: extractHeadingsForIndex(doc.content.es),
    plainBody: extractPlainText(doc.content.es),
  })),
};

function buildSnippet(text: string, term: string): string {
  const idx = text.toLowerCase().indexOf(term.toLowerCase());
  if (idx === -1) {
    return text.slice(0, 150) + (text.length > 150 ? '…' : '');
  }
  const start = Math.max(0, idx - 55);
  const end = Math.min(text.length, idx + term.length + 95);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < text.length ? '…' : '';
  return `${prefix}${text.slice(start, end).trim()}${suffix}`;
}

export function searchDocs(query: string, locale: Locale): SearchHit[] {
  const trimmed = query.trim().toLowerCase();
  const entries = SEARCH_INDEX[locale];

  if (!trimmed) {
    return entries.slice(0, 6).map((item) => ({
      slug: item.slug,
      title: item.title,
      category: DOC_GROUP_LABELS[item.group][locale],
      snippet: item.description,
      score: 1,
    }));
  }

  const terms = trimmed.split(/\s+/).filter(Boolean);
  const hits: SearchHit[] = [];

  for (const item of entries) {
    const titleLower = item.title.toLowerCase();
    const descLower = item.description.toLowerCase();
    const bodyLower = item.plainBody.toLowerCase();

    let score = 0;
    let matchedHeading: { text: string; id: string } | undefined;

    for (const term of terms) {
      if (titleLower.includes(term)) {
        score += 12;
      }
      if (descLower.includes(term)) {
        score += 6;
      }
      for (const heading of item.headings) {
        if (heading.text.toLowerCase().includes(term)) {
          score += 8;
          if (!matchedHeading) {
            matchedHeading = heading;
          }
          break;
        }
      }
      if (bodyLower.includes(term)) {
        score += 3;
      }
    }

    if (score > 0) {
      const displayTitle = matchedHeading ? `${item.title} — ${matchedHeading.text}` : item.title;
      const snippet = buildSnippet(item.plainBody, terms[0]);
      hits.push({
        slug: item.slug,
        anchor: matchedHeading?.id,
        title: displayTitle,
        category: DOC_GROUP_LABELS[item.group][locale],
        snippet,
        score,
      });
    }
  }

  return hits.sort((a, b) => b.score - a.score).slice(0, 10);
}
