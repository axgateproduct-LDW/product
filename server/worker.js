// 부품 재고 관리 — 로그인·저장 서버 (Cloudflare Worker)
//
// 필요한 설정 (Cloudflare 대시보드 → Worker → Settings → Variables and Secrets)
//   GITHUB_TOKEN     (Secret)  비공개 데이터 저장소의 Contents 읽기·쓰기 권한이 있는 깃허브 토큰
//   SESSION_SECRET   (Secret)  로그인 증표 서명용 무작위 문자열 (40자 이상)
//   DATA_REPO        (Text)    예: axgateproduct-LDW/product-data
//   DATA_BRANCH      (Text)    선택, 기본 main
//   DATA_PATH        (Text)    선택, 기본 data.json
//   ALLOWED_ORIGINS  (Text)    예: https://axgateproduct-ldw.github.io  (쉼표로 여러 개)

const PW_IT = 100000;                 // Cloudflare Workers의 PBKDF2 최대 반복 횟수
const LOGIN_DAYS = 7;                 // 로그인 유지 기간
const enc = new TextEncoder(), dec = new TextDecoder();

class HttpError extends Error { constructor(msg, status) { super(msg); this.status = status; } }
const fail = (msg, status = 400) => { throw new HttpError(msg, status); };

/* ---------- base64 ---------- */
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = t => Uint8Array.from(atob(String(t).replace(/\s/g, '')), c => c.charCodeAt(0));
const b64url = u8 => b64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = t => unb64(t.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((t.length + 3) % 4));

/* ---------- 비밀번호 ---------- */
async function pwHash(pw, salt, it) {
  const k = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return b64(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: it }, k, 256)));
}
async function pwCheck(u, pw) {
  if (!u.pw) return pw === '0000';
  try { return eqStr(await pwHash(pw, unb64(u.pw.s), Math.min(u.pw.i || PW_IT, PW_IT)), u.pw.h); } catch (e) { return false; }
}
function eqStr(a, b) { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }
const pwProblems = pw => [[pw.length >= 7, '7자 이상'], [/[A-Z]/.test(pw), '영문 대문자'], [/[a-z]/.test(pw), '영문 소문자'], [/[^A-Za-z0-9]/.test(pw), '특수문자']].filter(r => !r[0]).map(r => r[1]);

/* ---------- 로그인 증표 ---------- */
async function hmacKey(env) {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 20) fail('서버 설정 오류: SESSION_SECRET이 없습니다', 500);
  return crypto.subtle.importKey('raw', enc.encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
async function sign(env, payload) {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(env), enc.encode(body)));
  return body + '.' + b64url(sig);
}
async function auth(req, env) {
  const h = req.headers.get('Authorization') || '';
  const t = h.startsWith('Bearer ') ? h.slice(7) : '';
  const [body, sig] = t.split('.');
  if (!body || !sig) return null;
  let ok = false;
  try { ok = await crypto.subtle.verify('HMAC', await hmacKey(env), unb64url(sig), enc.encode(body)); } catch (e) { return null; }
  if (!ok) return null;
  const p = JSON.parse(dec.decode(unb64url(body)));
  return p.exp > Date.now() ? p : null;
}
async function issue(env, u, mc) {
  const exp = Date.now() + (mc ? 15 * 60e3 : LOGIN_DAYS * 864e5);
  return { token: await sign(env, { id: u.id, mc, exp }), exp, mustChange: mc, user: { id: u.id, name: u.name || u.id, role: u.role } };
}

