import {
  fetchPluginSource,
  parsePluginSourceLink,
  parseSubscriptionManifest,
  resolvePluginSource,
  type PluginSourceFetch,
} from '../src/core/plugins/pluginSource';

function manifestText(id = 'demo-src'): string {
  return JSON.stringify({
    id,
    name: 'Demo Source',
    version: '1.0.0',
    capabilities: ['search'],
    search: {
      url: 'https://api.example.test/search?q={{encodedKeyword}}',
      listPath: 'data.list',
      map: { id: 'id', title: 'name' },
    },
  });
}

function createFetch(
  routes: Record<string, { status?: number; body?: unknown; text?: string }>,
): PluginSourceFetch {
  return async input => {
    const route = routes[input];
    if (!route) {
      return {
        ok: false,
        status: 404,
        text: async () => '',
        json: async () => ({}),
      };
    }
    const status = route.status ?? 200;
    return {
      ok: status < 400,
      status,
      text: async () =>
        route.text !== undefined
          ? route.text
          : JSON.stringify(route.body ?? {}),
      json: async () => route.body ?? {},
    };
  };
}

describe('plugin source links', () => {
  it('parses github and gitee links with or without protocol', () => {
    const github = parsePluginSourceLink('github.com/owner/yuune-src');
    expect(github).toMatchObject({
      kind: 'repo',
      host: 'github',
      owner: 'owner',
      repo: 'yuune-src',
      source: 'GitHub · owner/yuune-src',
    });

    const gitee = parsePluginSourceLink(
      'https://gitee.com/owner/repo.git/tree/dev/sources',
    );
    expect(gitee).toMatchObject({
      kind: 'repo',
      host: 'gitee',
      owner: 'owner',
      repo: 'repo',
      ref: 'dev',
      path: 'sources',
      source: 'Gitee · owner/repo',
    });
  });

  it('fetches a direct network link', async () => {
    const url = 'https://example.test/plugin.json';
    const fetchImpl = createFetch({ [url]: { text: manifestText('direct') } });
    const result = await fetchPluginSource(url, fetchImpl);
    expect(result.source).toBe('网络链接');
    expect(JSON.parse(result.text).id).toBe('direct');
  });

  it('converts github and gitee blob links to raw links', async () => {
    const githubRaw =
      'https://raw.githubusercontent.com/owner/repo/main/config/plugin.json';
    const giteeRaw = 'https://gitee.com/owner/repo/raw/dev/config/plugin.json';
    const fetchImpl = createFetch({
      [githubRaw]: { text: manifestText('gh-blob') },
      [giteeRaw]: { text: manifestText('gitee-blob') },
    });
    const github = await fetchPluginSource(
      'https://github.com/owner/repo/blob/main/config/plugin.json',
      fetchImpl,
    );
    expect(github.source).toBe('GitHub · owner/repo');
    expect(JSON.parse(github.text).id).toBe('gh-blob');

    const gitee = await fetchPluginSource(
      'https://gitee.com/owner/repo/blob/dev/config/plugin.json',
      fetchImpl,
    );
    expect(gitee.source).toBe('Gitee · owner/repo');
    expect(JSON.parse(gitee.text).id).toBe('gitee-blob');
  });

  it('fetches MusicFree js plugins from blob links and single-source repos', async () => {
    const script = "module.exports = { platform: 'Test', search() {} };";
    const blobRaw =
      'https://raw.githubusercontent.com/owner/mf-plugin/main/plugins/source.js';
    const repoRaw =
      'https://raw.githubusercontent.com/owner/mf-single/main/plugin.js';
    const fetchImpl = createFetch({
      [blobRaw]: { text: script },
      [repoRaw]: { text: script },
      'https://api.github.com/repos/owner/mf-single': {
        body: { default_branch: 'main' },
      },
      'https://api.github.com/repos/owner/mf-single/git/trees/main?recursive=1':
        {
          body: {
            tree: [
              { path: 'README.md', type: 'blob' },
              { path: 'webpack.config.js', type: 'blob' },
              { path: 'plugin.js', type: 'blob' },
            ],
          },
        },
    });
    const blob = await fetchPluginSource(
      'https://github.com/owner/mf-plugin/blob/main/plugins/source.js',
      fetchImpl,
    );
    expect(blob.text).toBe(script);
    expect(blob.source).toBe('GitHub · owner/mf-plugin');

    const repo = await fetchPluginSource(
      'https://github.com/owner/mf-single',
      fetchImpl,
    );
    expect(repo.text).toBe(script);
    expect(repo.source).toBe('GitHub · owner/mf-single');
  });

  it('asks for a specific file when a repo contains multiple MusicFree scripts', async () => {
    const fetchImpl = createFetch({
      'https://api.github.com/repos/owner/mf-multi': {
        body: { default_branch: 'main' },
      },
      'https://api.github.com/repos/owner/mf-multi/git/trees/main?recursive=1':
        {
          body: {
            tree: [
              { path: 'alpha.js', type: 'blob' },
              { path: 'beta.js', type: 'blob' },
            ],
          },
        },
    });
    await expect(
      fetchPluginSource('https://github.com/owner/mf-multi', fetchImpl),
    ).rejects.toThrow('包含多个音源脚本');
  });

  it('returns detected candidates for user selection when a repo has multiple sources', async () => {
    const fetchImpl = createFetch({
      'https://api.github.com/repos/owner/mf-multi': {
        body: { default_branch: 'main' },
      },
      'https://api.github.com/repos/owner/mf-multi/git/trees/main?recursive=1':
        {
          body: {
            tree: [
              { path: 'sources/alpha.js', type: 'blob' },
              { path: 'sources/beta.js', type: 'blob' },
              { path: 'sources/gamma.js', type: 'blob' },
              { path: 'sources/delta.js', type: 'blob' },
            ],
          },
        },
    });
    const result = await resolvePluginSource(
      'https://github.com/owner/mf-multi',
      fetchImpl,
    );
    expect(result.kind).toBe('candidates');
    if (result.kind === 'candidates') {
      expect(result.candidates).toHaveLength(4);
      expect(result.candidates.map(item => item.name)).toEqual([
        'alpha',
        'beta',
        'delta',
        'gamma',
      ]);
      expect(result.candidates[0]).toEqual({
        path: 'sources/alpha.js',
        name: 'alpha',
        url: 'https://raw.githubusercontent.com/owner/mf-multi/main/sources/alpha.js',
        source: 'GitHub · owner/mf-multi · alpha.js',
      });
    }
  });

  it('discovers a manifest in a github repository', async () => {
    const fetchImpl = createFetch({
      'https://api.github.com/repos/owner/yuune-src': {
        body: { default_branch: 'main' },
      },
      'https://api.github.com/repos/owner/yuune-src/git/trees/main?recursive=1':
        {
          body: {
            tree: [
              { path: 'README.md', type: 'blob' },
              { path: 'package.json', type: 'blob' },
              { path: 'plugin.json', type: 'blob' },
            ],
          },
        },
      'https://raw.githubusercontent.com/owner/yuune-src/main/plugin.json': {
        text: manifestText('github-src'),
      },
    });
    const result = await fetchPluginSource(
      'https://github.com/owner/yuune-src',
      fetchImpl,
    );
    expect(result.source).toBe('GitHub · owner/yuune-src');
    expect(JSON.parse(result.text).id).toBe('github-src');
  });

  it('skips invalid json and finds the valid manifest in a subdirectory', async () => {
    const fetchImpl = createFetch({
      'https://api.github.com/repos/owner/yuune-src': {
        body: { default_branch: 'main' },
      },
      'https://api.github.com/repos/owner/yuune-src/git/trees/main?recursive=1':
        {
          body: {
            tree: [
              { path: 'sources/package.json', type: 'blob' },
              { path: 'sources/manifest.json', type: 'blob' },
              { path: 'sources/source.json', type: 'blob' },
            ],
          },
        },
      'https://raw.githubusercontent.com/owner/yuune-src/main/sources/manifest.json':
        { text: '{"not":"a plugin"}' },
      'https://raw.githubusercontent.com/owner/yuune-src/main/sources/source.json':
        { text: manifestText('sub-src') },
    });
    const result = await fetchPluginSource(
      'https://github.com/owner/yuune-src/tree/main/sources',
      fetchImpl,
    );
    expect(JSON.parse(result.text).id).toBe('sub-src');
  });

  it('discovers a manifest in a gitee repository', async () => {
    const fetchImpl = createFetch({
      'https://gitee.com/api/v5/repos/owner/yuune-src': {
        body: { default_branch: 'master' },
      },
      'https://gitee.com/api/v5/repos/owner/yuune-src/git/trees/master?recursive=1':
        {
          body: {
            tree: [{ path: 'manifest.json', type: 'blob' }],
          },
        },
      'https://gitee.com/owner/yuune-src/raw/master/manifest.json': {
        text: manifestText('gitee-src'),
      },
    });
    const result = await fetchPluginSource(
      'https://gitee.com/owner/yuune-src',
      fetchImpl,
    );
    expect(result.source).toBe('Gitee · owner/yuune-src');
    expect(JSON.parse(result.text).id).toBe('gitee-src');
  });

  it('reports clear errors for failed downloads and empty repositories', async () => {
    const fetchImpl = createFetch({});
    await expect(
      fetchPluginSource('https://example.test/missing.json', fetchImpl),
    ).rejects.toThrow('下载插件失败（404）');
    await expect(
      fetchPluginSource('https://github.com/owner/empty', fetchImpl),
    ).rejects.toThrow('未在仓库中找到予音插件清单');
  });

  it('rejects html pages pasted as direct plugin links', async () => {
    const fetchImpl = createFetch({
      'https://example.test/repo-page': {
        text: '<!DOCTYPE html><html><body>repo page</body></html>',
      },
    });
    await expect(
      fetchPluginSource('https://example.test/repo-page', fetchImpl),
    ).rejects.toThrow('返回的是网页而非插件文件');
  });

describe('MusicFree 订阅清单', () => {
  const manifest = JSON.stringify({
    desc: '此链接为 MusicFree 插件',
    plugins: [
      {
        name: 'QQ音乐 (稳定版)',
        url: 'https://cdn.jsdelivr.net/gh/lukaizj/musicfree-plugins@main/qq.js',
        version: '1.1.0',
      },
      {
        name: '网易云音乐 (稳定版)',
        url: 'https://cdn.jsdelivr.net/gh/lukaizj/musicfree-plugins@main/netease.js',
        version: '1.1.0',
      },
      { name: '坏条目', url: 'ftp://not-http/x.js' },
    ],
  });

  it('粘贴 plugins.json 订阅链接时展开为候选音源列表', async () => {
    const fetchImpl = createFetch({
      'https://cdn.jsdelivr.net/gh/lukaizj/musicfree-plugins@main/plugins.json': {
        text: manifest,
      },
    });
    const resolution = await resolvePluginSource(
      'https://cdn.jsdelivr.net/gh/lukaizj/musicfree-plugins@main/plugins.json',
      fetchImpl,
    );
    expect(resolution.kind).toBe('candidates');
    if (resolution.kind !== 'candidates') {
      return;
    }
    expect(resolution.candidates.map(item => item.name)).toEqual([
      'QQ音乐 (稳定版)',
      '网易云音乐 (稳定版)',
    ]);
    expect(resolution.candidates[0].url).toContain('qq.js');
    expect(resolution.candidates[0].source).toContain('QQ音乐');
  });

  it('非订阅清单的 JSON 插件脚本仍按脚本内容安装', async () => {
    const fetchImpl = createFetch({
      'https://example.test/plain.json': { text: manifestText() },
    });
    const result = await fetchPluginSource('https://example.test/plain.json', fetchImpl);
    expect(result.text).toBe(manifestText());
  });

  it('parseSubscriptionManifest 对脚本内容 / 非清单 JSON 返回 null', () => {
    expect(parseSubscriptionManifest(manifestText(), '订阅')).toBeNull();
    expect(parseSubscriptionManifest('{ "foo": 1 }', '订阅')).toBeNull();
    expect(parseSubscriptionManifest('module.exports = {};', '订阅')).toBeNull();
  });
});

});
