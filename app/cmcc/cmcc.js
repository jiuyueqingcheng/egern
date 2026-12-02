/**
 * 中国移动 · 「签到赢好礼」每日签到（自建版）
 *
 * 抓取：在「中国移动」App 里用短信验证码登录一次，再进「签到赢好礼」点一次签到，
 * 自动抓登录参数 + 签到请求（触发 Cookie 抓取脚本）
 * 签到：cron 定时自动签到（会话过期时先重放 autoLogin 续期，再重放签到请求）
 *
 * 认证模型（参考 Hark 的 china-mobile-hark-dash.js，加解密已验证）：
 * App 的 autoLogin 请求体是 AES-128-CBC 加密的（x-qen 指示密钥：2/12/14），
 * 响应也是加密的（x-pen 指示：1/2/14）；会话靠 JSESSIONID Cookie。
 * 签到本身是 H5 活动接口 h5.bj.10086.cn/ActSignIn2023/doPrize，
 * 直接重放抓到的那一次请求（URL + 正文 + 请求头），不重新拼参数。
 *
 * @Author: Muse
 * @Updated: 2026-12-02
 *
 * ===== Loon =====
 * [MITM]
 * hostname = client.app.coc.10086.cn, 10086.online-cmcc.cn, clientaccess.10086.cn, h5.bj.10086.cn
 * [Script]
 * cron "20 8 * * *" then script("https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/cmcc/cmcc.js") with tag="中国移动签到",
 * img_url="https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/paperclip-checkin.png"
 *
 * ===== Surge =====
 * [MITM]
 * hostname = client.app.coc.10086.cn, 10086.online-cmcc.cn, clientaccess.10086.cn, h5.bj.10086.cn
 * [Script]
 * 中国移动签到 = type=cron,cronexp=20 8 * *
 * *,timeout=60,script-path=https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/cmcc/cmcc.js,img-url=https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/paperclip-checkin.png
 *
 */

const $ = new Env("中国移动");

// 签到合集开启「统一通知」时不单独弹通知,结果由签到汇总统一发送
$.merge = typeof $argument === "object" && !!$argument && $argument.merge === true;

if ($.merge) $.msg = (...a) => console.log(a.filter((x) => typeof x === "string" && x).join("\n"));

// 补签入口:请求 http://1.1.1.1/checkin/cmcc 时现跑一次签到,跑完把本脚本的签到状态作为响应返回
const CHECKIN_RUN = typeof $request !== "undefined" && /^http:\/\/1\.1\.1\.1\/checkin\//.test($request.url);

if (CHECKIN_RUN) { const end = $.done.bind($); $.done = () => end({ response: { status: 200, headers: { "Content-Type": "application/json; charset=utf-8" }, body: $.getdata("cmcc_status") || "{}" } }); }

const SCRIPT_VERSION = "2026-12-02.r1";

$.log("[INFO] 脚本版本 " + SCRIPT_VERSION);

const UA_WAP = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_3_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148/wkwebview leadeon/9.2.5/CMCCIT";
const UA_FALLBACK = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";

/* ==================== 加解密（MD5 + AES-128-CBC，与 Hark 的 cm_crypto.js 同步） ==================== */

function utf8Bytes(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
        let c = str.charCodeAt(i);
        if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
            const lo = str.charCodeAt(i + 1);
            if (lo >= 0xdc00 && lo <= 0xdfff) {
                c = 0x10000 + ((c - 0xd800) << 10) + (lo - 0xdc00);
                i++;
            }
        }
        if (c < 0x80) out.push(c);
        else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
        else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
        else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 0x3f), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return out;
}

function utf8String(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length;) {
        const b = bytes[i];
        if (b < 0x80) { s += String.fromCharCode(b); i++; }
        else if ((b & 0xe0) === 0xc0) { s += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i + 1] & 0x3f)); i += 2; }
        else if ((b & 0xf0) === 0xe0) { s += String.fromCharCode(((b & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f)); i += 3; }
        else {
            const c = ((b & 0x07) << 18) | ((bytes[i + 1] & 0x3f) << 12) | ((bytes[i + 2] & 0x3f) << 6) | (bytes[i + 3] & 0x3f);
            const v = c - 0x10000;
            s += String.fromCharCode(0xd800 + (v >> 10), 0xdc00 + (v & 0x3ff));
            i += 4;
        }
    }
    return s;
}

function bytesToHex(bytes) {
    return bytes.map((b) => ("0" + (b & 0xff).toString(16)).slice(-2)).join("");
}

