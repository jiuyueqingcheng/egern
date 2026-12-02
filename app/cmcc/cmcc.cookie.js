/**
 * 中国移动 · 登录参数 + 签到标识抓取（自建版）
 *
 * 抓三样东西：
 * 1. autoLogin 请求（登录/续期）：加密请求体 + x-qen + 请求 URL + 请求头 + Cookie，
 *    签到脚本靠它重放 autoLogin 续期。只认 autoLogin/refreshSession/login 路径，
 *    普通查询（queryCardInfo 之类）不会覆盖掉登录模板。
 * 2. doPrize 请求（在 App 里点「签到赢好礼」签到时触发）：把整条请求
 *    （URL + 正文 + 请求头）存下来当签到模板，签到脚本每天重放它。
 * 3. getScoreQuery 请求（积分查询）：存下来当积分模板，签到成功后顺手查积分。
 * 响应：autoLogin 的响应里有 Set-Cookie 时，把 JSESSIONID 合并进已存的 Cookie。
 *
 * 抓取时机：先划掉「中国移动」App 后台再重新打开，用短信验证码登录一次，
 * 再进「签到赢好礼」点一次签到。登录参数长期有效，免短信。
 *
 * @Author: Muse
 * @Updated: 2026-12-02
 *
 * ===== Loon =====
 * [MITM]
 * hostname = client.app.coc.10086.cn, 10086.online-cmcc.cn, clientaccess.10086.cn, h5.bj.10086.cn
 * [Script]
 * request if ${url} ~= /^https:\/\/client\.app\.coc\.10086\.cn\/biz-orange\/[LD]N\/uam(onekey|randcode)login\/autoLogin/i then script("https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/cmcc/cmcc.cookie.js") with tag="中国移动登录捕获", img_url="https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/cmcc.png", requires_body=true
 * request if ${url} ~= /^https:\/\/(client\.app\.coc\.10086\.cn|10086\.online-cmcc\.cn)\/.*(autoLogin|refreshSession)/i then script("https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/cmcc/cmcc.cookie.js") with tag="中国移动登录捕获", img_url="https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/cmcc.png", requires_body=true
 * request if ${url} ~= /^https:\/\/h5\.bj\.10086\.cn\/ActSignIn2023\/doPrize/i then script("https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/cmcc/cmcc.cookie.js") with tag="中国移动签到捕获", img_url="https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/cmcc.png", requires_body=true
 * request if ${url} ~= /^https:\/\/clientaccess\.10086\.cn\/biz-orange\/BN\/scoreQueryService\/getScoreQuery/i then script("https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/cmcc/cmcc.cookie.js") with tag="中国移动积分捕获", img_url="https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/cmcc.png", requires_body=true
 * response if ${url} ~= /^https:\/\/(client\.app\.coc\.10086\.cn|10086\.online-cmcc\.cn)\/.*(autoLogin|refreshSession)/i then script("https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/cmcc/cmcc.cookie.js") with tag="中国移动Cookie刷新", img_url="https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/cmcc.png"
 *
 * ===== Surge =====
 * [MITM]
 * hostname = client.app.coc.10086.cn, 10086.online-cmcc.cn, clientaccess.10086.cn, h5.bj.10086.cn
 * [Script]
 * 中国移动登录捕获 = type=http-request,pattern=^https://(client\\.app\\.coc\\.10086\\.cn|10086\\.online-cmcc\\.cn)/.*(autoLogin|refreshSession),requires-body=true,script-path=https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/cmcc/cmcc.cookie.js,img-url=https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/cmcc.png
 * 中国移动签到捕获 = type=http-request,pattern=^https://h5\\.bj\\.10086\\.cn/ActSignIn2023/doPrize,requires-body=true,script-path=https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/cmcc/cmcc.cookie.js,img-url=https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/cmcc.png
 * 中国移动积分捕获 = type=http-request,pattern=^https://clientaccess\\.10086\\.cn/biz-orange/BN/scoreQueryService/getScoreQuery,requires-body=true,script-path=https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/cmcc/cmcc.cookie.js,img-url=https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/cmcc.png
 * 中国移动Cookie刷新 = type=http-response,pattern=^https://(client\\.app\\.coc\\.10086\\.cn|10086\\.online-cmcc\\.cn)/.*(autoLogin|refreshSession),script-path=https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/cmcc/cmcc.cookie.js,img-url=https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/cmcc.png
 *
 */

const $ = new Env("中国移动 Cookie");

// 响应脚本里 $request 也存在，所以先判 $response
if (typeof $response !== "undefined" && $response.url) {
    // 响应脚本：Set-Cookie 刷新
    handleResponse();
} else if (typeof $request !== "undefined" && $request.url) {
    // 请求脚本：登录参数 / 签到标识 / 积分模板
    handleRequest();
}

