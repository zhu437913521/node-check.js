# node-check.js
const DEFAULT_ARGS = {
  check_ip: true,
  check_ai: true,
  check_stream: true,
};

let args = DEFAULT_ARGS;
try {
  if (typeof $argument === 'string' && $argument.trim()) {
    args = { ...DEFAULT_ARGS, ...JSON.parse($argument) };
  }
} catch (_) {}

const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

const BLOCKED_AI_REGIONS = new Set(['CN', 'HK', 'MO', 'RU', 'BY', 'IR', 'KP', 'SY', 'CU']);

function httpGet(url, headers = {}) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ error: 'timeout', status: 0, data: '' }), 5000);
    $httpClient.get(
      { url, headers: { 'User-Agent': UA, ...headers } },
      (error, response, data) => {
        clearTimeout(timer);
        resolve({
          error,
          status: response ? response.status || response.statusCode || 0 : 0,
          data: data || '',
        });
      }
    );
  });
}

async function checkIP() {
  const res = await httpGet('http://ip-api.com/json/?lang=zh-CN');
  if (res.error || !res.data) return { ok: false, text: 'IP: 获取失败' };
  try {
    const info = JSON.parse(res.data);
    const loc = [info.countryCode || info.country, info.city].filter(Boolean).join('·');
    return {
      ok: true,
      ip: info.query,
      title: `${info.query} (${loc})`,
      isp: info.as ? info.as.split(' ')[0] : info.isp || '',
    };
  } catch (_) {
    return { ok: false, text: 'IP: 解析失败' };
  }
}

async function checkChatGPT() {
  const res = await httpGet('https://chatgpt.com/cdn-cgi/trace');
  if (!res.data) return 'GPT ❌';
  const match = res.data.match(/loc=([A-Z]{2})/);
  const loc = match ? match[1] : '';
  if (!loc) return 'GPT ⚠️';
  return BLOCKED_AI_REGIONS.has(loc) ? `GPT ❌(${loc})` : `GPT ✅(${loc})`;
}

async function checkClaude() {
  const res = await httpGet('https://claude.ai/cdn-cgi/trace');
  if (!res.data) return 'Claude ❌';
  const match = res.data.match(/loc=([A-Z]{2})/);
  const loc = match ? match[1] : '';
  if (!loc) return 'Claude ⚠️';
  return BLOCKED_AI_REGIONS.has(loc) ? `Claude ❌(${loc})` : `Claude ✅(${loc})`;
}

async function checkGemini() {
  const res = await httpGet('https://gemini.google.com/app');
  if (res.status === 0) return 'Gemini ❌';
  if (res.data.includes('45631641,null,true')) return 'Gemini ✅';
  if (res.status === 200) return 'Gemini ⚠️';
  return 'Gemini ❌';
}

async function checkNetflix() {
  const [full, original] = await Promise.all([
    httpGet('https://www.netflix.com/title/70143836'),
    httpGet('https://www.netflix.com/title/81280792'),
  ]);
  if (full.status === 200) return 'NF ✅全解';
  if (original.status === 200) return 'NF ⭕自制';
  return 'NF ❌';
}

async function checkYouTube() {
  const res = await httpGet('https://www.youtube.com/premium', { 'Accept-Language': 'en-US' });
  if (res.status !== 200 || !res.data) return 'YT ❌';
  if (res.data.includes('Premium is not available in your country')) return 'YT ❌';
  const match = res.data.match(/"countryCode":"([A-Z]{2})"/);
  return match ? `YT ✅(${match[1]})` : 'YT ✅';
}

(async () => {
  const tasks = [];
  const keys = [];

  if (args.check_ip) {
    keys.push('ip');
    tasks.push(checkIP());
  }
  if (args.check_ai) {
    keys.push('gpt', 'claude', 'gemini');
    tasks.push(checkChatGPT(), checkClaude(), checkGemini());
  }
  if (args.check_stream) {
    keys.push('nf', 'yt');
    tasks.push(checkNetflix(), checkYouTube());
  }

  const results = await Promise.all(tasks);
  const map = {};
  keys.forEach((k, i) => {
    map[k] = results[i];
  });

  const lines = [];
  let title = '节点体检完成';
  let url = undefined;

  if (args.check_ip && map.ip) {
    if (map.ip.ok) {
      title = map.ip.title;
      if (map.ip.isp) lines.push(`ASN: ${map.ip.isp}`);
      url = `https://ipinfo.io/${map.ip.ip}`;
    } else {
      lines.push(map.ip.text);
    }
  }

  if (args.check_ai) {
    lines.push(`AI: ${[map.gpt, map.claude, map.gemini].join(' | ')}`);
  }

  if (args.check_stream) {
    lines.push(`流媒体: ${[map.nf, map.yt].join(' | ')}`);
  }

  const content = lines.join('\n') || '未启用任何检测项';
  const hasFail = content.includes('❌');
  const allFail = !content.includes('✅') && !content.includes('⭕');

  $done({
    title,
    content,
    icon: allFail ? 'xmark.shield.fill' : hasFail ? 'exclamationmark.shield.fill' : 'checkmark.shield.fill',
    backgroundColor: allFail ? '#E5484D' : hasFail ? '#F59E0B' : '#2B9A66',
    url,
  });
})();