const B64MAP = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function base64Encode(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i += 3) {
        const b0 = bytes[i], b1 = i + 1 < bytes.length ? bytes[i + 1] : 0, b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
        const n = (b0 << 16) | (b1 << 8) | b2;
        s += B64MAP[(n >> 18) & 63] + B64MAP[(n >> 12) & 63] + (i + 1 < bytes.length ? B64MAP[(n >> 6) & 63] : "=") + (i + 2 < bytes.length ? B64MAP[n & 63] : "=");
    }
    return s;
}

function md5Hex(str) {
    const msg = utf8Bytes(str);
    const bitLen = msg.length * 8;
    msg.push(0x80);
    while (msg.length % 64 !== 56) msg.push(0);
    for (let i = 0; i < 8; i++) msg.push((bitLen / Math.pow(2, i * 8)) & 0xff);

    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    const S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
        5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
        4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
        6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
    const K = [];
    for (let i = 0; i < 64; i++) K.push(Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0);

    const add = (x, y) => (x + y) >>> 0;
    const rol = (x, n) => ((x << n) | (x >>> (32 - n))) >>> 0;

    for (let off = 0; off < msg.length; off += 64) {
        const M = [];
        for (let i = 0; i < 16; i++) {
            M.push((msg[off + i * 4] | (msg[off + i * 4 + 1] << 8) | (msg[off + i * 4 + 2] << 16) | (msg[off + i * 4 + 3] << 24)) >>> 0);
        }
        let A = a0, B = b0, C = c0, D = d0;
        for (let i = 0; i < 64; i++) {
            let F, g;
            if (i < 16) { F = (B & C) | (~B & D); g = i; }
            else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
            else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
            else { F = C ^ (B | ~D); g = (7 * i) % 16; }
            F = add(add(add(F, A), K[i]), M[g]);
            A = D; D = C; C = B;
            B = add(B, rol(F, S[i]));
        }
        a0 = add(a0, A); b0 = add(b0, B); c0 = add(c0, C); d0 = add(d0, D);
    }
    const le = (x) => [x & 0xff, (x >> 8) & 0xff, (x >> 16) & 0xff, (x >> 24) & 0xff];
    return bytesToHex([].concat(le(a0), le(b0), le(c0), le(d0)));
}

const AES_SBOX = [
    0x63, 0x7c, 0x77, 0x7b, 0xf2, 0x6b, 0x6f, 0xc5, 0x30, 0x01, 0x67, 0x2b, 0xfe, 0xd7, 0xab, 0x76,
    0xca, 0x82, 0xc9, 0x7d, 0xfa, 0x59, 0x47, 0xf0, 0xad, 0xd4, 0xa2, 0xaf, 0x9c, 0xa4, 0x72, 0xc0,
    0xb7, 0xfd, 0x93, 0x26, 0x36, 0x3f, 0xf7, 0xcc, 0x34, 0xa5, 0xe5, 0xf1, 0x71, 0xd8, 0x31, 0x15,
    0x04, 0xc7, 0x23, 0xc3, 0x18, 0x96, 0x05, 0x9a, 0x07, 0x12, 0x80, 0xe2, 0xeb, 0x27, 0xb2, 0x75,
    0x09, 0x83, 0x2c, 0x1a, 0x1b, 0x6e, 0x5a, 0xa0, 0x52, 0x3b, 0xd6, 0xb3, 0x29, 0xe3, 0x2f, 0x84,
    0x53, 0xd1, 0x00, 0xed, 0x20, 0xfc, 0xb1, 0x5b, 0x6a, 0xcb, 0xbe, 0x39, 0x4a, 0x4c, 0x58, 0xcf,
    0xd0, 0xef, 0xaa, 0xfb, 0x43, 0x4d, 0x33, 0x85, 0x45, 0xf9, 0x02, 0x7f, 0x50, 0x3c, 0x9f, 0xa8,
    0x51, 0xa3, 0x40, 0x8f, 0x92, 0x9d, 0x38, 0xf5, 0xbc, 0xb6, 0xda, 0x21, 0x10, 0xff, 0xf3, 0xd2,
    0xcd, 0x0c, 0x13, 0xec, 0x5f, 0x97, 0x44, 0x17, 0xc4, 0xa7, 0x7e, 0x3d, 0x64, 0x5d, 0x19, 0x73,
    0x60, 0x81, 0x4f, 0xdc, 0x22, 0x2a, 0x90, 0x88, 0x46, 0xee, 0xb8, 0x14, 0xde, 0x5e, 0x0b, 0xdb,
    0xe0, 0x32, 0x3a, 0x0a, 0x49, 0x06, 0x24, 0x5c, 0xc2, 0xd3, 0xac, 0x62, 0x91, 0x95, 0xe4, 0x79,
    0xe7, 0xc8, 0x37, 0x6d, 0x8d, 0xd5, 0x4e, 0xa9, 0x6c, 0x56, 0xf4, 0xea, 0x65, 0x7a, 0xae, 0x08,
    0xba, 0x78, 0x25, 0x2e, 0x1c, 0xa6, 0xb4, 0xc6, 0xe8, 0xdd, 0x74, 0x1f, 0x4b, 0xbd, 0x8b, 0x8a,
    0x70, 0x3e, 0xb5, 0x66, 0x48, 0x03, 0xf6, 0x0e, 0x61, 0x35, 0x57, 0xb9, 0x86, 0xc1, 0x1d, 0x9e,
    0xe1, 0xf8, 0x98, 0x11, 0x69, 0xd9, 0x8e, 0x94, 0x9b, 0x1e, 0x87, 0xe9, 0xce, 0x55, 0x28, 0xdf,
    0x8c, 0xa1, 0x89, 0x0d, 0xbf, 0xe6, 0x42, 0x68, 0x41, 0x99, 0x2d, 0x0f, 0xb0, 0x54, 0xbb, 0x16];
