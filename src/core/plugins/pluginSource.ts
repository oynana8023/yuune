import { parsePluginManifestText, withTimeout } from './pluginRuntime';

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

export interface PluginSourceCandidate {
  /** 仓库内相对路径，例如 plugins/alpha.js */
  path: string;
  /** 展示名称，取文件名去掉 .js */
  name: string;
  /** 可直接拉取脚本内容的 raw 地址 */
  url: string;
  /** 安装后展示的来源文案 */
  source: string;
}

export type PluginSourceResolution =
  | { kind: 'source'; text: string; source: string }
  | { kind: 'candidates'; candidates: PluginSourceCandidate[]; source: string };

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

const PREFERRED_JS_NAMES = ['plugin.js', 'index.js', 'main.js', 'source.js'];

const IGNORED_JS_NAMES = new Set([
  'webpack.config.js',
  'babel.config.js',
  'metro.config.js',
  'jest.config.js',
  'eslint.config.js',
  'rollup.config.js',
  'vite.config.js',
  'postcss.config.js',
  'tailwind.config.js',
  'next.config.js',
  'nuxt.config.js',
  'vue.config.js',
  'prettier.config.js',
  'commitlint.config.js',
  'gulpfile.js',
  'gruntfile.js',
]);

const MAX_REPO_FETCH_ATTEMPTS = 16;
const MAX_JS_FETCH_ATTEMPTS = 8;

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
    response = await withTimeout(
      fetchImpl(url, {
        headers: { Accept: 'application/json, text/plain, */*' },
      }),
      15000,
      '网络请求超时，请检查网络或链接是否可访问',
    );
  } catch (error) {
    if (error instanceof Error && error.message.includes('超时')) {
      throw error;
    }
    throw new Error('网络请求失败，请检查网络或链接是否可访问');
  }
  let text = '';
  try {
    text = await withTimeout(response.text());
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
    const response = await withTimeout(
      fetchImpl(url, {
        headers: { Accept: 'application/json' },
      }),
    );
    if (!response.ok) {
      return null;
    }
    const text = await withTimeout(response.text());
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
  const head = response.text.trimStart().slice(0, 32).toLowerCase();
  if (head.startsWith('<!doctype') || head.startsWith('<html')) {
    throw new Error(
      '该链接返回的是网页而非插件文件，请粘贴仓库链接或 raw / 直链地址',
    );
  }
  return { text: response.text, source };
}

/**
 * MusicFree 社区通用的订阅清单格式：{ plugins: [{ name, url, version }] }。
 * 粘贴订阅链接时展开成候选列表，让用户逐个挑选安装，而不是当插件脚本装载失败。
 */
export function parseSubscriptionManifest(
  text: string,
  source: string,
): PluginSourceResolution | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }
  const entries = Array.isArray(parsed)
    ? parsed
    : isRecord(parsed) && Array.isArray(parsed.plugins)
    ? parsed.plugins
    : [];
  const candidates: PluginSourceCandidate[] = [];
  for (const entry of entries) {
    if (!isRecord(entry)) {
      continue;
    }
    const scriptUrl = typeof entry.url === 'string' ? entry.url.trim() : '';
    if (!scriptUrl || !/^https?:\/\//i.test(scriptUrl)) {
      continue;
    }
    const name =
      (typeof entry.name === 'string' && entry.name.trim()) ||
      scriptUrl.split('/').pop()?.replace(/\.js$/i, '') ||
      '未命名音源';
    candidates.push({
      path: scriptUrl,
      name,
      url: scriptUrl,
      source: `${source} · ${name}`,
    });
  }
  if (candidates.length === 0) {
    return null;
  }
  return { kind: 'candidates', candidates, source };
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

function rankJsPath(path: string, dir: string): number {
  const prefix = dir ? `${dir}/` : '';
  const relative =
    prefix && path.startsWith(prefix) ? path.slice(prefix.length) : path;
  const segments = relative.split('/');
  const depth = Math.max(0, segments.length - 1);
  const name = (segments[segments.length - 1] ?? '').toLowerCase();
  const preferredIndex = PREFERRED_JS_NAMES.indexOf(name);
  const nameRank = preferredIndex >= 0 ? preferredIndex : 50;
  return depth * 10 + nameRank;
}

