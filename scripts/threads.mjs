#!/usr/bin/env node
/**
 * Official Meta Threads Graph API v1.0 helper for MeaCore Enterprise.
 * Supports: verify | publish_post | publish_thread | list_replies | monitor | reply
 *
 * Security:
 * - Reads THREADS_ACCESS_TOKEN strictly from environment (never logged).
 * - Sends token via Authorization: Bearer header instead of query strings.
 * - Validates 500 UTF-8 byte Threads limit, topic_tag constraints (1-50 chars, no '.' or '&'),
 *   max 5 unique links per post, and HTTPS image URLs before posting.
 */

import { appendFileSync } from 'node:fs';

const API_BASE = 'https://graph.threads.net/v1.0';
const MAX_POST_BYTES = 500;
const MAX_TOPIC_TAG_CHARS = 50;
const MAX_LINKS_PER_POST = 5;

const token = (process.env.THREADS_ACCESS_TOKEN ?? '').trim();
const mode = (process.env.THREADS_MODE ?? 'verify').trim();
const dryRun = (process.env.THREADS_DRY_RUN ?? 'false').toLowerCase() === 'true';
const offlineDryRunAllowed =
  dryRun && ['publish_post', 'reply', 'publish_thread'].includes(mode);

if (!token && !offlineDryRunAllowed) {
  console.error('ERROR: THREADS_ACCESS_TOKEN environment variable is missing or empty.');
  process.exit(1);
}

function writeSummary(markdown) {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) {
    appendFileSync(summaryPath, `${markdown}\n`);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function threadsRequest(path, { method = 'GET', query, form } = {}) {
  const url = new URL(`${API_BASE}${path}`);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') {
        url.searchParams.set(k, String(v));
      }
    }
  }

  const headers = {
    Authorization: `Bearer ${token}`,
  };

  let body;
  if (form) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(form)) {
      if (v !== undefined && v !== null && v !== '') {
        params.set(k, String(v));
      }
    }
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = params.toString();
  }

  const res = await fetch(url, { method, headers, body });
  const raw = await res.text();
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    data = { raw };
  }

  if (!res.ok) {
    const errMsg = data?.error?.message ?? raw;
    const errCode = data?.error?.code ?? res.status;
    throw new Error(`Threads API HTTP ${res.status} (code ${errCode}): ${errMsg}`);
  }

  return data;
}

function validatePostText(text, label = 'Post') {
  const cleaned = (text ?? '').trim();
  if (!cleaned) {
    throw new Error(`${label} text cannot be empty.`);
  }
  const byteLen = Buffer.byteLength(cleaned, 'utf8');
  const charLen = [...cleaned].length;
  if (byteLen > MAX_POST_BYTES) {
    throw new Error(
      `${label} exceeds Threads ${MAX_POST_BYTES}-byte UTF-8 limit (got ${byteLen} bytes / ${charLen} chars).`,
    );
  }
  const links = new Set(cleaned.match(/https?:\/\/[^\s<>()]+/gi) ?? []);
  if (links.size > MAX_LINKS_PER_POST) {
    throw new Error(
      `${label} exceeds Threads limit of ${MAX_LINKS_PER_POST} unique links per post (got ${links.size}).`,
    );
  }
  return cleaned;
}