const AES_INV_SBOX = new Array(256);
for (let i = 0; i < 256; i++) AES_INV_SBOX[AES_SBOX[i]] = i;
const AES_RCON = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36];

function aesKeyExpand(keyBytes) {
    const Nk = 4, Nb = 4, Nr = 10;
    const W = new Array(4 * (Nr + 1));
    for (let i = 0; i < Nk; i++) {
        W[i] = (keyBytes[4 * i] << 24) | (keyBytes[4 * i + 1] << 16) | (keyBytes[4 * i + 2] << 8) | keyBytes[4 * i + 3];
    }
    for (let i = Nk; i < 4 * (Nr + 1); i++) {
        let t = W[i - 1];
        if (i % Nk === 0) {
            t = ((AES_SBOX[(t >> 16) & 0xff] << 24) | (AES_SBOX[(t >> 8) & 0xff] << 16) | (AES_SBOX[t & 0xff] << 8) | AES_SBOX[(t >> 24) & 0xff]) ^ (AES_RCON[i / Nk - 1] << 24);
        }
        W[i] = (W[i - Nk] ^ t) >>> 0;
    }
    return W;
}

function xtime(a) { return ((a << 1) ^ (a & 0x80 ? 0x1b : 0)) & 0xff; }

function gmul(a, b) {
    let p = 0;
    for (let i = 0; i < 8; i++) {
        if (b & 1) p ^= a;
        const hi = a & 0x80;
        a = (a << 1) & 0xff;
        if (hi) a ^= 0x1b;
        b >>= 1;
    }
    return p;
}

function aesAddRoundKey(s, W, round) {
    for (let c = 0; c < 4; c++) {
        const w = W[round * 4 + c];
        s[c * 4 + 0] ^= (w >>> 24) & 0xff;
        s[c * 4 + 1] ^= (w >>> 16) & 0xff;
        s[c * 4 + 2] ^= (w >>> 8) & 0xff;
        s[c * 4 + 3] ^= w & 0xff;
    }
}

function aesSubBytes(s, inv) {
    const box = inv ? AES_INV_SBOX : AES_SBOX;
    for (let i = 0; i < 16; i++) s[i] = box[s[i]];
}

function aesShiftRows(s, inv) {
    const t = s.slice();
    for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
            const shift = inv ? (4 - r) % 4 : r;
            s[c * 4 + r] = t[((c + shift) % 4) * 4 + r];
        }
    }
}

