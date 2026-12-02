/**
 * NodeLoc · 每日签到
 *
 * 抓取：用 Safari 打开 www.nodeloc.com 并登录（触发 Cookie 抓取脚本）
 * 签到：cron 定时自动签到
 *
 * 接口：GET https://www.nodeloc.com/api/v1/checkin（查状态）
 *       POST https://www.nodeloc.com/api/v1/checkin（领取，无 body）
 * 注意：登录接口 POST /api/v1/auth/login 要求人机验证，脚本无法自己登录，
 *       只能复用浏览器里登录好的会话 Cookie；会话过期要重新打开网站登录。
 *
 * @Author: Muse
 * @Updated: 2026-12-02
 *
 * ===== Loon =====
 * [MITM]
 * hostname = www.nodeloc.com
 * [Script]
 * cron "50 8 * * *" then script("https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/nodeloc/nodeloc.js") with tag="NodeLoc 签到",
 * img_url="https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/paperclip-checkin.png"
 *
 * ===== Surge =====
 * [MITM]
 * hostname = www.nodeloc.com
 * [Script]
 * NodeLoc签到 = type=cron,cronexp=50 8 * *
 * *,timeout=60,script-path=https://raw.githubusercontent.com/jiuyueqingcheng/Egern/main/app/nodeloc/nodeloc.js,img-url=https://raw.githubusercontent.com/MaYIHEI/pin/refs/heads/main/app/paperclip-checkin.png
 *
 */

const $ = new Env("NodeLoc");

// 签到合集开启「统一通知」时不单独弹通知,结果由签到汇总统一发送
$.merge = typeof $argument === "object" && !!$argument && $argument.merge === true;

if ($.merge) $.msg = (...a) => console.log(a.filter((x) => typeof x === "string" && x).join("\n"));

// 补签入口:请求 http://1.1.1.1/checkin/nodeloc 时现跑一次签到,跑完把本脚本的签到状态作为响应返回
const CHECKIN_RUN = typeof $request !== "undefined" && /^http:\/\/1\.1\.1\.1\/checkin\//.test($request.url);

if (CHECKIN_RUN) { const end = $.done.bind($); $.done = () => end({ response: { status: 200, headers: { "Content-Type": "application/json; charset=utf-8" }, body: $.getdata("nodeloc_status") || "{}" } }); }

const SCRIPT_VERSION = "2026-12-02.r1";

$.log("[INFO] 脚本版本 " + SCRIPT_VERSION);

const BASE = "https://www.nodeloc.com";

const UA_FALLBACK = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";

const cookie = $.getdata("nodeloc_cookie") || "";

if (!cookie) {
    saveStatus("none", "未抓取登录凭证");
    $.msg("NodeLoc", "🚫 缺少登录凭证", "请先用浏览器打开 www.nodeloc.com 并登录");
    $.done();
} else {
    doCheckin();
}

function ua() {
    return $.getdata("nodeloc_ua") || UA_FALLBACK;
}

function headers() {
    return {
        "Cookie": cookie,
        "User-Agent": ua(),
        "Accept": "application/json",
        "Origin": BASE,
        "Referer": BASE + "/",
        "X-Time-Zone": "Asia/Shanghai",
    };
}

function doCheckin() {
    $.get({
        url: BASE + "/api/v1/checkin",
        headers: headers(),
    }, (err, resp, data) => {
        const status = resp && resp.status;

        $.log("[INFO] status=" + status + " body=" + String(data).slice(0, 200));

        if (err) {
            saveStatus("fail", "网络错误");
            $.msg("NodeLoc", "❌ 网络错误", String(err));
            return $.done();
        }

        let res;

        try { res = JSON.parse(data); } catch (_) {
            saveStatus("fail", "响应异常 " + status);
            $.msg("NodeLoc", "❌ 响应异常", "status=" + status);
            return $.done();
        }

        if (status === 401 || (res.error && res.error.code === "unauthorized")) {
            saveStatus("cookie", "登录已过期，请重新打开网站登录");
            $.msg("NodeLoc", "⚠️ 登录已过期", "请用浏览器打开 www.nodeloc.com 重新登录");
            return $.done();
        }

        if (res.error) {
            saveStatus("fail", res.error.message || "状态查询失败");
            $.msg("NodeLoc", "❌ 状态查询失败", res.error.message || ("status=" + status));
            return $.done();
        }

        if (res.checked_in_today === true) {
            return finishOk("今日已签到");
        }

        claim();
    });
}

