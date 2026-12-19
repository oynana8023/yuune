import { parsePluginManifestText } from './pluginRuntime';

export interface PluginSourceResponse {
  ok: boolean;
  status: number;
  text(): Promise<string>;
}

export type PluginSourceFetch = (
  input: string,
  init?: { headers?: Record<string, string> },
) => Promise<PluginSourceResponse>;

export interface PluginSourceResult {
  text: string;
  source: string;
}

type RepoHost = 'github' | 'gitee';

type ParsedPluginSource =
  | { kind: 'direct'; url: string; source: string }
  | {
      kind: 'repo';
      host: RepoHost;
      owner: string;
      repo: string;
      ref?: string;
      path: string;
      source: string;
    };

const defaultSourceFetch: PluginSourceFetch = (input, init) =>
  fetch(input, init);

const PREFERRED_MANIFEST_NAMES = [
  'yuune-plugin.json',
  'yuune.plugin.json',
  'plugin.json',
  'plugin.plugin.json',
  'manifest.json',
  'source.json',
];

const IGNORED_JSON_NAMES = new Set([
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'jsconfig.json',
  'babel.config.json',
  'metro.config.json',
  'app.json',
  'app.config.json',
  '.eslintrc.json',
  '.prettierrc.json',
  'composer.json',
  'manifest.webmanifest',
]);

const MAX_REPO_FETCH_ATTEMPTS = 16;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function encodePath(value: string): string {
  return value
    .split('/')
    .filter(Boolean)
    .map(segment => encodeURIComponent(segment))
    .join('/');
}

function ensureUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error('请输入插件链接');
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (/^[\w-]+(\.[\w-]+)+(\/|$)/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  throw new Error('请输入以 http(s) 开头的插件链接');
}

