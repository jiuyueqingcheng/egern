/**
 * NodeLoc · 会话 Cookie 抓取
 *
 * 抓取：用 Safari 打开 www.nodeloc.com 并登录（登录时勾上“记住我”，Cookie 更耐用），
 * 自动保存会话 Cookie
 *
 * 做法（参考 nodeloc-surge-checkin-cookie 模块的 nodeloc-cookie-capture.js）：
 * 从请求头里取出 Cookie，去掉 Cloudflare 的 __cf_bm / _cfuvid / cf_clearance，
 * 只保留登录会话；请求头里只有 Cloudflare 的 Cookie（即没登录）时不保存，
 * 避免把没用的 Cloudflare Cookie 当成登录凭证存下来。
 * Cloudflare 的 Cookie 换得很快，存下来也没用，还可能过期后拖累签到请求。
 *
 * @Author: Muse
 * @Updated: 2026-12-02
 *
 * ===== Loon =====
 * [MITM]
 * hostname = www.nodeloc.com
 * [Script]
 * request if ${url} ~= /^https:\/\/www\.nodeloc\.com\//i then
 * script("https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/nodeloc/nodeloc.cookie.js") with tag="NodeLoc Cookie",
 * img_url="https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/paperclip-cookie.png"
 *
 * ===== Surge =====
 * [MITM]
 * hostname = www.nodeloc.com
 * [Script]
 * NodeLoc Cookie =
 * type=http-request,pattern=^https://www\.nodeloc\.com/,requires-body=false,max-size=0,script-path=https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/nodeloc/nodeloc.cookie.js,img-url=https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/paperclip-cookie.png
 *
 */

const $ = new Env("NodeLoc [Cookie]");

const COOKIE_KEY = "nodeloc_cookie";
const UPDATED_AT_KEY = "nodeloc_cookie_updated_at";
const STATUS_KEY = "nodeloc_status";

// Cloudflare 的 Cookie：不是登录会话，抓到了也没用，还可能过期很快，过滤掉。
const CF_COOKIES = ["__cf_bm", "_cfuvid", "cf_clearance"];

(function main() {
    const headers = (typeof $request !== "undefined" && $request && $request.headers) || {};
    const rawCookie = getHeader(headers, "Cookie");

    if (!rawCookie) { $.done(); return; }

    // 签到请求要和浏览器用同一个 UA,有变化就跟随保存
    const ua = getHeader(headers, "User-Agent");

    if (ua && ua !== $.getdata("nodeloc_ua")) $.setdata(ua, "nodeloc_ua");

    const sessionCookie = extractSessionCookie(rawCookie);

    // Cookie 里只有 Cloudflare 的（没登录），不抓
    if (!sessionCookie) { $.done(); return; }

    const stored = $.getdata(COOKIE_KEY) || "";

    if (stored === sessionCookie) { $.done(); return; }

    $.setdata(sessionCookie, COOKIE_KEY);
    $.setdata(String(Date.now()), UPDATED_AT_KEY);

    // 旧的签到结果是“登录已过期”时，新凭证到了先撤掉它，等下次签到重新验证
    try {
        const st = JSON.parse($.getdata(STATUS_KEY) || "null");

        if (st && st.s === "cookie") $.setdata("", STATUS_KEY);
    } catch (e) {}

    $.msg("NodeLoc", "✅ NodeLoc 登录凭证获取成功", "");
    $.done();
})();

// 从 Cookie 请求头里去掉 Cloudflare 的 Cookie，只留登录会话。
// 返回清理后的 Cookie 字符串；如果只剩 Cloudflare 的（即没登录），返回 ""。
function extractSessionCookie(header) {
    if (typeof header !== "string" || !header.trim()) return "";

    const kept = [];

    for (const part of header.split(";")) {
        const item = part.trim();

        if (!item) continue;

        const eq = item.indexOf("=");
        const name = (eq >= 0 ? item.slice(0, eq) : item).trim();

        if (!name) continue;
        if (CF_COOKIES.indexOf(name.toLowerCase()) >= 0) continue;

        kept.push(item);
    }

    return kept.join("; ");
}

// 不区分大小写取请求头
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

    this.done = (v = {}) => { if (typeof $done !== "undefined") $done(v); };
}