function claim() {
    const h = headers();

    // 写能量的接口要求带幂等键:每次调用给一个新的
    h["Idempotency-Key"] = uuid();

    $.post({
        url: BASE + "/api/v1/checkin",
        headers: h,
    }, (err, resp, data) => {
        const status = resp && resp.status;

        $.log("[INFO] claim status=" + status + " body=" + String(data).slice(0, 200));

        if (err) {
            saveStatus("fail", "网络错误");
            $.msg("NodeLoc", "❌ 网络错误", String(err));
            return $.done();
        }

        let res;

        try { res = JSON.parse(data); } catch (_) {
            saveStatus("fail", "响应异常 " + status);
            $.msg("NodeLoc", "❌ 响应异常", "status=" + status);
            return $.done();
        }

        if (status === 401 || (res.error && res.error.code === "unauthorized")) {
            saveStatus("cookie", "登录已过期，请重新打开网站登录");
            $.msg("NodeLoc", "⚠️ 登录已过期", "请用浏览器打开 www.nodeloc.com 重新登录");
            return $.done();
        }

        if (res.error) {
            if (res.error.code === "already_checked_in" || /已经签到|已签到|already/i.test(res.error.message || "")) {
                return finishOk("今日已签到");
            }

            saveStatus("fail", res.error.message || "签到失败");
            $.msg("NodeLoc", "❌ 签到失败", res.error.message || ("status=" + status));
            return $.done();
        }

        const points = res.points;
        const asset = typeof res.balance === "number" ? "能量 " + res.balance : undefined;

        saveStatus("ok", points != null ? "签到成功 +" + points + " 能量" : "签到成功", asset);
        $.msg("NodeLoc", "✅ 签到成功", asset || "");
        $.done();
    });
}

// 今日已签到时顺手查一下能量余额,当作资产展示
function finishOk(msg) {
    $.get({
        url: BASE + "/api/v1/me",
        headers: headers(),
    }, (err, resp, data) => {
        let asset;

        if (!err && resp && resp.status === 200) {
            try {
                const u = (JSON.parse(data) || {}).user || {};
                const b = u.balance != null ? u.balance : u.gamification_score;

                if (typeof b === "number" && Number.isFinite(b)) asset = "能量 " + b;
            } catch (_) {}
        }

        saveStatus("ok", msg, asset);
        $.msg("NodeLoc", "ℹ️ 今日已签到", asset || "");
        $.done();
    });
}

// Loon/Surge 的 JS 环境不一定有 crypto.randomUUID，自己拼一个 v4 格式的
function uuid() {
    const hex = "0123456789abcdef";
    let s = "";

    for (let i = 0; i < 36; i++) {
        if (i === 8 || i === 13 || i === 18 || i === 23) { s += "-"; continue; }
        if (i === 14) { s += "4"; continue; }
        if (i === 19) { s += hex[8 + Math.floor(Math.random() * 4)]; continue; }
        s += hex[Math.floor(Math.random() * 16)];
    }

    return s;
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

        try { old = JSON.parse($.getdata("nodeloc_status") || "null"); } catch (e) {}

        if (old && old.s === "ok" && !/^今日已/.test(old.msg) && day(old.t) === day(Date.now())) keep = old;
    }

    checkinReport("nodeloc_status", keep ? keepReward(keep, { s, msg, asset }) : { s, msg, asset }, { name: "NodeLoc", author: "Muse", run: "http://1.1.1.1/checkin/nodeloc", open: "https://www.nodeloc.com/" });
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