$.done();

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

// 只认登录/会话刷新路径；整站放行会让普通查询覆盖掉 autoLogin 模板
function isAutoLogin(url) {
    if (/10086\.online-cmcc\.cn/.test(url)) return /(autoLogin|refreshSession|\/login)/i.test(url.replace(/\?.*$/, ""));
    return /client\.app\.coc\.10086\.cn/.test(url) &&
        /\/biz-orange\/[A-Z]{2}\/.*(autoLogin|refreshSession)/.test(url);
}

function isDoPrize(url) {
    return /^https:\/\/h5\.bj\.10086\.cn\/ActSignIn2023\/doPrize/i.test(url);
}

function isScoreQuery(url) {
    return /^https:\/\/clientaccess\.10086\.cn\/biz-orange\/BN\/scoreQueryService\/getScoreQuery/i.test(url);
}

// 过滤掉每次都不一样的请求头（签名类请求头签到脚本会重新生成）
function filterHeaders(headers) {
    const out = {};
    for (const k of Object.keys(headers || {})) {
        if (/^(cookie|content-length|connection|accept-encoding)$/i.test(k)) continue;
        const v = headers[k];
        out[k] = Array.isArray(v) ? v.join(", ") : String(v);
    }
    return out;
}

function statusWasCookie() {
    try {
        const s = JSON.parse($.getdata("cmcc_status") || "null");
        return s && s.s === "cookie";
    } catch (e) { return false; }
}

function clearStatus() {
    $.setdata("{}", "cmcc_status");
}

function handleRequest() {
    const url = $request.url || "";
    const headers = $request.headers || {};

    // 1. autoLogin：登录参数
    if (isAutoLogin(url)) {
        const xqen = String(getHeader(headers, "x-qen") || "").trim();
        if (!{ "2": 1, "12": 1, "14": 1 }[xqen]) return; // 只收 2/12/14 三种加密形态
        let body = "";
        if (typeof $request.body === "string" && $request.body.length > 0) body = $request.body;
        if (!body || body.length < 16 || !/^[A-Za-z0-9+/=\r\n]+$/.test(body)) return;

        const prevEnc = $.getdata("cmcc_params_enc") || "";
        const changed = prevEnc !== body;
        const wasExpired = statusWasCookie();
        $.setdata(body, "cmcc_params_enc");
        $.setdata(xqen, "cmcc_xqen");
        $.setdata(url, "cmcc_login_url");
        const cookie = String(getHeader(headers, "cookie") || "").trim();
        if (cookie) $.setdata(cookie, "cmcc_cookie");
        try { $.setdata(JSON.stringify(filterHeaders(headers)), "cmcc_login_headers"); } catch (e) {}
        if (changed) {
            $.setdata(String(Date.now()), "cmcc_login_ts");
            clearStatus();
            if (!prevEnc || wasExpired) $.msg("中国移动", wasExpired ? "登录已恢复" : "✅ 中国移动登录参数获取成功", "签到脚本将自动签到");
        }
        return;
    }

    // 2. doPrize：签到标识
    if (isDoPrize(url)) {
        const tpl = { url, body: typeof $request.body === "string" ? $request.body : "", headers: filterHeaders(headers) };
        const prev = $.getdata("cmcc_doprize") || "";
        const next = JSON.stringify(tpl);
        if (prev === next) return;
        $.setdata(next, "cmcc_doprize");
        clearStatus();
        if (!prev || statusWasCookie()) $.msg("中国移动", "✅ 中国移动签到标识获取成功", "每天 08:20 自动签到");
        return;
    }

    // 3. getScoreQuery：积分模板（静默）
    if (isScoreQuery(url)) {
        const tpl = { url, body: typeof $request.body === "string" ? $request.body : "", headers: filterHeaders(headers) };
        const next = JSON.stringify(tpl);
        if ($.getdata("cmcc_score") !== next) $.setdata(next, "cmcc_score");
        return;
    }
}

function handleResponse() {
    const url = ($response && $response.url) || ($request && $request.url) || "";
    if (!isAutoLogin(url)) return;
    const respHeaders = ($response && $response.headers) || {};
    const sc = getHeader(respHeaders, "set-cookie");
    if (!sc || !/JSESSIONID=/i.test(sc)) return;
    const merged = mergeSetCookie($.getdata("cmcc_cookie") || "", sc);
    if (merged && merged !== ($.getdata("cmcc_cookie") || "")) $.setdata(merged, "cmcc_cookie");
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
