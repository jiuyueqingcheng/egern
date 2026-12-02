/**
 * 星驰API · 每日签到
 *
 * 抓取：用 Safari 打开 xingchiapi.com 并登录（触发 Cookie 抓取脚本）
 * 签到：cron 定时自动签到
 *
 * 接口：GET https://xingchiapi.com/api/v1/user/checkin（查状态）
 *       POST https://xingchiapi.com/api/v1/user/checkin（领取，无 body）
 * 凭证过期时用 refresh_token 调 POST /api/v1/auth/refresh 换新的 access_token
 *
 * @Author: Muse
 * @Updated: 2026-12-02
 *
 * ===== Loon =====
 * [MITM]
 * hostname = xingchiapi.com
 * [Script]
 * cron "45 8 * * *" then script("https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/xingchi/xingchi.js") with tag="星驰API 签到",
 * img_url="https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/paperclip-checkin.png"
 *
 * ===== Surge =====
 * [MITM]
 * hostname = xingchiapi.com
 * [Script]
 * 星驰API签到 = type=cron,cronexp=45 8 * *
 * *,timeout=60,script-path=https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/xingchi/xingchi.js,img-url=https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/paperclip-checkin.png
 *
 */

const $ = new Env("星驰API");

// 签到合集开启「统一通知」时不单独弹通知,结果由签到汇总统一发送
$.merge = typeof $argument === "object" && !!$argument && $argument.merge === true;

if ($.merge) $.msg = (...a) => console.log(a.filter((x) => typeof x === "string" && x).join("\n"));

// 补签入口:请求 http://1.1.1.1/checkin/xingchi 时现跑一次签到,跑完把本脚本的签到状态作为响应返回
const CHECKIN_RUN = typeof $request !== "undefined" && /^http:\/\/1\.1\.1\.1\/checkin\//.test($request.url);

if (CHECKIN_RUN) { const end = $.done.bind($); $.done = () => end({ response: { status: 200, headers: { "Content-Type": "application/json; charset=utf-8" }, body: $.getdata("xingchi_status") || "{}" } }); }

const SCRIPT_VERSION = "2026-12-02.r1";

$.log("[INFO] 脚本版本 " + SCRIPT_VERSION);

const BASE = "https://xingchiapi.com";

const UA_FALLBACK = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";

let token = $.getdata("xingchi_token") || "";

if (!token) {
    saveStatus("none", "未抓取登录凭证");
    $.msg("星驰API", "🚫 缺少登录凭证", "请先用浏览器打开 xingchiapi.com 并登录");
    $.done();
} else {
    doCheckin(false);
}

function ua() {
    return $.getdata("xingchi_ua") || UA_FALLBACK;
}

function authHeaders() {
    return {
        "Authorization": "Bearer " + token,
        "User-Agent": ua(),
        "Accept": "application/json",
        "Origin": BASE,
        "Referer": BASE + "/dashboard",
    };
}

// 本站接口信封:{code:0,data:{...}} 成功;{code:"...",message:"..."} 失败
function payload(res) {
    if (res && res.data && typeof res.data === "object" && !Array.isArray(res.data)) return res.data;

    return res;
}

function isOk(res) {
    return res && (res.code === 0 || res.success === true);
}

function doCheckin(retried) {
    $.get({
        url: BASE + "/api/v1/user/checkin",
        headers: authHeaders(),
    }, (err, resp, data) => {
        const status = resp && resp.status;

        $.log("[INFO] status=" + status + " body=" + String(data).slice(0, 200));

        if (err) {
            saveStatus("fail", "网络错误");
            $.msg("星驰API", "❌ 网络错误", String(err));
            return $.done();
        }

        // access_token 过期:用 refresh_token 换一个新的,再试一次
        if (status === 401 && !retried) {
            return refreshToken((ok) => {
                if (!ok) {
                    saveStatus("cookie", "登录已过期，请重新打开网站登录");
                    $.msg("星驰API", "⚠️ 登录已过期", "请用浏览器打开 xingchiapi.com 重新登录");
                    return $.done();
                }
                doCheckin(true);
            });
        }

        let res;

        try { res = JSON.parse(data); } catch (_) {
            saveStatus("fail", "响应异常 " + status);
            $.msg("星驰API", "❌ 响应异常", "status=" + status);
            return $.done();
        }

        if (!isOk(res)) {
            const relogin = status === 401 || /UNAUTHORIZED|未登录|登录/i.test(res.code || res.message || "");

            saveStatus(relogin ? "cookie" : "fail", res.message || "状态查询失败");
            $.msg("星驰API", "❌ 状态查询失败", res.message || ("status=" + status));
            return $.done();
        }

        const st = payload(res);

        if (st.enabled === false) {
            saveStatus("none", "本站未开启签到");
            $.msg("星驰API", "ℹ️ 本站未开启签到", "");
            return $.done();
        }

        if (st.claimed_today === true) {
            return finishOk("今日已签到");
        }

        claim();
    });
}

