export interface BrandStyle {
  label: string;
  background: string;
  foreground: string;
  border?: string;
}

interface BrandRule extends BrandStyle {
  test: RegExp;
}

const BRAND_RULES: BrandRule[] = [
  { test: /google|谷歌/i, label: 'G', background: '#ffffff', foreground: '#1a73e8', border: 'rgba(26,115,232,.22)' },
  { test: /github/i, label: 'GH', background: '#24292f', foreground: '#ffffff' },
  { test: /microsoft|微软|outlook|azure|onedrive|xbox/i, label: 'M', background: '#0f6cbd', foreground: '#ffffff' },
  { test: /apple|icloud|苹果/i, label: 'A', background: '#14181d', foreground: '#ffffff' },
  { test: /wechat|微信|weixin/i, label: '微', background: '#07c160', foreground: '#ffffff' },
  { test: /alipay|支付宝/i, label: '支', background: '#1677ff', foreground: '#ffffff' },
  { test: /阿里云|aliyun|alibaba|淘宝|taobao/i, label: '阿', background: '#ff6a00', foreground: '#ffffff' },
  { test: /腾讯云|tencent|企业微信|qq/i, label: '腾', background: '#1a6dff', foreground: '#ffffff' },
  { test: /\baws\b|amazon|亚马逊/i, label: 'aws', background: '#232f3e', foreground: '#ff9900' },
  { test: /cloudflare/i, label: 'CF', background: '#f38020', foreground: '#ffffff' },
  { test: /notion/i, label: 'N', background: '#ffffff', foreground: '#111111', border: 'rgba(0,0,0,.16)' },
  { test: /openai|chatgpt/i, label: 'AI', background: '#0f9b7a', foreground: '#ffffff' },
  { test: /discord/i, label: 'D', background: '#5865f2', foreground: '#ffffff' },
  { test: /steam/i, label: 'S', background: '#1b2838', foreground: '#ffffff' },
  { test: /binance|币安/i, label: 'B', background: '#f0b90b', foreground: '#1b1b1b' },
  { test: /okx|欧易/i, label: 'OK', background: '#121212', foreground: '#ffffff' },
  { test: /huawei|华为/i, label: '华', background: '#c7000b', foreground: '#ffffff' },
  { test: /xiaomi|小米/i, label: '米', background: '#ff6900', foreground: '#ffffff' },
  { test: /飞书|feishu|lark/i, label: '飞', background: '#3370ff', foreground: '#ffffff' },
  { test: /钉钉|dingtalk/i, label: '钉', background: '#1677ff', foreground: '#ffffff' },
  { test: /bytedance|字节|抖音|douyin/i, label: '抖', background: '#161823', foreground: '#ffffff' },
  { test: /paypal/i, label: 'P', background: '#003087', foreground: '#ffffff' },
  { test: /twitter|^x$|x corp/i, label: 'X', background: '#0f1419', foreground: '#ffffff' },
  { test: /facebook|meta/i, label: 'f', background: '#1877f2', foreground: '#ffffff' },
  { test: /instagram/i, label: 'Ig', background: '#d62976', foreground: '#ffffff' },
  { test: /linkedin/i, label: 'in', background: '#0a66c2', foreground: '#ffffff' },
  { test: /dropbox/i, label: 'D', background: '#0061ff', foreground: '#ffffff' },
  { test: /slack/i, label: 'S', background: '#4a154b', foreground: '#ffffff' },
  { test: /1password/i, label: '1P', background: '#0a84ff', foreground: '#ffffff' },
  { test: /bitwarden/i, label: 'BW', background: '#175ddc', foreground: '#ffffff' },
  { test: /gitlab/i, label: 'GL', background: '#fc6d26', foreground: '#ffffff' },
  { test: /vercel/i, label: 'V', background: '#111111', foreground: '#ffffff' },
  { test: /figma/i, label: 'F', background: '#a259ff', foreground: '#ffffff' },
  { test: /spotify/i, label: 'S', background: '#1db954', foreground: '#06251a' },
  { test: /netflix/i, label: 'N', background: '#e50914', foreground: '#ffffff' },
  { test: /npm/i, label: 'npm', background: '#cb3837', foreground: '#ffffff' },
  { test: /docker/i, label: 'D', background: '#2496ed', foreground: '#ffffff' },
  { test: /digitalocean/i, label: 'DO', background: '#0080ff', foreground: '#ffffff' },
  { test: /namecheap/i, label: 'NC', background: '#de3723', foreground: '#ffffff' },
  { test: /proton/i, label: 'P', background: '#6d4aff', foreground: '#ffffff' },
  { test: /reddit/i, label: 'R', background: '#ff4500', foreground: '#ffffff' },
  { test: /twitch/i, label: 'T', background: '#9146ff', foreground: '#ffffff' },
  { test: /epic/i, label: 'E', background: '#2a2a2a', foreground: '#ffffff' },
  { test: /ubisoft/i, label: 'U', background: '#0070ff', foreground: '#ffffff' },
];

const FALLBACK_HUES = [162, 198, 232, 265, 302, 340, 24, 44, 128, 184];

function hashString(value: string): number {
  let hash = 5381;
  for (let i = 0; i < value.length; i += 1) {
    hash = ((hash << 5) + hash + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function getBrand(issuer: string, account = ''): BrandStyle {
  const source = issuer.trim() || account.trim() || 'TOTP';
  for (const rule of BRAND_RULES) {
    if (rule.test.test(source)) {
      return {
        label: rule.label,
        background: rule.background,
        foreground: rule.foreground,
        border: rule.border,
      };
    }
  }
  const hash = hashString(source.toLowerCase());
  const hue = FALLBACK_HUES[hash % FALLBACK_HUES.length];
  const firstChar = Array.from(source.replace(/^the\s+/i, ''))[0] || '?';
  const label = /[a-z]/i.test(firstChar) ? firstChar.toUpperCase() : firstChar;
  return {
    label,
    background: `linear-gradient(145deg, hsl(${hue} 56% 44%), hsl(${(hue + 24) % 360} 58% 32%))`,
    foreground: '#ffffff',
  };
}
