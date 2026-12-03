import { BlockList, isIP } from 'node:net';
import type { Request } from 'express';
import { ServiceError } from './providers.js';
// Official Cloudflare proxy ranges: https://www.cloudflare.com/ips/ (checked 2026-12-03).
const cloudflare = new BlockList();
cloudflare.addSubnet('173.245.48.0', 20, 'ipv4');
cloudflare.addSubnet('103.21.244.0', 22, 'ipv4');
cloudflare.addSubnet('103.22.200.0', 22, 'ipv4');
cloudflare.addSubnet('103.31.4.0', 22, 'ipv4');
cloudflare.addSubnet('141.101.64.0', 18, 'ipv4');
cloudflare.addSubnet('108.162.192.0', 18, 'ipv4');
cloudflare.addSubnet('190.93.240.0', 20, 'ipv4');
cloudflare.addSubnet('188.114.96.0', 20, 'ipv4');
cloudflare.addSubnet('197.234.240.0', 22, 'ipv4');
cloudflare.addSubnet('198.41.128.0', 17, 'ipv4');
cloudflare.addSubnet('162.158.0.0', 15, 'ipv4');
cloudflare.addSubnet('104.16.0.0', 13, 'ipv4');
cloudflare.addSubnet('104.24.0.0', 14, 'ipv4');
cloudflare.addSubnet('172.64.0.0', 13, 'ipv4');
cloudflare.addSubnet('131.0.72.0', 22, 'ipv4');
cloudflare.addSubnet('2400:cb00::', 32, 'ipv6');
cloudflare.addSubnet('2606:4700::', 32, 'ipv6');
cloudflare.addSubnet('2803:f800::', 32, 'ipv6');
cloudflare.addSubnet('2405:b500::', 32, 'ipv6');
cloudflare.addSubnet('2405:8100::', 32, 'ipv6');
cloudflare.addSubnet('2a06:98c0::', 29, 'ipv6');
cloudflare.addSubnet('2c0f:f248::', 32, 'ipv6');
function normalize(ip: string) {
  if (ip.startsWith('::ffff:') && isIP(ip.slice(7)) === 4) return ip.slice(7);
  if (isIP(ip) === 6) return new URL(`http://[${ip}]/`).hostname.slice(1, -1);
  return ip;
}
export function clientIP(req: Request) {
  const header = req.headers['x-vercel-forwarded-for'];
  let ip = process.env.VERCEL ? (typeof header === 'string' ? header.split(',')[0].trim() : '') : (req.socket.remoteAddress || '');
  if (!isIP(ip)) throw new ServiceError('无法确认访问来源，请稍后重试。', 'INVALID_CLIENT_IP', 503);
  ip = normalize(ip);
  const cf = req.headers['cf-connecting-ip'];
  // Only trust CF's original client header when Vercel confirms the peer is a CF proxy.
  if (process.env.VERCEL && cloudflare.check(ip, isIP(ip) === 4 ? 'ipv4' : 'ipv6') && typeof cf === 'string' && isIP(cf)) return normalize(cf);
  return ip;
}
