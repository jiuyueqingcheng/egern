/**
 * My API · 每日签到
 *
 * 抓取：用 Safari 打开 myapi.286600.xyz 并登录（触发 Cookie 抓取脚本）
 * 签到：cron 定时自动签到
 *
 * 接口：POST https://myapi.286600.xyz/api/user/checkin
 * 登录凭证过期时，用抓到的 new_api_refresh Cookie 调 /api/user/auth/refresh 换新的 access_token
 *
 * @Author: Muse
 * @Updated: 2026-12-02
 *
 * ===== Loon =====
 * [MITM]
 * hostname = myapi.286600.xyz
 * [Script]
 * cron "25 8 * * *" then script("https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/myapi/myapi.js") with tag="My API 签到",
 * img_url="https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/paperclip-checkin.png"
 *
 * ===== Surge =====
 * [MITM]
 * hostname = myapi.286600.xyz
 * [Script]
 * My API签到 = type=cron,cronexp=25 8 * *
 * *,timeout=60,script-path=https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/myapi/myapi.js,img-url=https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/paperclip-checkin.png
 *
 */

const $ = new Env("My API");

// 签到合集开启「统一通知」时不单独弹通知,结果由签到汇总统一发送
$.merge = typeof $argument === "object" && !!$argument && $argument.merge === true;

if ($.merge) $.msg = (...a) => console.log(a.filter((x) => typeof x === "string" && x).join("\n"));

// 补签入口:请求 http://1.1.1.1/checkin/myapi 时现跑一次签到,跑完把本脚本的签到状态作为响应返回
const CHECKIN_RUN = typeof $request !== "undefined" && /^http:\/\/1\.1\.1\.1\/checkin\//.test($request.url);

if (CHECKIN_RUN) { const end = $.done.bind($); $.done = () => end({ response: { status: 200, headers: { "Content-Type": "application/json; charset=utf-8" }, body: $.getdata("myapi_status") || "{}" } }); }

const SCRIPT_VERSION = "2026-12-02.r1";

$.log("[INFO] 脚本版本 " + SCRIPT_VERSION);

const BASE = "https://myapi.286600.xyz";

const UA_FALLBACK = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";

let token = $.getdata("myapi_token") || "";

if (!token) {
    saveStatus("none", "未抓取登录凭证");
    $.msg("My API", "🚫 缺少登录凭证", "请先用浏览器打开 myapi.286600.xyz 并登录");
    $.done();
} else {
    doCheckin(false);
}

function authHeaders() {
    return {
        "Authorization": "Bearer " + token,
        "User-Agent": $.getdata("myapi_ua") || UA_FALLBACK,
        "Content-Type": "application/json",
        "Accept": "application/json",
        "Origin": BASE,
        "Referer": BASE + "/console",
    };
}

function doCheckin(retried) {
    $.post({
        url: BASE + "/api/user/checkin",
        headers: authHeaders(),
        body: "{}",
    }, (err, resp, data) => {
        const status = resp && resp.status;

        $.log("[INFO] status=" + status + " body=" + String(data).slice(0, 200));

        if (err) {
            saveStatus("fail", "网络错误");
            $.msg("My API", "❌ 网络错误", String(err));
            return $.done();
        }

        // access_token 过期:用 refresh Cookie 换一个新的,再试一次
        if (status === 401 && !retried) {
            return refreshToken((ok) => {
                if (!ok) {
                    saveStatus("cookie", "登录已过期，请重新打开网站登录");
                    $.msg("My API", "⚠️ 登录已过期", "请用浏览器打开 myapi.286600.xyz 重新登录");
                    return $.done();
                }
                doCheckin(true);
            });
        }

        let res;

        try { res = JSON.parse(data); } catch (_) {
            saveStatus("fail", "响应异常 " + status);
            $.msg("My API", "❌ 响应异常", "status=" + status);
            return $.done();
        }

        const msg = res.message || "";

        if (res.success === true) {
            const quota = res.data && res.data.quota_awarded;

            saveStatus("ok", quota != null ? "签到成功 +" + quota + " 额度" : "签到成功");
            $.msg("My API", "✅ 签到成功", quota != null ? "获得额度 +" + quota : "");
        } else if (/Already checked in today|今天已签到/.test(msg)) {
            saveStatus("ok", "今日已签到");
            $.msg("My API", "ℹ️ 今日已签到", msg);
        } else if (/Check-in feature is not enabled|未开启签到/.test(msg)) {
            saveStatus("none", "本站未开启签到");
            $.msg("My API", "ℹ️ 本站未开启签到", "");
        } else if (/turnstile|人机验证/i.test(msg)) {
            saveStatus("fail", "签到需人机验证");
            $.msg("My API", "❌ 签到需人机验证", "请在浏览器里手动签到");
        } else {
            const relogin = /登录|login|unauthorized|token/i.test(msg) || status === 401;

            saveStatus(relogin ? "cookie" : "fail", msg || "签到失败");
            $.msg("My API", "❌ 签到失败", msg || "status=" + status);
        }

        $.done();
    });
}

