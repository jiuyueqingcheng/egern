/**
 * NodeLoc · 会话 Cookie 抓取
 *
 * 抓取：用 Safari 打开 www.nodeloc.com 并登录，自动保存会话 Cookie
 * （登录接口要求人机验证，脚本无法自己登录，只能复用浏览器里登录好的会话）
 *
 * @Author: Muse
 * @Updated: 2026-12-02
 *
 * ===== Loon =====
 * [MITM]
 * hostname = www.nodeloc.com
 * [Script]
 * request if ${url} ~= /^https:\/\/www\.nodeloc\.com\/api\/v1\//i then
 * script("https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/nodeloc/nodeloc.cookie.js") with tag="NodeLoc Cookie",
 * img_url="https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/paperclip-cookie.png"
 *
 * ===== Surge =====
 * [MITM]
 * hostname = www.nodeloc.com
 * [Script]
 * NodeLoc Cookie =
 * type=http-request,pattern=^https://www\.nodeloc\.com/api/v1/,requires-body=false,max-size=0,script-path=https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/nodeloc/nodeloc.cookie.js,img-url=https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/paperclip-cookie.png
 *
 */

const $ = new Env("NodeLoc [Cookie]");

const COOKIE_KEY = "nodeloc_cookie";
const UA_KEY = "nodeloc_ua";
const STATUS_KEY = "nodeloc_status";

(function main() {
    // 请求脚本:每次 API 请求头里有完整的会话 Cookie
    const h = ($request.headers || {});
    const cookie = (h["Cookie"] || h["cookie"] || "").trim();
    const ua = (h["User-Agent"] || h["user-agent"] || "").trim();

    // 签到请求要和浏览器用同一个 UA,有变化就跟随保存
    if (ua && ua !== $.getdata(UA_KEY)) $.setdata(ua, UA_KEY);

    const old = $.getdata(COOKIE_KEY) || "";

    if (!cookie || cookie === old) { $.done(); return; }

    $.setdata(cookie, COOKIE_KEY);

    // 会话 Cookie 会轮换,只有首次抓取或上次已过期时才弹通知并撤掉旧的签到结果
    let needNotify = !old;

    if (!needNotify) {
        try {
            const st = JSON.parse($.getdata(STATUS_KEY) || "null");

            needNotify = st && st.s === "cookie";
        } catch (e) {}
    }

    if (needNotify) {
        $.setdata("", STATUS_KEY); // 新凭证待签到验证,先撤掉旧的签到结果
        $.msg("NodeLoc", "✅ NodeLoc 登录凭证获取成功", "");
    }

    $.done();
})();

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
