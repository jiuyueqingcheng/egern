/**
 * My API · 登录凭证抓取
 *
 * 抓取：用 Safari 打开 myapi.286600.xyz 并登录，自动保存 access_token 和 new_api_refresh
 * （登录后控制台会请求 /api/user/self，请求头里带有 Authorization；登录接口的响应体里有
 * 新的 access_token，Set-Cookie 里有新的 new_api_refresh）
 *
 * @Author: Muse
 * @Updated: 2026-12-02
 *
 * ===== Loon =====
 * [MITM]
 * hostname = myapi.286600.xyz
 * [Script]
 * request if ${url} ~= /^https:\/\/myapi\.286600\.xyz\/api\/user\//i then
 * script("https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/myapi/myapi.cookie.js") with tag="My API Cookie",
 * img_url="https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/paperclip-cookie.png"
 * response if ${url} ~= /^https:\/\/myapi\.286600\.xyz\/api\/user\/login/i then
 * script("https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/myapi/myapi.cookie.js") with tag="My API 登录",
 * img_url="https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/paperclip-cookie.png", requires_body=true
 *
 * ===== Surge =====
 * [MITM]
 * hostname = myapi.286600.xyz
 * [Script]
 * My API Cookie =
 * type=http-request,pattern=^https://myapi\.286600\.xyz/api/user/,requires-body=false,max-size=0,script-path=https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/myapi/myapi.cookie.js,img-url=https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/paperclip-cookie.png
 * My API 登录 =
 * type=http-response,pattern=^https://myapi\.286600\.xyz/api/user/login,requires-body=true,max-size=0,script-path=https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/myapi/myapi.cookie.js,img-url=https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/paperclip-cookie.png
 *
 */

const $ = new Env("My API [Cookie]");

const TOKEN_KEY = "myapi_token";
const REFRESH_KEY = "myapi_refresh";
const SESSION_KEY = "myapi_session";
const UA_KEY = "myapi_ua";
const STATUS_KEY = "myapi_status";

(function main() {
    // 响应脚本:登录接口的响应体里有 access_token,Set-Cookie 里有 new_api_refresh
    if (typeof $response !== "undefined") {
        let token = "", refresh = "", sid = "";

        try {
            const j = JSON.parse($response.body || "");

            if (j && j.data) {
                token = j.data.access_token || "";

                const s = j.data.session || {};

                sid = s.id || s.sid || s.session_id || "";
            }
        } catch (e) {}

        refresh = getRefreshFromSetCookie($response.headers || {});
        saveAll(token, refresh, sid, "");
        $.done();
        return;
    }

    // 请求脚本:/api/user/* 请求头里有 Authorization 和 Cookie
    const h = ($request.headers || {});
    const auth = h["Authorization"] || h["authorization"] || "";
    const token = auth.replace(/^Bearer\s+/i, "").trim();
    const cookie = h["Cookie"] || h["cookie"] || "";
    const refresh = (cookie.match(/new_api_refresh=([^;]+)/) || [])[1] || "";
    const sid = h["X-Auth-Session"] || h["x-auth-session"] || "";
    const ua = (h["User-Agent"] || h["user-agent"] || "").trim();

    saveAll(token, refresh, sid, ua);
    $.done();
})();

function getRefreshFromSetCookie(headers) {
    const v = headers["set-cookie"] || headers["Set-Cookie"] || "";
    const list = Array.isArray(v) ? v : [v];

    for (const c of list) {
        const m = String(c).match(/new_api_refresh=([^;]+)/);

        if (m) return m[1];
    }

    return "";
}

function saveAll(token, refresh, sid, ua) {
    // 签到请求要和浏览器用同一个 UA,有变化就跟随保存
    if (ua && ua !== $.getdata(UA_KEY)) $.setdata(ua, UA_KEY);

    // refresh Cookie 会轮换,有变化就跟随保存(静默,不弹通知)
    if (refresh && refresh !== $.getdata(REFRESH_KEY)) $.setdata(refresh, REFRESH_KEY);

    if (sid && sid !== $.getdata(SESSION_KEY)) $.setdata(sid, SESSION_KEY);

    const old = $.getdata(TOKEN_KEY) || "";

    if (!token || token === old) return;

    $.setdata(token, TOKEN_KEY);
    $.setdata("", STATUS_KEY); // 新凭证待签到验证,先撤掉旧的签到结果
    $.msg("My API", "✅ My API 登录凭证获取成功", "");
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