// access_token 过期时用 new_api_refresh Cookie 换新的
function refreshToken(cb) {
    const refresh = $.getdata("myapi_refresh") || "";

    if (!refresh) return cb(false);

    const headers = {
        "Cookie": "new_api_refresh=" + refresh,
        "User-Agent": $.getdata("myapi_ua") || UA_FALLBACK,
        "Content-Type": "application/json",
        "Accept": "application/json",
        "Origin": BASE,
        "Referer": BASE + "/console",
    };
    const sid = $.getdata("myapi_session") || "";

    if (sid) headers["X-Auth-Session"] = sid;

    $.post({ url: BASE + "/api/user/auth/refresh", headers, body: "{}" }, (err, resp, data) => {
        if (err || !resp || resp.status !== 200) return cb(false);

        let res;

        try { res = JSON.parse(data); } catch (_) { return cb(false); }

        if (!res.success || !res.data || !res.data.access_token) return cb(false);

        token = res.data.access_token;
        $.setdata(token, "myapi_token");

        // refresh Cookie 会轮换:从响应 Set-Cookie 里保存新的
        const h = resp.headers || {};
        const setCookie = h["set-cookie"] || h["Set-Cookie"] || "";
        const list = Array.isArray(setCookie) ? setCookie : [setCookie];

        for (const c of list) {
            const m = String(c).match(/new_api_refresh=([^;]+)/);

            if (m) { $.setdata(m[1], "myapi_refresh"); break; }
        }

        $.log("[INFO] access_token 已刷新");
        cb(true);
    });
}

// 记录本次结果,供「签到汇总」:ok 正常 / cookie 需重新抓取 / fail 其他失败 / none 未使用
function saveStatus(s, msg, asset) {
    msg = String(msg).slice(0, 100);

    // 服务器明确表示登录过期的失败,按需要重新抓取处理
    if (s === "fail" && /过期|重新登录|未登录|请登录|登录失效|登录已失效|token\s*(失效|过期|无效)|not\s*login/i.test(msg)) s = "cookie";

    // 同一天已有带奖励的成功记录时,再次运行得到的「今日已签」不覆盖它的奖励文字,只合并本次的资产等信息
    let keep = null;

    if (s === "ok" && /^今日已/.test(msg)) {
        const day = (t) => new Date(t + 8 * 3600 * 1000).toISOString().slice(0, 10);

        let old = null;

        try { old = JSON.parse($.getdata("myapi_status") || "null"); } catch (e) {}

        if (old && old.s === "ok" && !/^今日已/.test(old.msg) && day(old.t) === day(Date.now())) keep = old;
    }

    checkinReport("myapi_status", keep ? keepReward(keep, { s, msg, asset }) : { s, msg, asset }, { name: "My API", author: "Muse", run: "http://1.1.1.1/checkin/myapi", open: "https://myapi.286600.xyz" });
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