function aesMixColumns(s, inv) {
    for (let c = 0; c < 4; c++) {
        const a = [s[c * 4], s[c * 4 + 1], s[c * 4 + 2], s[c * 4 + 3]];
        let b;
        if (!inv) {
            b = [gmul(a[0], 2) ^ gmul(a[1], 3) ^ a[2] ^ a[3],
                a[0] ^ gmul(a[1], 2) ^ gmul(a[2], 3) ^ a[3],
                a[0] ^ a[1] ^ gmul(a[2], 2) ^ gmul(a[3], 3),
                gmul(a[0], 3) ^ a[1] ^ a[2] ^ gmul(a[3], 2)];
        } else {
            b = [gmul(a[0], 14) ^ gmul(a[1], 11) ^ gmul(a[2], 13) ^ gmul(a[3], 9),
                gmul(a[0], 9) ^ gmul(a[1], 14) ^ gmul(a[2], 11) ^ gmul(a[3], 13),
                gmul(a[0], 13) ^ gmul(a[1], 9) ^ gmul(a[2], 14) ^ gmul(a[3], 11),
                gmul(a[0], 11) ^ gmul(a[1], 13) ^ gmul(a[2], 9) ^ gmul(a[3], 14)];
        }
        for (let r = 0; r < 4; r++) s[c * 4 + r] = b[r];
    }
}

function aesEncryptBlock(block16, W) {
    const s = block16.slice();
    aesAddRoundKey(s, W, 0);
    for (let r = 1; r < 10; r++) {
        aesSubBytes(s, false); aesShiftRows(s, false); aesMixColumns(s, false); aesAddRoundKey(s, W, r);
    }
    aesSubBytes(s, false); aesShiftRows(s, false); aesAddRoundKey(s, W, 10);
    return s;
}

function aesDecryptBlock(block16, W) {
    const s = block16.slice();
    aesAddRoundKey(s, W, 10);
    for (let r = 9; r >= 1; r--) {
        aesShiftRows(s, true); aesSubBytes(s, true); aesAddRoundKey(s, W, r); aesMixColumns(s, true);
    }
    aesShiftRows(s, true); aesSubBytes(s, true); aesAddRoundKey(s, W, 0);
    return s;
}

function aesCbcEncrypt(plainStr, keyStr, ivStr) {
    const key = utf8Bytes(keyStr).slice(0, 16);
    const iv = utf8Bytes(ivStr).slice(0, 16);
    let data = utf8Bytes(plainStr);
    const pad = 16 - (data.length % 16);
    for (let i = 0; i < pad; i++) data.push(pad);
    const W = aesKeyExpand(key);
    let prev = iv;
    const out = [];
    for (let off = 0; off < data.length; off += 16) {
        const block = [];
        for (let i = 0; i < 16; i++) block.push(data[off + i] ^ prev[i]);
        const enc = aesEncryptBlock(block, W);
        out.push(...enc);
        prev = enc;
    }
    return out;
}

function aesCbcDecrypt(cipherBytes, keyStr, ivStr) {
    const key = utf8Bytes(keyStr).slice(0, 16);
    const iv = utf8Bytes(ivStr).slice(0, 16);
    const W = aesKeyExpand(key);
    let prev = iv;
    const out = [];
    for (let off = 0; off < cipherBytes.length; off += 16) {
        const block = cipherBytes.slice(off, off + 16);
        const dec = aesDecryptBlock(block, W);
        for (let i = 0; i < 16; i++) out.push(dec[i] ^ prev[i]);
        prev = block;
    }
    const pad = out[out.length - 1];
    if (pad < 1 || pad > 16) throw new Error("bad padding");
    for (let i = 0; i < pad; i++) {
        if (out[out.length - 1 - i] !== pad) throw new Error("bad padding");
    }
    return out.slice(0, out.length - pad);
}

function cmEncrypt(plainStr, keyStr, ivStr) {
    return base64Encode(aesCbcEncrypt(plainStr, keyStr, ivStr || "9791027341711819"));
}