function validateTopicTag(tag, label = 'Post') {
  const cleaned = (tag ?? '').trim().replace(/^#+/, '').trim();
  if (!cleaned) return '';
  if (/[\r\n]/.test(cleaned)) {
    throw new Error(`${label} topic_tag cannot contain line breaks.`);
  }
  const charLen = [...cleaned].length;
  if (charLen > MAX_TOPIC_TAG_CHARS) {
    throw new Error(
      `${label} topic_tag exceeds Threads ${MAX_TOPIC_TAG_CHARS}-character limit (got ${charLen} chars).`,
    );
  }
  if (/[.&]/.test(cleaned)) {
    throw new Error(
      `${label} topic_tag cannot contain periods (.) or ampersands (&): "${cleaned}".`,
    );
  }
  return cleaned;
}

function validateImageUrl(url) {
  const cleaned = (url ?? '').trim();
  if (!cleaned) return '';
  let parsed;
  try {
    parsed = new URL(cleaned);
  } catch {
    throw new Error(`Invalid image_url: ${cleaned}`);
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('image_url must use https://');
  }
  return parsed.toString();
}

async function getProfile() {
  return threadsRequest('/me', {
    query: { fields: 'id,username,name,threads_biography' },
  });
}

async function waitForContainerReady(containerId) {
  for (let attempt = 1; attempt <= 12; attempt += 1) {
    const status = await threadsRequest(`/${containerId}`, {
      query: { fields: 'status,error_message' },
    });
    if (status.status === 'FINISHED' || status.status === 'PUBLISHED') {
      return;
    }
    if (status.status === 'ERROR' || status.status === 'EXPIRED') {
      throw new Error(
        `Threads media container ${containerId} failed (${status.status}): ${status.error_message ?? 'unknown error'}`,
      );
    }
    await sleep(2500);
  }
  throw new Error(`Timed out waiting for Threads media container ${containerId} to finish.`);
}

async function createAndPublish({ userId, text, imageUrl, replyToId, topicTag, label }) {
  const validText = validatePostText(text, label);
  const validImage = validateImageUrl(imageUrl);
  const validTopicTag = validateTopicTag(topicTag, label);

  if (dryRun) {
    const byteLen = Buffer.byteLength(validText, 'utf8');
    console.log(
      `[dry-run] ${label} (${byteLen}/${MAX_POST_BYTES} UTF-8 bytes, ${[...validText].length} chars)`,
    );
    if (validImage) console.log(`[dry-run]   image_url: ${validImage}`);
    if (validTopicTag) console.log(`[dry-run]   topic_tag: ${validTopicTag}`);
    if (replyToId) console.log(`[dry-run]   reply_to_id: ${replyToId}`);
    console.log(`[dry-run]   text:\n${validText}\n`);
    return { id: `dry-run-${Date.now()}`, permalink: '(dry-run)' };
  }

  const form = {
    media_type: validImage ? 'IMAGE' : 'TEXT',
    text: validText,
  };
  if (validImage) {
    form.image_url = validImage;
  }
  if (validTopicTag) {
    form.topic_tag = validTopicTag;
  }
  if (replyToId) {
    form.reply_to_id = replyToId;
  }

  const created = await threadsRequest(`/${userId}/threads`, { method: 'POST', form });
  if (!created?.id) {
    throw new Error(`Failed to create Threads container for ${label}.`);
  }

  if (validImage) {
    await waitForContainerReady(created.id);
  } else {
    // Brief pause recommended by Meta before publishing container
    await sleep(1500);
  }

  const published = await threadsRequest(`/${userId}/threads_publish`, {
    method: 'POST',
    form: { creation_id: created.id },
  });

  if (!published?.id) {
    throw new Error(`Failed to publish Threads container ${created.id}.`);
  }

  let permalink = '';
  try {
    const details = await threadsRequest(`/${published.id}`, {
      query: { fields: 'id,permalink,timestamp' },
    });
    permalink = details.permalink ?? '';
  } catch {
    // Non-fatal if permalink lookup fails
  }

  return { id: published.id, permalink };
}

async function runVerify() {
  const me = await getProfile();
  let limit = null;
  try {
    const res = await threadsRequest(`/${me.id}/threads_publishing_limit`, {
      query: { fields: 'quota_usage,config,reply_quota_usage,reply_config' },
    });
    limit = res?.data?.[0] ?? res;
  } catch (err) {
    console.warn(`Note: could not read publishing limit (${err.message})`);
  }

  console.log('=== Threads API Connection Verified ===');
  console.log(`Username: @${me.username}`);
  console.log(`User ID:  ${me.id}`);
  if (me.name) console.log(`Name:     ${me.name}`);
  if (limit) {
    console.log(`Quota:    ${JSON.stringify(limit)}`);
  }

  writeSummary(
    `### Threads API Connected\n- **Account**: \`@${me.username}\` (\`${me.id}\`)\n- **Status**: Verified ✅`,
  );
}

async function runPublishPost() {
  const me = dryRun ? { id: 'dry-run-user', username: 'dry-run' } : await getProfile();
  const text = process.env.THREADS_TEXT ?? '';
  const imageUrl = process.env.THREADS_IMAGE_URL ?? '';
  const replyToId = (process.env.THREADS_REPLY_TO_ID ?? '').trim();
  const topicTag = process.env.THREADS_TOPIC_TAG ?? '';

  const res = await createAndPublish({
    userId: me.id,
    text,
    imageUrl,
    replyToId,
    topicTag,
    label: replyToId ? 'Reply' : 'Post',
  });

  console.log(`Published to @${me.username}: id=${res.id} ${res.permalink}`);
  writeSummary(
    `### Published to Threads (\`@${me.username}\`)\n- **Post ID**: \`${res.id}\`\n- **URL**: ${res.permalink || 'N/A'}`,
  );
}

async function runPublishThread() {
  const me = dryRun ? { id: 'dry-run-user', username: 'dry-run' } : await getProfile();
  const rawJson = (process.env.THREADS_POSTS_JSON ?? '').trim();
  const defaultTopicTag = process.env.THREADS_TOPIC_TAG ?? '';
  if (!rawJson) {
    throw new Error('THREADS_POSTS_JSON is required for publish_thread mode.');
  }

  let posts;
  try {
    posts = JSON.parse(rawJson);
  } catch (err) {
    throw new Error(`Invalid THREADS_POSTS_JSON: ${err.message}`);
  }

  if (!Array.isArray(posts) || posts.length === 0) {
    throw new Error('THREADS_POSTS_JSON must be a non-empty JSON array.');
  }

  // Pre-validate every post before publishing the first one
  const normalized = posts.map((entry, idx) => {
    const item = typeof entry === 'string' ? { text: entry } : entry;
    const label = `Thread post #${idx + 1}`;
    return {
      text: validatePostText(item?.text, label),
      imageUrl: validateImageUrl(item?.image_url ?? ''),
      topicTag: validateTopicTag(item?.topic_tag ?? (idx === 0 ? defaultTopicTag : ''), label),
    };
  });

  const publishedPosts = [];
  let previousId = '';

  for (let i = 0; i < normalized.length; i += 1) {
    const item = normalized[i];
    const res = await createAndPublish({
      userId: me.id,
      text: item.text,
      imageUrl: item.imageUrl,
      replyToId: previousId,
      topicTag: item.topicTag,
      label: `Thread post #${i + 1}/${normalized.length}`,
    });
    previousId = res.id;
    publishedPosts.push(res);
    console.log(`[${i + 1}/${normalized.length}] id=${res.id} ${res.permalink}`);
    if (!dryRun && i < normalized.length - 1) {
      await sleep(2500);
    }
  }

  const lines = publishedPosts.map((p, idx) => `${idx + 1}. \`${p.id}\` ${p.permalink}`);
  writeSummary(`### Thread Published to \`@${me.username}\`\n${lines.join('\n')}`);
}

async function runListReplies() {
  const me = await getProfile();
  const recent = await threadsRequest(`/${me.id}/threads`, {
    query: { fields: 'id,text,timestamp,permalink', limit: 5 },
  });

  const items = recent?.data ?? [];
  console.log(`=== Recent posts & replies for @${me.username} (${items.length} posts) ===`);
  for (const post of items) {
    console.log(`\nPOST ${post.id} (${post.timestamp}) ${post.permalink ?? ''}`);
    console.log(`  ${(post.text ?? '').replace(/\n/g, ' ')}`);
    try {
      const replies = await threadsRequest(`/${post.id}/replies`, {
        query: { fields: 'id,text,username,timestamp,permalink' },
      });
      const replyList = replies?.data ?? [];
      if (replyList.length === 0) {
        console.log('  (no replies yet)');
      } else {
        for (const r of replyList) {
          console.log(`  ↳ [${r.id}] @${r.username}: ${(r.text ?? '').replace(/\n/g, ' ')}`);
        }
      }
    } catch (err) {
      console.log(`  (could not fetch replies: ${err.message})`);
    }
  }
}

async function runMonitor() {
  const me = await getProfile();
  const recent = await threadsRequest(`/${me.id}/threads`, {
    query: { fields: 'id,text,topic_tag,timestamp,permalink,media_type', limit: 10 },
  });

  const items = recent?.data ?? [];
  let insightsPermitted = true;
  let accountMetrics = {};

  try {
    const since = Math.floor(Date.now() / 1000) - 7 * 86400;
    const until = Math.floor(Date.now() / 1000);
    const acc = await threadsRequest(`/${me.id}/threads_insights`, {
      query: {
        metric: 'views,likes,replies,reposts,quotes,followers_count',
        since,
        until,
      },
    });
    for (const m of acc?.data ?? []) {
      const total =
        m.total_value?.value ??
        (Array.isArray(m.values)
          ? m.values.reduce((sum, entry) => sum + (Number(entry?.value) || 0), 0)
          : null);
      accountMetrics[m.name] = total;
    }
  } catch (err) {
    insightsPermitted = false;
    console.log(`INSIGHTS_NOTE: ${err.message}`);
  }

  console.log(`=== Threads Monitor Report (@${me.username}) ===`);
  if (insightsPermitted) {
    console.log(`Account (7d): ${JSON.stringify(accountMetrics)}`);
  } else {
    console.log(
      'Account insights unavailable with current token (add threads_manage_insights in Meta Developers + regenerate token to unlock views/reach metrics).',
    );
  }

  const summaryRows = [];
  const externalReplies = [];

  for (const post of items) {
    let metrics = null;
    if (insightsPermitted) {
      try {
        const res = await threadsRequest(`/${post.id}/insights`, {
          query: { metric: 'views,likes,replies,reposts,quotes,shares' },
        });
        metrics = {};
        for (const m of res?.data ?? []) {
          metrics[m.name] = m.values?.[0]?.value ?? m.total_value?.value ?? 0;
        }
      } catch {
        metrics = null;
      }
    }

    let postExternalReplies = [];
    try {
      const rep = await threadsRequest(`/${post.id}/replies`, {
        query: { fields: 'id,text,username,timestamp,permalink' },
      });
      postExternalReplies = (rep?.data ?? []).filter(
        (r) => (r.username ?? '').toLowerCase() !== (me.username ?? '').toLowerCase(),
      );
      for (const r of postExternalReplies) {
        externalReplies.push({ postId: post.id, postUrl: post.permalink ?? '', ...r });
      }
    } catch {
      // ignore per-post reply fetch error
    }

    const preview = (post.text ?? '').replace(/\s+/g, ' ').slice(0, 72);
    const topicLabel = post.topic_tag ? ` | topic="${post.topic_tag}"` : '';
    const metricLine = metrics
      ? `views=${metrics.views ?? 0} likes=${metrics.likes ?? 0} replies=${metrics.replies ?? 0} reposts=${metrics.reposts ?? 0} quotes=${metrics.quotes ?? 0} shares=${metrics.shares ?? 0}`
      : 'insights=requires threads_manage_insights';

    console.log(
      `\nPOST ${post.id} | ${post.permalink ?? ''}${topicLabel}\n  "${preview}..."\n  ${metricLine} | external_replies=${postExternalReplies.length}`,
    );

    summaryRows.push(
      `| [${post.id}](${post.permalink ?? '#'}) | ${preview.replace(/\|/g, '\\|')} | ${metrics?.views ?? '—'} | ${metrics?.likes ?? '—'} | ${postExternalReplies.length} | ${metrics?.reposts ?? '—'} |`,
    );
  }

  console.log(`\n=== External Replies Needing Attention (${externalReplies.length}) ===`);
  if (externalReplies.length === 0) {
    console.log('  (none yet)');
  } else {
    for (const r of externalReplies) {
      console.log(
        `  REPLY [${r.id}] @${r.username} (${r.timestamp}) on ${r.postUrl}: ${(r.text ?? '').replace(/\s+/g, ' ')}`,
      );
    }
  }

  writeSummary(
    [
      `### Threads Monitor (\`@${me.username}\`)`,
      insightsPermitted
        ? `- **7-day account totals**: \`${JSON.stringify(accountMetrics)}\``
        : '- **Insights**: Requires `threads_manage_insights` permission on token',
      `- **External replies detected**: **${externalReplies.length}**`,
      '',
      '| Post | Preview | Views | Likes | Ext. Replies | Reposts |',
      '| :--- | :--- | ---: | ---: | ---: | ---: |',
      ...summaryRows,
    ].join('\n'),
  );
}

async function main() {
  switch (mode) {
    case 'verify':
      await runVerify();
      break;
    case 'publish_post':
    case 'reply':
      await runPublishPost();
      break;
    case 'publish_thread':
      await runPublishThread();
      break;
    case 'list_replies':
      await runListReplies();
      break;
    case 'monitor':
      await runMonitor();
      break;
    default:
      throw new Error(
        `Unknown THREADS_MODE="${mode}". Use: verify | publish_post | publish_thread | list_replies | monitor | reply`,
      );
  }
}

main().catch((err) => {
  console.error(`ERROR: ${err.message}`);
  process.exit(1);
});
