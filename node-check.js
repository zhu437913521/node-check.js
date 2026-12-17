const DEFAULT_ARGS = {
  check_ip: true,
  check_ai: true,
  check_stream: true,
};

let args = DEFAULT_ARGS;
try {
  if (typeof $argument === 'string' && $argument.trim()) {
    args = Object.assign({}, DEFAULT_ARGS, JSON.parse($argument));
  }
} catch (_) {}

const MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const BLOCKED_AI_REGIONS = new Set(['CN', 'HK', 'MO', 'RU', 'BY', 'IR', 'KP', 'SY', 'CU']);

function httpGet(url, headers) {
  return new Promise(function (resolve) {
    $httpClient.get(
      {
        url: url,
        timeout: 10,
        headers: Object.assign({ 'User-Agent': MOBILE_UA }, headers || {}),
      },
      function (error, response, data) {
        resolve({
          error: error ? String(error) : '',
          status: response ? response.status || response.statusCode || 0 : 0,
          headers: response && response.headers ? response.headers : {},
          data: typeof data === 'string' ? data : '',
        });
      }
    );
  });
}

async function checkIP() {
  const res = await httpGet('https://ipwho.is/?lang=zh-CN');
  if (!res.error && res.data) {
    try {
      const info = JSON.parse(res.data);
      if (info.ip && info.success !== false) {
        const loc = [info.country_code || info.country, info.city].filter(Boolean).join('·');
        const asn = info.connection && info.connection.asn ? 'AS' + info.connection.asn : '';
        return { ok: true, ip: info.ip, title: info.ip + ' (' + loc + ')', isp: asn };
      }
    } catch (_) {}
  }

  const fb = await httpGet('https://ipinfo.io/json');
  if (!fb.error && fb.data) {
    try {
      const info = JSON.parse(fb.data);
      if (info.ip) {
        const loc = [info.country, info.city].filter(Boolean).join('·');
        const asn = info.org ? info.org.split(' ')[0] : '';
        return { ok: true, ip: info.ip, title: info.ip + ' (' + loc + ')', isp: asn };
      }
    } catch (_) {}
  }

  return { ok: false, text: 'IP: 获取失败' + (res.error ? ' (' + res.error + ')' : '') };
}

async function checkChatGPT() {
  const res = await httpGet('https://chatgpt.com/cdn-cgi/trace');
  if (!res.data) return 'GPT ❌';
  const match = res.data.match(/loc=([A-Z]{2})/);
  const loc = match ? match[1] : '';
  if (!loc) return 'GPT ⚠️';
  return BLOCKED_AI_REGIONS.has(loc) ? 'GPT ❌(' + loc + ')' : 'GPT ✅(' + loc + ')';
}

async function checkClaude() {
  const res = await httpGet('https://claude.ai/cdn-cgi/trace');
  if (!res.data) return 'Claude ❌';
  const match = res.data.match(/loc=([A-Z]{2})/);
  const loc = match ? match[1] : '';
  if (!loc) return 'Claude ⚠️';
  return BLOCKED_AI_REGIONS.has(loc) ? 'Claude ❌(' + loc + ')' : 'Claude ✅(' + loc + ')';
}

async function checkGemini() {
  const res = await httpGet('https://gemini.google.com/app', {
    'User-Agent': DESKTOP_UA,
    'Accept-Language': 'en-US,en;q=0.9',
  });
  if (res.status === 0 || !res.data) return 'Gemini ❌';
  if (
    res.data.indexOf('not available in your country') !== -1 ||
    res.data.indexOf('supported countries') !== -1 ||
    res.data.indexOf('gemini.google.com/faq') !== -1
  ) {
    return 'Gemini ❌';
  }
  const regionMatch = res.data.match(/,2,1,200,"([A-Z]{3})"/);
  if (res.data.indexOf('45631641,null,true') !== -1) {
    return regionMatch ? 'Gemini ✅(' + regionMatch[1] + ')' : 'Gemini ✅';
  }
  if (res.status === 200 && res.data.indexOf('WIZ_global_data') !== -1) {
    return 'Gemini ✅';
  }
  return 'Gemini ⚠️';
}

async function checkNetflix() {
  const full = await httpGet('https://www.netflix.com/title/70143836', { 'User-Agent': DESKTOP_UA });
  if (full.status === 200) return 'NF ✅全解';
  const original = await httpGet('https://www.netflix.com/title/81280792', { 'User-Agent': DESKTOP_UA });
  if (original.status === 200) return 'NF ⭕自制';
  return 'NF ❌';
}

async function checkYouTube() {
  const res = await httpGet('https://www.youtube.com/premium', {
    'User-Agent': DESKTOP_UA,
    'Accept-Language': 'en-US,en;q=0.9',
    Cookie: 'CONSENT=YES+cb.20210328-17-p0.en+FX+100; PREF=f4=4000000&hl=en',
  });
  if (res.status !== 200 || !res.data) return 'YT ❌';
  if (
    res.data.indexOf('Premium is not available in your country') !== -1 ||
    res.data.indexOf('YouTube Premium is not available') !== -1
  ) {
    return 'YT ❌(锁区)';
  }
  const m =
    res.data.match(/"countryCode":"([A-Z]{2})"/) ||
    res.data.match(/"INNERTUBE_CONTEXT_GL":"([A-Z]{2})"/);
  return m ? 'YT ✅(' + m[1] + ')' : 'YT ✅';
}

(async function () {
  const lines = [];
  let title = '节点体检完成';
  let url = undefined;

  const jobs = [
    args.check_ip ? checkIP() : Promise.resolve(null),
    args.check_ai ? checkChatGPT() : Promise.resolve(null),
    args.check_ai ? checkClaude() : Promise.resolve(null),
    args.check_ai ? checkGemini() : Promise.resolve(null),
    args.check_stream ? checkNetflix() : Promise.resolve(null),
    args.check_stream ? checkYouTube() : Promise.resolve(null),
  ];

  const results = await Promise.all(jobs);
  const ip = results[0];
  const gpt = results[1];
  const claude = results[2];
  const gemini = results[3];
  const nf = results[4];
  const yt = results[5];

  if (args.check_ip && ip) {
    if (ip.ok) {
      title = ip.title;
      if (ip.isp) lines.push('ASN: ' + ip.isp);
      url = 'https://ipinfo.io/' + ip.ip;
    } else {
      lines.push(ip.text);
    }
  }

  if (args.check_ai) {
    lines.push('AI: ' + [gpt, claude, gemini].join(' | '));
  }

  if (args.check_stream) {
    lines.push('流媒体: ' + [nf, yt].join(' | '));
  }

  const content = lines.join('\n') || '未启用任何检测项';
  const hasFail = content.indexOf('❌') !== -1;
  const allFail = content.indexOf('✅') === -1 && content.indexOf('⭕') === -1;

  $done({
    title: title,
    content: content,
    icon: allFail ? 'xmark.shield.fill' : hasFail ? 'exclamationmark.shield.fill' : 'checkmark.shield.fill',
    backgroundColor: allFail ? '#E5484D' : hasFail ? '#F59E0B' : '#2B9A66',
    url: url,
  });
})();