function pickJsCandidates(paths: string[], dir: string): string[] {
  const prefix = dir ? `${dir.replace(/\/+$/, '')}/` : '';
  const filtered = paths.filter(path => {
    if (prefix && !path.startsWith(prefix)) {
      return false;
    }
    const lower = path.toLowerCase();
    if (!lower.endsWith('.js')) {
      return false;
    }
    if (
      lower.includes('node_modules/') ||
      lower.startsWith('.') ||
      lower.includes('/.')
    ) {
      return false;
    }
    if (/(^|\/)(__tests__|tests?|scripts?|examples?|docs?)\//.test(lower)) {
      return false;
    }
    const name = lower.split('/').pop() ?? '';
    return !IGNORED_JS_NAMES.has(name);
  });
  filtered.sort((a, b) => {
    const diff = rankJsPath(a, dir) - rankJsPath(b, dir);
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
): Promise<PluginSourceResolution> {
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

  let jsonCandidates: string[];
  if (dir && dir.toLowerCase().endsWith('.json')) {
    jsonCandidates = [dir];
  } else if (repoPaths.length > 0) {
    jsonCandidates = pickJsonCandidates(repoPaths, dir);
  } else {
    jsonCandidates = PREFERRED_MANIFEST_NAMES.map(name =>
      dir ? `${dir}/${name}` : name,
    );
  }

  const fetchCandidates = async (
    candidates: string[],
    validateManifest: boolean,
    maxAttempts: number,
  ): Promise<{
    text: string | null;
    foundContent: boolean;
    lastParseError: Error | null;
  }> => {
    let attempts = 0;
    let foundContent = false;
    let lastParseError: Error | null = null;
    const seen = new Set<string>();
    for (const filePath of candidates) {
      for (const ref of refs) {
        if (attempts >= maxAttempts) {
          return { text: null, foundContent, lastParseError };
        }
        const url = rawManifestUrl(host, owner, repo, ref, filePath);
        if (seen.has(url)) {
          continue;
        }
        seen.add(url);
        attempts += 1;
        const response = await requestText(url, fetchImpl);
        if (!response.ok || !response.text.trim()) {
          continue;
        }
        if (!validateManifest) {
          return {
            text: response.text,
            foundContent: true,
            lastParseError: null,
          };
        }
        foundContent = true;
        try {
          parsePluginManifestText(response.text);
          return {
            text: response.text,
            foundContent: true,
            lastParseError: null,
          };
        } catch (error) {
          lastParseError =
            error instanceof Error ? error : new Error('插件内容格式不正确');
        }
      }
    }
    return { text: null, foundContent, lastParseError };
  };

  const jsonResult = await fetchCandidates(
    jsonCandidates,
    true,
    MAX_REPO_FETCH_ATTEMPTS,
  );
  if (jsonResult.text !== null) {
    return { kind: 'source', text: jsonResult.text, source: parsed.source };
  }

  let jsCandidates: string[] = [];
  if (dir && dir.toLowerCase().endsWith('.js')) {
    jsCandidates = [dir];
  } else {
    const picked = pickJsCandidates(repoPaths, dir);
    if (picked.length === 1) {
      jsCandidates = [picked[0]];
    } else if (picked.length > 1) {
      const rawRef = refs[0] ?? 'main';
      const candidates: PluginSourceCandidate[] = picked.map(filePath => {
        const decodedPath = decodeSegment(filePath);
        const fileName = decodedPath.split('/').pop() ?? decodedPath;
        return {
          path: decodedPath,
          name: fileName.replace(/\.js$/i, ''),
          url: rawManifestUrl(host, owner, repo, rawRef, filePath),
          source: `${parsed.source} · ${fileName}`,
        };
      });
      return { kind: 'candidates', candidates, source: parsed.source };
    } else if (repoPaths.length === 0) {
      jsCandidates = dir
        ? [`${dir}/plugin.js`, `${dir}/index.js`]
        : ['plugin.js', 'index.js'];
    }
  }

  if (jsCandidates.length > 0) {
    const jsResult = await fetchCandidates(
      jsCandidates,
      false,
      MAX_JS_FETCH_ATTEMPTS,
    );
    if (jsResult.text !== null) {
      return { kind: 'source', text: jsResult.text, source: parsed.source };
    }
  }

  if (jsonResult.foundContent) {
    throw new Error(
      `仓库中找到了 JSON，但不是有效的予音插件清单${
        jsonResult.lastParseError
          ? `：${jsonResult.lastParseError.message}`
          : ''
      }`,
    );
  }
  throw new Error(
    '未在仓库中找到予音插件清单或原生音源脚本，请确认仓库或目录内包含 .js / plugin.json 文件',
  );
}

export async function resolvePluginSource(
  input: string,
  fetchImpl: PluginSourceFetch = defaultSourceFetch,
): Promise<PluginSourceResolution> {
  const parsed = parsePluginSourceLink(input);
  if (parsed.kind === 'direct') {
    const result = await fetchDirect(parsed.url, parsed.source, fetchImpl);
    // 订阅清单（plugins.json）不是脚本：展开成候选音源让用户挑选
    const manifest = parseSubscriptionManifest(result.text, parsed.source);
    if (manifest && manifest.kind === 'candidates') {
      return manifest;
    }
    return { kind: 'source', text: result.text, source: result.source };
  }
  return fetchFromRepo(parsed, fetchImpl);
}

export async function fetchPluginSource(
  input: string,
  fetchImpl: PluginSourceFetch = defaultSourceFetch,
): Promise<PluginSourceResult> {
  const result = await resolvePluginSource(input, fetchImpl);
  if (result.kind === 'candidates') {
    throw new Error(
      `该仓库或目录包含多个音源脚本（共 ${result.candidates.length} 个），请选择要导入的音源`,
    );
  }
  return { text: result.text, source: result.source };
}
