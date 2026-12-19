/** 示例插件模板：仅演示清单结构，不指向任何真实音源，请替换接口后使用。 */
export const EXAMPLE_PLUGIN_JSON = JSON.stringify(
  {
    id: 'example-source',
    name: '示例音源（模板）',
    version: '0.1.0',
    author: 'Yuune',
    description:
      '声明式插件模板：搜索 / 解析 / 歌词均通过 HTTP 请求模板与字段映射完成，宿主不执行任意脚本。请将 url 与 map 替换为你的音源接口。',
    capabilities: ['search', 'resolve', 'lyrics'],
    search: {
      url: 'https://api.example.com/search?q={{encodedKeyword}}',
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      listPath: 'data.list',
      map: {
        id: 'id',
        title: 'name',
        artist: 'artists',
        album: 'album',
        cover: 'pic',
        duration: 'duration',
        url: 'playUrl',
      },
    },
    resolve: {
      url: 'https://api.example.com/resolve?id={{id}}',
      method: 'GET',
      map: {
        url: 'data.url',
        cover: 'data.cover',
      },
    },
    lyrics: {
      url: 'https://api.example.com/lyrics?id={{id}}&title={{title}}',
      method: 'GET',
      map: {
        lrc: 'data.lrc',
      },
    },
  },
  null,
  2,
);
