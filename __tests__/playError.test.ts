import { friendlyPlayError } from '../src/core/player/playError';

describe('播放失败友好提示', () => {
  it('把常见原生错误码翻译成中文', () => {
    expect(
      friendlyPlayError(
        'ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED · UnrecognizedInputFormatException',
      ),
    ).toBe('音频格式不支持');
    expect(friendlyPlayError('ERROR_CODE_DECODING_FAILED')).toBe('音频解码失败');
    expect(friendlyPlayError('ERROR_CODE_IO_FILE_NOT_FOUND')).toBe(
      '音频文件不存在或已移动',
    );
    expect(friendlyPlayError('HTTP 503')).toBe('音源服务器暂时异常');
    expect(friendlyPlayError('HTTP 404 · not found')).toBe(
      '音频地址不可用或已失效',
    );
    expect(friendlyPlayError('DNS 解析失败(host)')).toBe('网络连接失败');
    expect(friendlyPlayError('连接/读取超时')).toBe('连接超时');
  });

  it('风控码不误译成普通地址失效，未知原因截断避免界面溢出', () => {
    expect(friendlyPlayError('HTTP 412 · PRECONDITION FAILED')).not.toBe(
      '音频地址不可用或已失效',
    );
    expect(friendlyPlayError('HTTP 429 · Too Many Requests')).not.toBe(
      '音频地址不可用或已失效',
    );
    expect(friendlyPlayError('x'.repeat(200)).length).toBe(40);
    expect(friendlyPlayError('')).toBe('播放失败，请检查网络或音源');
  });
});