function cmDecrypt(b64Str, keyStr, ivStr) {
    const raw = String(b64Str).replace(/[^A-Za-z0-9+/=]/g, "");
    const bytes = [];
    for (let i = 0; i < raw.length; i += 4) {
        const c = [0, 1, 2, 3].map((k) => (raw[i + k] === "=" || !raw[i + k] ? 0 : B64MAP.indexOf(raw[i + k])));
        const n = (c[0] << 18) | (c[1] << 12) | (c[2] << 6) | c[3];
        bytes.push((n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff);
    }
    const padCount = (raw.match(/=+$/) || [""])[0].length;
    const trimmed = bytes.slice(0, bytes.length - padCount);
    return utf8String(aesCbcDecrypt(trimmed, keyStr, ivStr || "9791027341711819"));
}

function cmMd5(str) { return md5Hex(str); }

// 捕获参数的解密密钥（按 x-qen 选择）
const REQ_KEY = { "2": "bAIgvwAuA4tbDr9d", "12": "V0dSUFZtS1NWRnJa", "14": "tVkdaRWRY0ZkV1Vr" };
const REQ_IV = { "2": "9791027341711819", "12": "UkdWMVpWTVVWaGVq", "14": "VjFSQ1ZtVkQxRTlQ" };
// autoLogin 换会话用的 x-token 密钥
const TOK_KEY = "bAIgvwAuA4tbDr9d";
const RESP1_KEY = "UVic06tpXgMNiApm";
const RESP2_KEY = "GS7VelkJl5IT1uwQ";
const RESP14_KEY = "RYV0hCV1lV25KYVJ";
const RESP14_IV = "VjFSQ1ZtVkQxRTlQ";
const DEFAULT_IV = "9791027341711819";

/* ==================== 签到流程 ==================== */

function getHeader(headers, name) {
    if (!headers || typeof headers !== "object") return "";
    const want = String(name).toLowerCase();
    for (const key of Object.keys(headers)) {
        if (key.toLowerCase() === want) {
            const v = headers[key];
            return Array.isArray(v) ? v.join("; ") : String(v == null ? "" : v);
        }
    }
    return "";
}

function randomDigits(n) {
    let s = "";
    for (let i = 0; i < n; i++) s += Math.floor(Math.random() * 10);
    return s;
}

function readJson(key) {
    try { return JSON.parse($.getdata(key) || "null"); } catch (e) { return null; }
}

function cookieNow() {
    return $.getdata("cmcc_cookie") || "";
}

// 按 x-pen 解开 App 接口的响应正文
function decodeResp(text, xpen) {
    if (xpen === "1") return JSON.parse(cmDecrypt(JSON.parse(text).body, RESP1_KEY, DEFAULT_IV));
    if (xpen === "2") return JSON.parse(cmDecrypt(text, RESP2_KEY, DEFAULT_IV));
    if (xpen === "14") return JSON.parse(cmDecrypt(text, RESP14_KEY, RESP14_IV));
    return JSON.parse(text);
}

// 从 Set-Cookie 里把 JSESSIONID 合并进已存的 Cookie（只换同名项，其他不动）
function mergeSetCookie(stored, setCookie) {
    const map = {};
    const order = [];
    for (const part of String(stored || "").split(";")) {
        const item = part.trim();
        if (!item) continue;
        const eq = item.indexOf("=");
        const name = (eq >= 0 ? item.slice(0, eq) : item).trim();
        if (!name || name in map) continue;
        map[name] = item;
        order.push(name);
    }
    let changed = false;
    for (const m of String(setCookie || "").match(/[^;,=\s]+\s*=[^;,]*/g) || []) {
        const eq = m.indexOf("=");
        const name = m.slice(0, eq).trim();
        const value = m.slice(eq + 1).trim();
        if (!name || !/^JSESSIONID$/i.test(name)) continue;
        const item = name + "=" + value;
        if (map[name] !== item) { map[name] = item; changed = true; }
        if (order.indexOf(name) < 0) order.push(name);
    }
    if (!changed && stored) return stored;
    return order.map((n) => map[n]).join("; ");
}

function absorbSetCookie(headers) {
    const sc = getHeader(headers, "set-cookie");
    if (!sc || !/JSESSIONID=/i.test(sc)) return false;
    const merged = mergeSetCookie(cookieNow(), sc);
    if (merged && merged !== cookieNow()) {
        $.setdata(merged, "cmcc_cookie");
        return true;
    }
    return false;
}

// 给重放的 autoLogin 重新签名：x-sign 绑定时间戳，原样重放会被拒
function resignHeaders(headers, url, xk, jsid) {
    const ts = Date.now();
    const nonce = randomDigits(8);
    let pathname = "";
    try { pathname = url.replace(/^https?:\/\/[^/]+/, "").replace(/\?.*$/, ""); } catch (e) {}
    const out = {};
    for (const k of Object.keys(headers || {})) {
        if (/^(x-sign|x-nonce|x-time|x-token)$/i.test(k)) continue;
        out[k] = headers[k];
    }
    const tokenEnc = cmEncrypt(xk + "_" + pathname + "_" + ts + "_" + nonce, TOK_KEY, DEFAULT_IV);
    out["x-token"] = tokenEnc;
    out["x-nonce"] = nonce;
    out["x-time"] = String(ts);
    out["x-sign"] = cmMd5(tokenEnc + "_" + ts + "_" + nonce + "_" + jsid);
    return out;
}

// 会话过期时：重放捕获到的 autoLogin 请求换新 Cookie，最多试 3 种写法
function renewSession(cb) {
    const url = $.getdata("cmcc_login_url") || "";
    const body = $.getdata("cmcc_params_enc") || "";
    if (!url || !body) return cb(false);

    const last = parseInt($.getdata("cmcc_refresh_ts") || "0", 10);
    if (Date.now() - last < 5 * 60 * 1000) return cb(false);
    $.setdata(String(Date.now()), "cmcc_refresh_ts");

    let base = readJson("cmcc_login_headers") || {};
    if (!Object.keys(base).some((k) => /^x-qen$/i.test(k))) base["x-qen"] = $.getdata("cmcc_xqen") || "2";
    if (!Object.keys(base).some((k) => /^content-type$/i.test(k))) base["Content-Type"] = "application/json";
    if (!Object.keys(base).some((k) => /^user-agent$/i.test(k))) base["User-Agent"] = UA_WAP;
    const oldCookie = cookieNow();
    if (oldCookie) base["Cookie"] = oldCookie;
    const jm = oldCookie.match(/JSESSIONID=(.+?)(;|$)/);
    const jsid = jm ? jm[1] : "null";

    let params = {};
    try { params = JSON.parse(cmDecrypt(body, REQ_KEY[$.getdata("cmcc_xqen") || "2"], REQ_IV[$.getdata("cmcc_xqen") || "2"])); } catch (e) {}
    const xk = params.xk || "";
    const xqen = ($.getdata("cmcc_xqen") || "2").trim();
    const variants = [
        { n: "sign", b: body, j: jsid },
        { n: "nulljs", b: body, j: "null" },
    ];
    if (oldCookie && REQ_KEY[xqen] && params && Object.keys(params).length) {
        try {
            const nb = cmEncrypt(JSON.stringify(Object.assign({}, params, { t: oldCookie })), REQ_KEY[xqen], REQ_IV[xqen]);
            variants.push({ n: "rebody", b: nb, j: jsid });
        } catch (e) {}
    }

    let i = 0;
    const tryNext = () => {
        if (i >= variants.length) return cb(false);
        const v = variants[i++];
        let headers;
        try { headers = resignHeaders(base, url, xk, v.j); } catch (e) { return tryNext(); }
        $.post({ url, headers, body: v.b }, (err, resp, data) => {
            if (err || !resp) return tryNext();
            const got = absorbSetCookie(resp.headers || {});
            let rc = "";
            try {
                const d = decodeResp(data, getHeader(resp.headers || {}, "x-pen"));
                rc = String((d && (d.retCode || (d.body && d.body.retCode))) || "");
            } catch (e) { rc = "undecodable"; }
            $.log("[INFO] renew[" + v.n + "] HTTP=" + resp.status + " newCookie=" + got + " ret=" + rc);
            if (resp.status === 200 && (got || rc === "0" || rc === "000000" || rc === "200")) {
                $.log("[INFO] 会话已续期");
                return cb(true);
            }
            // 签名以外的错误换写法也没用，直接停
            if (rc && rc !== "950102" && rc !== "950202" && rc !== "-9999" && rc !== "undecodable") return cb(false);
            tryNext();
        });
    };
    tryNext();
}

function start() {
    const tpl = readJson("cmcc_doprize");
    if (!tpl || !tpl.url) {
        saveStatus("none", "未抓取签到标识");
        $.msg("中国移动", "🚫 缺少签到标识", "请先在「中国移动」App 里进「签到赢好礼」点一次签到");
        return $.done();
    }
    if (!cookieNow()) {
        saveStatus("none", "未抓取登录凭证");
        $.msg("中国移动", "🚫 缺少登录凭证", "请先在「中国移动」App 里用短信验证码登录一次");
        return $.done();
    }
    doSign(false);
}

function doSign(retried) {
    const tpl = readJson("cmcc_doprize") || {};
    const headers = Object.assign({}, tpl.headers || {});
    headers["Cookie"] = cookieNow();
    if (!getHeader(headers, "User-Agent")) headers["User-Agent"] = UA_FALLBACK;

    $.post({ url: tpl.url, headers, body: tpl.body || "" }, (err, resp, data) => {
        const status = resp && resp.status;
        $.log("[INFO] doPrize status=" + status + " body=" + String(data).slice(0, 200));

        if (err) {
            saveStatus("fail", "网络错误");
            $.msg("中国移动", "❌ 网络错误", String(err));
            return $.done();
        }

        absorbSetCookie(resp.headers || {});

        // 会话过期：先续期一次，再试一次
        if ((status === 401 || isUnauthorized(data)) && !retried) {
            return renewSession((ok) => {
                if (!ok) {
                    saveStatus("cookie", "登录已过期，请重新打开 App 登录");
                    $.msg("中国移动", "⚠️ 登录已过期", "请在「中国移动」App 里重新登录并点一次签到");
                    return $.done();
                }
                doSign(true);
            });
        }

        let res = null;
        try { res = JSON.parse(data); } catch (_) {}
        if (!res) {
            saveStatus("fail", "响应异常 " + status);
            $.msg("中国移动", "❌ 响应异常", "status=" + status);
            return $.done();
        }

        const parsed = parseSignResult(res);
        if (parsed.already) return finishOk("今日已签到");
        if (parsed.ok) return finishOk(parsed.msg);
        if (parsed.unauthorized) {
            saveStatus("cookie", "登录已过期，请重新打开 App 登录");
            $.msg("中国移动", "⚠️ 登录已过期", "请在「中国移动」App 里重新登录并点一次签到");
            return $.done();
        }
        saveStatus("fail", parsed.msg || "签到失败");
        $.msg("中国移动", "❌ 签到失败", parsed.msg || ("status=" + status));
        $.done();
    });
}

function isUnauthorized(data) {
    if (!data) return false;
    try {
        const res = JSON.parse(data);
        const code = String(res.retCode || res.code || res.status || "");
        const msg = String(res.retDesc || res.message || res.msg || "");
        return code === "401" || /未登录|请登录|登录过期|登录失效|unauthorized/i.test(msg);
    } catch (_) { return false; }
}

// 签到接口的返回格式按 retCode / code / message 宽容解析
function parseSignResult(res) {
    const body = (res && typeof res === "object" && (res.rspBody || res.data || res.body)) || res;
    const code = String((res && (res.retCode || res.code || res.status)) || (body && (body.retCode || body.code || body.status)) || "");
    const msg = String((res && (res.retDesc || res.message || res.msg)) || (body && (body.retDesc || body.message || body.msg)) || "");
    if (/已经签到|已签到|already/i.test(msg)) return { ok: true, already: true };
    if (code === "401" || /未登录|请登录|登录过期|登录失效|unauthorized/i.test(msg)) return { unauthorized: true };
    const okCode = code === "0" || code === "000000" || code === "200" || code === "success" || code === "";
    if (okCode) {
        const pts = findPoints(body) || findPoints(res);
        return { ok: true, msg: pts != null ? "签到成功 +" + pts + " 积分" : "签到成功" };
    }
    return { ok: false, msg: msg || ("签到失败 " + code) };
}

function findPoints(obj) {
    if (!obj || typeof obj !== "object") return null;
    const keys = ["score", "points", "point", "prize", "award", "amount", "integral", "credit"];
    for (const k of keys) {
        const v = obj[k];
        if (typeof v === "number" && Number.isFinite(v)) return v;
        if (typeof v === "string" && /^\d+(\.\d+)?$/.test(v.trim())) return v.trim();
    }
    return null;
}

// 签到成功/已签到后，顺手重放抓到的积分查询，当作资产展示（拿不到也不影响结果）
function finishOk(msg) {
    const tpl = readJson("cmcc_score");
    if (!tpl || !tpl.url) {
        saveStatus("ok", msg);
        $.msg("中国移动", msg === "今日已签到" ? "ℹ️ 今日已签到" : "✅ 签到成功", "");
        return $.done();
    }
    const headers = Object.assign({}, tpl.headers || {});
    headers["Cookie"] = cookieNow();
    if (!getHeader(headers, "User-Agent")) headers["User-Agent"] = UA_FALLBACK;
    $.post({ url: tpl.url, headers, body: tpl.body || "" }, (err, resp, data) => {
        let asset;
        if (!err && resp && resp.status === 200) {
            try {
                const d = decodeResp(data, getHeader(resp.headers || {}, "x-pen"));
                const body = (d && (d.rspBody || d.data || d.body)) || d;
                const pts = findPoints(body) || findPoints(d);
                if (pts != null) asset = "积分 " + pts;
            } catch (_) {}
        }
        saveStatus("ok", msg, asset);
        $.msg("中国移动", msg === "今日已签到" ? "ℹ️ 今日已签到" : "✅ 签到成功", asset || "");
        $.done();
    });
}

// 记录本次结果,供「签到汇总」:ok 正常 / cookie 需重新抓取 / fail 其他失败 / none 未使用
function saveStatus(s, msg, asset) {
    msg = String(msg).slice(0, 100);

    // 服务器明确表示登录过期的失败,按需要重新抓取处理
    if (s === "fail" && /过期|重新登录|未登录|请登录|登录失效|登录已失效|token\s*(失效|过期|无效)|not\s*login|unauthorized/i.test(msg)) s = "cookie";

    // 同一天已有带奖励的成功记录时,再次运行得到的「今日已签」不覆盖它的奖励文字,只合并本次的资产等信息
    let keep = null;

    if (s === "ok" && /^今日已/.test(msg)) {
        const day = (t) => new Date(t + 8 * 3600 * 1000).toISOString().slice(0, 10);

        let old = null;

        try { old = JSON.parse($.getdata("cmcc_status") || "null"); } catch (e) {}

        if (old && old.s === "ok" && !/^今日已/.test(old.msg) && day(old.t) === day(Date.now())) keep = old;
    }

    checkinReport("cmcc_status", keep ? keepReward(keep, { s, msg, asset }) : { s, msg, asset }, { name: "中国移动", author: "Muse", run: "http://1.1.1.1/checkin/cmcc", open: "https://h5.bj.10086.cn/ActSignIn2023/" });
}

// 保留当天带奖励的旧记录(状态、奖励文字、时间),合并本次拿到的资产、过期时间等;本次没有的沿用旧值
function keepReward(old, rec) {
    const out = { s: old.s, msg: old.msg, t: old.t, asset: old.asset, exp: old.exp };

    for (const k in rec) if (rec[k] !== undefined && k !== "s" && k !== "msg") out[k] = rec[k];

    return out;
}

// 签到状态协议 v1:写本次结果,并把自己登记进公共索引 checkin_registry(Loon/Surge/QX/Stash 通用,不依赖 Env)
function checkinReport(key, rec, info) {
    const read = (k) => (typeof $prefs !== "undefined" ? $prefs.valueForKey(k) : $persistentStore.read(k));
    const write = (v, k) => (typeof $prefs !== "undefined" ? $prefs.setValueForKey(v, k) : $persistentStore.write(v, k));

    const registry = () => { try { return JSON.parse(read("checkin_registry") || "{}") || {}; } catch (e) { return {}; } };

    write(JSON.stringify(Object.assign({ v: 1, t: Date.now(), name: info.name, author: info.author }, rec)), key);

    const reg = registry();

    if (JSON.stringify(reg[key]) === JSON.stringify(info)) return;

    reg[key] = info;

    write(JSON.stringify(reg), "checkin_registry");

    if (!registry()[key]) console.log(`[checkin] ${key} 登记没写上,下次运行再补`);
}

function Env(s) {
    this.name = s;

    this.isSurge = () => typeof $httpClient !== "undefined";

    this.isQuanX = () => typeof $task !== "undefined";

    this.isLoon = () => typeof $loon !== "undefined";

    this.log = (...a) => console.log(a.join("\n"));

    this.msg = (t = this.name, s = "", b = "") => {
        if (this.isSurge() || this.isLoon()) $notification.post(t, s, b);
        else if (this.isQuanX()) $notify(t, s, b);

        console.log(["", "====📣" + t + "====", s, b].filter(Boolean).join("\n"));
    };

    this.getdata = (k) => {
        if (this.isSurge() || this.isLoon()) return $persistentStore.read(k);

        if (this.isQuanX()) return $prefs.valueForKey(k);

        return null;
    };

    this.setdata = (v, k) => {
        if (this.isSurge() || this.isLoon()) return $persistentStore.write(v, k);

        if (this.isQuanX()) return $prefs.setValueForKey(v, k);

        return false;
    };

    this.get = (req, cb) => this.send(req, "GET", cb);

    this.post = (req, cb) => this.send(req, "POST", cb);

    this.send = (req, method, cb) => {
        if (this.isSurge() || this.isLoon()) {
            const fn = method === "POST" ? $httpClient.post : $httpClient.get;

            fn(req, (err, resp, data) => {
                if (resp) { resp.body = data; resp.statusCode = resp.status || resp.statusCode; }

                cb(err, resp, data);
            });
        } else if (this.isQuanX()) {
            req.method = method;

            $task.fetch(req).then(
                (r) => { r.status = r.statusCode; cb(null, r, r.body); },
                (e) => cb(e.error || e, null, null)
            );
        }
    };

    this.done = (v = {}) => { if (typeof $done !== "undefined") $done(v); };
}

start();