function claim() {
    $.post({
        url: BASE + "/api/v1/user/checkin",
        headers: authHeaders(),
    }, (err, resp, data) => {
        const status = resp && resp.status;

        $.log("[INFO] claim status=" + status + " body=" + String(data).slice(0, 200));

        if (err) {
            saveStatus("fail", "网络错误");
            $.msg("星驰API", "❌ 网络错误", String(err));
            return $.done();
        }

        let res;

        try { res = JSON.parse(data); } catch (_) {
            saveStatus("fail", "响应异常 " + status);
            $.msg("星驰API", "❌ 响应异常", "status=" + status);
            return $.done();
        }

        if (!isOk(res)) {
            if (res.code === "CHECKIN_ALREADY_CLAIMED" || /已经签到|已签到|already/i.test(res.message || "")) {
                return finishOk("今日已签到");
            }

            saveStatus("fail", res.message || "签到失败");
            $.msg("星驰API", "❌ 签到失败", res.message || ("status=" + status));
            return $.done();
        }

        const d = payload(res);
        const amount = d && d.amount;

        finishOk(amount != null ? "签到成功 +" + fmtAmount(amount) + " 额度" : "签到成功");
    });
}

// 成功/已签到后顺手查一下余额,当作资产展示
function finishOk(msg) {
    $.get({
        url: BASE + "/api/v1/user/profile",
        headers: authHeaders(),
    }, (err, resp, data) => {
        let asset;

        if (!err && resp && resp.status === 200) {
            try {
                const d = payload(JSON.parse(data));
                const b = d && d.balance;

                if (typeof b === "number" && Number.isFinite(b)) asset = "余额 $" + b.toFixed(2);
            } catch (_) {}
        }

        saveStatus("ok", msg, asset);
        $.msg("星驰API", msg === "今日已签到" ? "ℹ️ 今日已签到" : "✅ 签到成功", asset || "");
        $.done();
    });
}

// access_token 过期时用 refresh_token 换新的
function refreshToken(cb) {
    const refresh = $.getdata("xingchi_refresh") || "";

    if (!refresh) return cb(false);

    $.post({
        url: BASE + "/api/v1/auth/refresh",
        headers: {
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": ua(),
            "Origin": BASE,
            "Referer": BASE + "/dashboard",
        },
        body: JSON.stringify({ refresh_token: refresh }),
    }, (err, resp, data) => {
        if (err || !resp || resp.status !== 200) return cb(false);

        let res;

        try { res = JSON.parse(data); } catch (_) { return cb(false); }

        if (!isOk(res)) return cb(false);

        const d = payload(res);

        if (!d || !d.access_token) return cb(false);

        token = d.access_token;
        $.setdata(token, "xingchi_token");

        if (d.refresh_token) $.setdata(d.refresh_token, "xingchi_refresh");

        $.log("[INFO] access_token 已刷新");
        cb(true);
    });
}

function fmtAmount(a) {
    const n = Number(a);

    if (!Number.isFinite(n)) return String(a);

    return n.toFixed(2).replace(/\.?0+$/, "");
}

// 记录本次结果,供「签到汇总」:ok 正常 / cookie 需重新抓取 / fail 其他失败 / none 未使用
function saveStatus(s, msg, asset) {
    msg = String(msg).slice(0, 100);

    // 服务器明确表示登录过期的失败,按需要重新抓取处理
    if (s === "fail" && /过期|重新登录|未登录|请登录|登录失效|登录已失效|token\s*(失效|过期|无效)|not\s*login|UNAUTHORIZED/i.test(msg)) s = "cookie";

    // 同一天已有带奖励的成功记录时,再次运行得到的「今日已签」不覆盖它的奖励文字,只合并本次的资产等信息
    let keep = null;

    if (s === "ok" && /^今日已/.test(msg)) {
        const day = (t) => new Date(t + 8 * 3600 * 1000).toISOString().slice(0, 10);

        let old = null;

        try { old = JSON.parse($.getdata("xingchi_status") || "null"); } catch (e) {}

        if (old && old.s === "ok" && !/^今日已/.test(old.msg) && day(old.t) === day(Date.now())) keep = old;
    }

    checkinReport("xingchi_status", keep ? keepReward(keep, { s, msg, asset }) : { s, msg, asset }, { name: "星驰API", author: "Muse", run: "http://1.1.1.1/checkin/xingchi", open: "https://xingchiapi.com/dashboard" });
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