/* ---------- 깃허브 ---------- */
function repoCfg(env) {
  const repo = env.DATA_REPO || fail('서버 설정 오류: DATA_REPO가 없습니다', 500);
  if (!env.GITHUB_TOKEN) fail('서버 설정 오류: GITHUB_TOKEN이 없습니다', 500);
  const path = (env.DATA_PATH || 'data.json').split('/').map(encodeURIComponent).join('/');
  return { url: `https://api.github.com/repos/${repo}/contents/${path}`, blob: `https://api.github.com/repos/${repo}/git/blobs/`, branch: env.DATA_BRANCH || 'main' };
}
const ghHead = env => ({ Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + env.GITHUB_TOKEN, 'User-Agent': 'parts-inventory-worker', 'X-GitHub-Api-Version': '2022-11-28' });
async function ghFail(r, what) {
  let m = ''; try { m = (await r.json()).message || ''; } catch (e) { }
  if (r.status === 401) fail('서버의 깃허브 토큰이 올바르지 않거나 만료됐습니다', 502);
  if (r.status === 403) fail('서버의 깃허브 토큰 권한이 부족합니다', 502);
  fail(`깃허브 ${what} 실패 (${r.status}) ${m}`, 502);
}
const EMPTY = () => ({ orders: {}, uses: {}, config: {}, users: [{ id: 'admin', name: '관리자', role: 'admin' }] });
async function ghGet(env) {
  const c = repoCfg(env);
  const r = await fetch(`${c.url}?ref=${encodeURIComponent(c.branch)}`, { headers: ghHead(env), cf: { cacheTtl: 0 } });
  if (r.status === 404) return { D: EMPTY(), sha: null };
  if (!r.ok) await ghFail(r, '읽기');
  const j = await r.json();
  let b = j.content;
  if (!b) { const x = await fetch(c.blob + j.sha, { headers: ghHead(env) }); if (!x.ok) await ghFail(x, '읽기'); b = (await x.json()).content; }
  return { D: JSON.parse(dec.decode(unb64(b))), sha: j.sha };
}
async function ghPut(env, D, sha, message) {
  const c = repoCfg(env);
  const body = { message, content: b64(enc.encode(JSON.stringify(D, null, 1))), branch: c.branch };
  if (sha) body.sha = sha;
  const r = await fetch(c.url, { method: 'PUT', headers: { ...ghHead(env), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (r.status === 409 || r.status === 422) return null;      // 다른 저장과 겹침 → 다시 시도
  if (!r.ok) await ghFail(r, '저장');
  return (await r.json()).content.sha;
}
// 최신 데이터를 받아 change를 적용하고 저장. 겹치면 다시 받아서 재시도.
async function commit(env, change, message) {
  for (let i = 0; i < 6; i++) {
    const g = await ghGet(env);
    const D = g.D; const extra = await change(D);
    const sha = await ghPut(env, D, g.sha, message);
    if (sha) return { D, sha, extra };
    await new Promise(r => setTimeout(r, 300 + Math.random() * 700));
  }
  fail('다른 저장과 계속 겹쳐서 저장하지 못했습니다. 잠시 후 다시 시도하세요', 409);
}

/* ---------- 데이터 ---------- */
// 비밀번호 정보는 절대 내보내지 않는다
const publicView = D => ({ ...D, users: (D.users || []).map(u => ({ id: u.id, name: u.name, role: u.role, pwSet: !!u.pw && !u.mustChange })) });
const findUser = (D, id) => (D.users || []).find(x => x.id.toLowerCase() === String(id || '').trim().toLowerCase());
function mergeUsers(old, nu) {
  if (!Array.isArray(nu) || !nu.length) fail('사용자 목록이 비어 있습니다');
  const prev = new Map((old || []).map(u => [u.id, u]));
  const seen = new Set();
  const out = nu.map(x => {
    const id = String(x.id || '').trim();
    if (!/^[^\s]{1,40}$/.test(id)) fail('잘못된 ID: ' + id);
    if (seen.has(id.toLowerCase())) fail('중복된 ID: ' + id); seen.add(id.toLowerCase());
    const o = prev.get(id) || {};
    const u = { id, name: String(x.name || id).slice(0, 40), role: x.role === 'admin' ? 'admin' : 'user' };
    if (!x.reset && o.pw) { u.pw = o.pw; if (o.mustChange) u.mustChange = true; }
    return u;
  });
  if (!out.some(u => u.role === 'admin')) fail('관리자가 최소 한 명은 있어야 합니다');
  return out;
}
function applyOp(D, op) {
  if (!op || typeof op !== 'object') fail('잘못된 요청');
  if (op.t === 'rec') {
    if (!['orders', 'uses'].includes(op.col) || typeof op.id !== 'string' || !op.id) fail('잘못된 요청');
    D[op.col] = D[op.col] || {};
    if (op.data && typeof op.data === 'object') D[op.col][op.id] = op.data; else delete D[op.col][op.id];
  } else if (op.t === 'config') D.config = op.v && typeof op.v === 'object' ? op.v : {};
  else if (op.t === 'users') D.users = mergeUsers(D.users, op.v);
  else if (op.t === 'all') {
    const v = op.v || {};
    if (typeof v.orders !== 'object' || typeof v.uses !== 'object') fail('잘못된 백업 데이터');
    D.orders = v.orders; D.uses = v.uses; D.config = v.config || {};
    if (Array.isArray(v.users) && v.users.length) D.users = mergeUsers(D.users, v.users);
  } else fail('잘못된 요청');
}

/* ---------- API ---------- */
async function login(req, env) {
  const { id, pw } = await req.json();
  const g = await ghGet(env);
  const u = findUser(g.D, id);
  if (!u || !(await pwCheck(u, String(pw || '')))) { await new Promise(r => setTimeout(r, 700)); fail('ID 또는 비밀번호가 맞지 않습니다', 401); }
  const mc = !u.pw || !!u.mustChange;
  return { ...(await issue(env, u, mc)), ...(mc ? {} : { data: publicView(g.D), sha: g.sha }) };
}
async function changePw(req, env, sess) {
  const { pw, old } = await req.json();
  const p = pwProblems(String(pw || ''));
  if (p.length) fail('비밀번호 조건을 확인하세요: ' + p.join(', '));
  if (!sess.mc) {                                   // 스스로 바꿀 때는 현재 비밀번호 확인
    const u = findUser((await ghGet(env)).D, sess.id);
    if (!u || !(await pwCheck(u, String(old || '')))) fail('현재 비밀번호가 맞지 않습니다', 401);
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const h = await pwHash(String(pw), salt, PW_IT);
  const r = await commit(env, D => {
    const u = findUser(D, sess.id) || fail('없는 사용자입니다', 401);
    u.pw = { s: b64(salt), h, i: PW_IT }; delete u.mustChange; return u;
  }, `비밀번호 변경 (${sess.id})`);
  return { ...(await issue(env, r.extra, false)), data: publicView(r.D), sha: r.sha };
}
async function save(req, env, sess) {
  const { ops } = await req.json();
  if (!Array.isArray(ops) || !ops.length || ops.length > 200) fail('잘못된 요청');
  const first = String(ops[0].m || '수정').slice(0, 120);
  const msg = first + (ops.length > 1 ? ` 외 ${ops.length - 1}건` : '') + ` (${sess.id})`;
  const r = await commit(env, D => {
    const u = findUser(D, sess.id);
    if (!u || u.role !== 'admin') fail('관리자만 저장할 수 있습니다', 403);
    for (const op of ops) applyOp(D, op);
  }, msg);
  return { data: publicView(r.D), sha: r.sha };
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const allow = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
    const cors = {
      'Access-Control-Allow-Origin': !allow.length ? '*' : (allow.includes(origin) ? origin : allow[0]),
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Max-Age': '86400', 'Vary': 'Origin',
    };
    const J = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try {
      const path = new URL(req.url).pathname.replace(/\/+$/, '') || '/';
      if (path === '/' || path === '/ping') {                 // 설정 확인용
        const g = await ghGet(env);
        return J({ ok: true, repo: env.DATA_REPO, file: g.sha ? '있음' : '없음 (첫 저장 때 만들어짐)', users: (g.D.users || []).length });
      }
      if (path === '/login' && req.method === 'POST') return J(await login(req, env));
      const sess = await auth(req, env);
      if (!sess) return J({ error: '로그인이 필요합니다' }, 401);
      if (path === '/password' && req.method === 'POST') return J(await changePw(req, env, sess));
      if (sess.mc) return J({ error: '비밀번호를 먼저 바꿔야 합니다' }, 403);
      if (path === '/data' && req.method === 'GET') {
        const g = await ghGet(env);
        if (!findUser(g.D, sess.id)) return J({ error: '로그인이 필요합니다' }, 401);
        return J({ data: publicView(g.D), sha: g.sha });
      }
      if (path === '/save' && req.method === 'POST') return J(await save(req, env, sess));
      return J({ error: '없는 주소입니다' }, 404);
    } catch (e) {
      return J({ error: e.message || String(e) }, e.status || 500);
    }
  },
};
