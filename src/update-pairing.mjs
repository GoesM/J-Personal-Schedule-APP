export function cloudAddress(value) {
  let url;
  try { url = new URL(String(value).trim()); } catch {}
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
    throw Error('请输入完整的 HTTPS 服务地址');
  return url.href.replace(/\/+$/, '');
}

export function pairingFields(urlText, codeText, previous = {}) {
  const url = cloudAddress(urlText);
  const code = String(codeText || '').trim();
  // Native storage reuses the credential only for the same normalized address.
  if (!code && previous.mode === 'cloud' && url === cloudAddress(previous.url)) return { url, code: '' };
  if (!code) throw Error('请输入此服务的设备授权码');
  if (!/^js1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(code)) throw Error('请粘贴以 js1. 开头的完整设备授权码');
  return { url, code };
}

export function pastedPair(value) {
  const lines = String(value).trim().split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (lines.length !== 2) return null;
  try { return pairingFields(lines[0], lines[1]); } catch { return null; }
}
