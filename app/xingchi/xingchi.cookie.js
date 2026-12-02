/**
 * 星驰API · 登录凭证抓取
 *
 * 抓取：用 Safari 打开 xingchiapi.com 并登录，自动保存 access_token 和 refresh_token
 * （登录接口的响应体里有 access_token 和 refresh_token；
 * 之后每次 API 请求头里的 Authorization 也是 access_token；
 * 浏览器自动续期时会调 /api/v1/auth/refresh，请求体里有 refresh_token）
 *
 * @Author: Muse
 * @Updated: 2026-12-02
 *
 * ===== Loon =====
 * [MITM]
 * hostname = xingchiapi.com
 * [Script]
 * request if ${url} ~= /^https:\/\/xingchiapi\.com\/api\/v1\//i then
 * script("https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/xingchi/xingchi.cookie.js") with tag="星驰API Cookie",
 * img_url="https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/paperclip-cookie.png"
 * request if ${url} ~= /^https:\/\/xingchiapi\.com\/api\/v1\/auth\/refresh/i then
 * script("https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/xingchi/xingchi.cookie.js") with tag="星驰API Refresh",
 * img_url="https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/paperclip-cookie.png", requires_body=true
 * response if ${url} ~= /^https:\/\/xingchiapi\.com\/api\/v1\/auth\/login/i then
 * script("https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/xingchi/xingchi.cookie.js") with tag="星驰API 登录",
 * img_url="https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/paperclip-cookie.png", requires_body=true
 *
 * ===== Surge =====
 * [MITM]
 * hostname = xingchiapi.com
 * [Script]
 * 星驰API Cookie =
 * type=http-request,pattern=^https://xingchiapi\.com/api/v1/,requires-body=false,max-size=0,script-path=https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/xingchi/xingchi.cookie.js,img-url=https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/paperclip-cookie.png
 * 星驰API Refresh =
 * type=http-request,pattern=^https://xingchiapi\.com/api/v1/auth/refresh,requires-body=true,max-size=0,script-path=https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/xingchi/xingchi.cookie.js,img-url=https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/paperclip-cookie.png
 * 星驰API 登录 =
 * type=http-response,pattern=^https://xingchiapi\.com/api/v1/auth/login,requires-body=true,max-size=0,script-path=https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/xingchi/xingchi.cookie.js,img-url=https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/paperclip-cookie.png
 *
 */

const $ = new Env("星驰API [Cookie]");

const TOKEN_KEY = "xingchi_token";
const REFRESH_KEY = "xingchi_refresh";
const UA_KEY = "xingchi_ua";
const STATUS_KEY = "xingchi_status";

(function main() {
    // 响应脚本:登录接口的响应体里有 access_token 和 refresh_token
    if (typeof $response !== "undefined") {
        let token = "", refresh = "";

        try {
            const j = JSON.parse($response.body || "");
            const d = (j && j.data && typeof j.data === "object") ? j.data : j;

            token = (d && d.access_token) || "";
            refresh = (d && d.refresh_token) || "";
        } catch (e) {}

        saveAll(token, refresh, "");
        $.done();
        return;
    }

    // 请求脚本:每次 API 请求头里有 Authorization: Bearer <access_token>
    const h = ($request.headers || {});
    const auth = h["Authorization"] || h["authorization"] || "";
    const token = auth.replace(/^Bearer\s+/i, "").trim();
    const ua = (h["User-Agent"] || h["user-agent"] || "").trim();

    // 浏览器自动续期时调 /api/v1/auth/refresh，请求体里有 refresh_token
    let refresh = "";

    if (/\/api\/v1\/auth\/refresh/i.test($request.url || "")) {
        try {
            const j = JSON.parse($request.body || "");

            refresh = (j && j.refresh_token) || "";
        } catch (e) {}
    }

    saveAll(token, refresh, ua);
    $.done();
})();

function saveAll(token, refresh, ua) {
    // 签到请求要和浏览器用同一个 UA,有变化就跟随保存
    if (ua && ua !== $.getdata(UA_KEY)) $.setdata(ua, UA_KEY);

    // refresh_token 有变化就跟随保存(静默,不弹通知)
    if (refresh && refresh !== $.getdata(REFRESH_KEY)) $.setdata(refresh, REFRESH_KEY);

    const old = $.getdata(TOKEN_KEY) || "";

    if (!token || token === old) return;

    $.setdata(token, TOKEN_KEY);

    // access_token 会自动轮换,只有首次抓取或上次已过期时才弹通知并撤掉旧的签到结果
    let needNotify = !old;

    if (!needNotify) {
        try {
            const st = JSON.parse($.getdata(STATUS_KEY) || "null");

            needNotify = st && st.s === "cookie";
        } catch (e) {}
    }

    if (needNotify) {
        $.setdata("", STATUS_KEY); // 新凭证待签到验证,先撤掉旧的签到结果
        $.msg("星驰API", "✅ 星驰API 登录凭证获取成功", "");
    }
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