function decodeSegment(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function cleanRepoName(value: string): string {
  return value.replace(/\.git$/i, '');
}

function sourceLabel(host: RepoHost, owner: string, repo: string): string {
  return `${host === 'github' ? 'GitHub' : 'Gitee'} · ${owner}/${repo}`;
}

export function parsePluginSourceLink(input: string): ParsedPluginSource {
  const normalized = ensureUrl(input);
  const match = /^https?:\/\/([^/?#]+)([^?#]*)/i.exec(normalized);
  if (!match) {
    throw new Error('请输入以 http(s) 开头的插件链接');
  }
  const host = match[1]
    .toLowerCase()
    .split(':')[0]
    .replace(/^www\./, '');
  const segments = match[2].split('/').filter(Boolean).map(decodeSegment);

  if (host === 'github.com' || host === 'gitee.com') {
    if (segments.length < 2) {
      throw new Error(
        '仓库链接格式应为 https://github.com/用户名/仓库名 或 https://gitee.com/用户名/仓库名',
      );
    }
    const repoHost: RepoHost = host === 'github.com' ? 'github' : 'gitee';
    const owner = segments[0];
    const repo = cleanRepoName(segments[1]);
    const rest = segments.slice(2);
    const label = sourceLabel(repoHost, owner, repo);

    if (repoHost === 'github') {
      if (rest[0] === 'raw') {
        return { kind: 'direct', url: normalized, source: label };
      }
      if (rest[0] === 'blob' && rest.length >= 3) {
        const ref = rest[1];
        const filePath = rest.slice(2).join('/');
        return {
          kind: 'direct',
          url: `https://raw.githubusercontent.com/${encodePath(
            owner,
          )}/${encodePath(repo)}/${encodePath(ref)}/${encodePath(filePath)}`,
          source: label,
        };
      }
      if (rest[0] === 'tree' && rest[1]) {
        return {
          kind: 'repo',
          host: repoHost,
          owner,
          repo,
          ref: rest[1],
          path: rest.slice(2).join('/'),
          source: label,
        };
      }
      return {
        kind: 'repo',
        host: repoHost,
        owner,
        repo,
        path: '',
        source: label,
      };
    }

    if (rest[0] === 'raw') {
      return { kind: 'direct', url: normalized, source: label };
    }
    if (rest[0] === 'blob' && rest.length >= 3) {
      const ref = rest[1];
      const filePath = rest.slice(2).join('/');
      return {
        kind: 'direct',
        url: `https://gitee.com/${encodePath(owner)}/${encodePath(
          repo,
        )}/raw/${encodePath(ref)}/${encodePath(filePath)}`,
        source: label,
      };
    }
    if (rest[0] === 'tree' && rest[1]) {
      return {
        kind: 'repo',
        host: repoHost,
        owner,
        repo,
        ref: rest[1],
        path: rest.slice(2).join('/'),
        source: label,
      };
    }
    return {
      kind: 'repo',
      host: repoHost,
      owner,
      repo,
      path: '',
      source: label,
    };
  }

  return { kind: 'direct', url: normalized, source: '网络链接' };
}

async function requestText(
  url: string,
  fetchImpl: PluginSourceFetch,
): Promise<{ ok: boolean; status: number; text: string }> {
  let response: PluginSourceResponse;
  try {
    response = await fetchImpl(url, {
      headers: { Accept: 'application/json, text/plain, */*' },
    });
  } catch {
    throw new Error('网络请求失败，请检查网络或链接是否可访问');
  }
  let text = '';
  try {
    text = await response.text();
  } catch {
    text = '';
  }
  return { ok: response.ok, status: response.status, text };
}

async function requestJson(
  url: string,
  fetchImpl: PluginSourceFetch,
): Promise<unknown | null> {
  try {
    const response = await fetchImpl(url, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      return null;
    }
    const text = await response.text();
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

async function fetchDirect(
  url: string,
  source: string,
  fetchImpl: PluginSourceFetch,
): Promise<PluginSourceResult> {
  const response = await requestText(url, fetchImpl);
  if (!response.ok) {
    throw new Error(`下载插件失败（${response.status}）`);
  }
  return { text: response.text, source };
}

async function fetchDefaultBranch(
  host: RepoHost,
  owner: string,
  repo: string,
  fetchImpl: PluginSourceFetch,
): Promise<string | null> {
  const url =
    host === 'github'
      ? `https://api.github.com/repos/${encodePath(owner)}/${encodePath(repo)}`
      : `https://gitee.com/api/v5/repos/${encodePath(owner)}/${encodePath(
          repo,
        )}`;
  const data = await requestJson(url, fetchImpl);
  if (isRecord(data) && typeof data.default_branch === 'string') {
    const branch = data.default_branch.trim();
    if (branch) {
      return branch;
    }
  }
  return null;
}

async function listRepoPaths(
  host: RepoHost,
  owner: string,
  repo: string,
  ref: string,
  fetchImpl: PluginSourceFetch,
): Promise<string[]> {
  const url =
    host === 'github'
      ? `https://api.github.com/repos/${encodePath(owner)}/${encodePath(
          repo,
        )}/git/trees/${encodeURIComponent(ref)}?recursive=1`
      : `https://gitee.com/api/v5/repos/${encodePath(owner)}/${encodePath(
          repo,
        )}/git/trees/${encodeURIComponent(ref)}?recursive=1`;
  const data = await requestJson(url, fetchImpl);
  if (!isRecord(data) || !Array.isArray(data.tree)) {
    return [];
  }
  const paths: string[] = [];
  for (const item of data.tree) {
    if (!isRecord(item)) {
      continue;
    }
    const path = typeof item.path === 'string' ? item.path : '';
    const type = typeof item.type === 'string' ? item.type : 'blob';
    if (path && type === 'blob') {
      paths.push(path);
    }
  }
  return paths;
}

function rankJsonPath(path: string, dir: string): number {
  const prefix = dir ? `${dir}/` : '';
  const relative =
    prefix && path.startsWith(prefix) ? path.slice(prefix.length) : path;
  const segments = relative.split('/');
  const depth = Math.max(0, segments.length - 1);
  const name = (segments[segments.length - 1] ?? '').toLowerCase();
  const preferredIndex = PREFERRED_MANIFEST_NAMES.indexOf(name);
  const nameRank = preferredIndex >= 0 ? preferredIndex : 50;
  return depth * 10 + nameRank;
}

function pickJsonCandidates(paths: string[], dir: string): string[] {
  const prefix = dir ? `${dir.replace(/\/+$/, '')}/` : '';
  const filtered = paths.filter(path => {
    if (prefix && !path.startsWith(prefix)) {
      return false;
    }
    const lower = path.toLowerCase();
    if (!lower.endsWith('.json')) {
      return false;
    }
    if (lower.includes('node_modules/') || lower.startsWith('.')) {
      return false;
    }
    const name = lower.split('/').pop() ?? '';
    return !IGNORED_JSON_NAMES.has(name);
  });
  filtered.sort((a, b) => {
    const diff = rankJsonPath(a, dir) - rankJsonPath(b, dir);
    return diff !== 0 ? diff : a.localeCompare(b);
  });
  return filtered.slice(0, 12);
}

function rawManifestUrl(
  host: RepoHost,
  owner: string,
  repo: string,
  ref: string,
  filePath: string,
): string {
  if (host === 'github') {
    return `https://raw.githubusercontent.com/${encodePath(owner)}/${encodePath(
      repo,
    )}/${encodePath(ref)}/${encodePath(filePath)}`;
  }
  return `https://gitee.com/${encodePath(owner)}/${encodePath(
    repo,
  )}/raw/${encodePath(ref)}/${encodePath(filePath)}`;
}

async function fetchFromRepo(
  parsed: Extract<ParsedPluginSource, { kind: 'repo' }>,
  fetchImpl: PluginSourceFetch,
): Promise<PluginSourceResult> {
  const { host, owner, repo } = parsed;
  const dir = parsed.path.replace(/^\/+|\/+$/g, '');
  let refs: string[] = [];
  let repoPaths: string[] = [];

  if (parsed.ref) {
    refs = [parsed.ref];
    repoPaths = await listRepoPaths(host, owner, repo, parsed.ref, fetchImpl);
  } else {
    const defaultBranch = await fetchDefaultBranch(
      host,
      owner,
      repo,
      fetchImpl,
    );
    const guesses: string[] = [];
    if (defaultBranch) {
      guesses.push(defaultBranch);
    }
    for (const branch of ['main', 'master']) {
      if (!guesses.includes(branch)) {
        guesses.push(branch);
      }
    }
    for (const branch of guesses) {
      const paths = await listRepoPaths(host, owner, repo, branch, fetchImpl);
      if (paths.length > 0) {
        refs = [branch];
        repoPaths = paths;
        break;
      }
    }
    if (refs.length === 0) {
      refs = guesses;
    }
  }

  let fileCandidates: string[];
  if (dir && dir.toLowerCase().endsWith('.json')) {
    fileCandidates = [dir];
  } else {
    const picked = pickJsonCandidates(repoPaths, dir);
    if (picked.length > 0) {
      fileCandidates = picked;
    } else {
      fileCandidates = PREFERRED_MANIFEST_NAMES.map(name =>
        dir ? `${dir}/${name}` : name,
      );
    }
  }

  const seen = new Set<string>();
  let attempts = 0;
  let lastParseError: Error | null = null;
  let foundContent = false;
  for (const ref of refs) {
    for (const filePath of fileCandidates) {
      if (attempts >= MAX_REPO_FETCH_ATTEMPTS) {
        break;
      }
      const url = rawManifestUrl(host, owner, repo, ref, filePath);
      if (seen.has(url)) {
        continue;
      }
      seen.add(url);
      attempts += 1;
      const response = await requestText(url, fetchImpl);
      if (!response.ok) {
        continue;
      }
      foundContent = true;
      try {
        parsePluginManifestText(response.text);
        return { text: response.text, source: parsed.source };
      } catch (error) {
        lastParseError =
          error instanceof Error ? error : new Error('插件内容格式不正确');
      }
    }
  }

  if (foundContent) {
    throw new Error(
      `仓库中找到了 JSON，但不是有效的予音插件清单${
        lastParseError ? `：${lastParseError.message}` : ''
      }`,
    );
  }
  throw new Error(
    '未在仓库中找到予音插件清单，请确认仓库或目录内包含 plugin.json 等清单文件',
  );
}

export async function fetchPluginSource(
  input: string,
  fetchImpl: PluginSourceFetch = defaultSourceFetch,
): Promise<PluginSourceResult> {
  const parsed = parsePluginSourceLink(input);
  if (parsed.kind === 'direct') {
    return fetchDirect(parsed.url, parsed.source, fetchImpl);
  }
  return fetchFromRepo(parsed, fetchImpl);
}
