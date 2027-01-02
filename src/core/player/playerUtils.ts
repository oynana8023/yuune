export const MAX_PERSISTED_QUEUE = 200;
/**
 * 只预解析「当前曲目 + 往后 N 首」的窗口，其余曲目在切到时再解析。
 * 之前一次播放会把整个歌单（实测 122 首）全部解析，瞬间发出上百个 playurl 请求，
 * B站随即返回 HTTP 412 风控，之后搜索和解析全部失败——这是「所有歌都播不了」的根因。
 */
export const PREPARE_WINDOW = 3;
/** 点歌出声后再开始后台预解析，避免和首响抢同一串行请求队列。 */
export const PREFETCH_INITIAL_DELAY_MS = 750;
/** 每预解析并追加一首后的间隔，保证用户随时点歌/搜索都能快速插队。 */
export const PREFETCH_PACE_MS = 500;
/** 音源风控 / 限流类错误：命中后停止继续预解析与换源，避免继续撞墙放大风控。 */
export const PLAY_RISK_ERROR_RE =
  /风控|冷却|\(41[0-9]\)|\(429\)|CIRCUIT|Rate.?Limit|暂时繁忙|受限/i;
/** 本地音频容器不被 ExoPlayer 识别（APE / WMA / 加密封装 / 损坏文件等）。 */
export const LOCAL_UNSUPPORTED_RE =
  /ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED|UnrecognizedInputFormatException/i;

export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/** 随机播放时挑下一首，尽量避开当前曲目。 */
export function pickShuffleIndex(length: number, current: number): number {
  if (length <= 1) {
    return current;
  }
  let candidate = current;
  for (let attempt = 0; attempt < 8 && candidate === current; attempt++) {
    candidate = Math.floor(Math.random() * length);
  }
  return candidate === current ? (current + 1) % length : candidate;
}

