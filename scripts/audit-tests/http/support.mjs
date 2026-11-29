import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
export const secrets=new Set();
export const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export function redact(value){let s=String(value);for(const secret of secrets)if(secret)s=s.split(secret).join('[redacted]');return s.replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g,'[jwt]').replace(/postgres(?:ql)?:\/\/[^\s]+/g,'[local-db]').replace(/[a-f0-9]{40,128}/gi,'[token-or-hash]').slice(-5000);}
export function localURL(value){const u=new URL(value);assert(['127.0.0.1','localhost','[::1]'].includes(u.hostname),'Non-loopback URL rejected');assert(['http:','postgres:','postgresql:'].includes(u.protocol),'Unexpected URL scheme');return u;}
export async function waitFor(fn,label,attempts=50){for(let i=0;i<attempts;i++){const value=await fn();if(value)return value;await new Promise(r=>setTimeout(r,200));}throw new Error(`Timed out: ${label}`);}

