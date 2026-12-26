/**
 * 把 ExoPlayer / 原生层错误描述翻译成用户看得懂的中文提示。
 *
 * 原始 reason 仍完整写入运行日志，界面只展示简洁原因；
 * 涉及风控 / 限流的文案由播放器的速率保护逻辑单独处理，不在本模块重复。
 */
const FRIENDLY_RULES: [RegExp, string][] = [
  [
    /ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED|UnrecognizedInputFormatException/i,
    '音频格式不支持',
  ],
  [/ERROR_CODE_DECODING_FAILED|ERROR_CODE_DECODER_INIT_FAILED/i, '音频解码失败'],
  [/ERROR_CODE_IO_FILE_NOT_FOUND|FileNotFoundException/i, '音频文件不存在或已移动'],
  [/ERROR_CODE_IO_NO_PERMISSION|ERROR_CODE_IO_READ/i, '无法读取音频文件'],
  [/HTTP 5\d{2}/i, '音源服务器暂时异常'],
  [/HTTP (?!41\d|429)\d{3}/i, '音频地址不可用或已失效'],
  [/DNS 解析失败|UnknownHostException/i, '网络连接失败'],
  [/连接\/读取超时|SocketTimeoutException/i, '连接超时'],
  [/无法连接服务器|ConnectException/i, '无法连接到服务器'],
  [/TLS 握手失败|SSLException/i, '安全连接失败'],
];

export function friendlyPlayError(reason: string): string {
  if (!reason) {
    return '播放失败，请检查网络或音源';
  }
  for (const [pattern, text] of FRIENDLY_RULES) {
    if (pattern.test(reason)) {
      return text;
    }
  }
  return reason.slice(0, 40);
}
