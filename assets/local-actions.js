/* リハーサル用コピー専用のローカル応答スクリプト（試作A本体には無い加工）。
 *
 * 試作Aはサーバー機能（./actions への POST）で料金定義の取得と流れの保存を行う。
 * 静的公開では呼び出し先が無く、右パネルが「読み込んでいます…」のまま止まるため、
 * ここで fetch を横取りし、同じ応答形式（{data: ...}）を端末内で返す。
 *
 * - getPriceConfig / updatePriceConfig: 料金定義をローカルに同梱。
 *   金額は正本（label-audit-result-2026-11-27 の確定値、試作Aのサーバー側
 *   スキーマ初期値・実DBの行とも一致を確認済み）。
 *   updatePriceConfig の変更は localStorage に保存し、次回取得へ反映する。
 * - getSession / saveSession / clearSession: 端末内（localStorage）に保存する。
 *   本番のサーバー保存の代わりとして、リハーサルでも保存・再開が効く形にした。
 * - submitApplication: 申込み送信も端末内に控えを残して受付時刻を返す
 *   （本番ではサーバー側の台帳へ記録される部分）。
 * - 保存の失敗は成功として返さない（監査指摘 F-05 の修理）：saveSession と
 *   submitApplication は、localStorage への保存で例外が起きたら握りつぶさず、
 *   アクションのエラー応答（HTTP 500 + {error}）として返す。アプリ側は
 *   送信失敗の表示（受付は完了していません）や保存の失敗扱いになる。
 */
(function () {
  var PRICE_KEY = "rehearsal.priceConfig.v1";
  var SESSION_PREFIX = "rehearsal.flowSession.v1.";
  var DEFAULTS = {
    webPublish: 5000,
    webSupport: 10000,
    webSelfEdit: 50000,
    webLayoutFrom: 20000,
    webFixPerTime: 3000,
    webDomainYearly: 5000,
    webDomainSetup: 5000,
    webDomainTransfer: 5000,
    webPageAdd: 10000,
    webPageFrom: 30000,
    appA: 50000,
    appB: 80000,
    appC: 100000,
    appLinkOption: 50000,
    reservationBase: 500000,
    reservationMonthlyCap: 300
  };

  function loadConfig() {
    var out = {};
    var saved = null;
    try {
      var raw = localStorage.getItem(PRICE_KEY);
      if (raw) saved = JSON.parse(raw);
    } catch (e) {}
    for (var k in DEFAULTS) {
      out[k] =
        saved && typeof saved[k] === "number" && isFinite(saved[k])
          ? saved[k]
          : DEFAULTS[k];
    }
    return out;
  }

  function jsonResponse(data) {
    return new Response(JSON.stringify({ data: data }), {
      status: 200,
      headers: { "content-type": "application/json" }
    });
  }

  function errorResponse(err) {
    return new Response(
      JSON.stringify({
        error: String((err && err.message) || err || "action failed")
      }),
      {
        status: 500,
        headers: { "content-type": "application/json" }
      }
    );
  }

  function handleAction(action, args) {
    args = args || {};
    switch (action) {
      case "getPriceConfig":
        return { config: loadConfig() };
      case "updatePriceConfig": {
        var cfg = loadConfig();
        for (var k in DEFAULTS) {
          if (typeof args[k] === "number" && isFinite(args[k])) cfg[k] = args[k];
        }
        try {
          localStorage.setItem(PRICE_KEY, JSON.stringify(cfg));
        } catch (e) {}
        return { config: cfg };
      }
      case "getSession": {
        var s = null;
        try {
          var raw = localStorage.getItem(
            SESSION_PREFIX + String(args.deviceToken || "")
          );
          if (raw) s = JSON.parse(raw);
        } catch (e) {}
        return { session: s };
      }
      case "saveSession": {
        /* 保存に失敗した時は成功を返さない（F-05）。例外はそのまま投げ、
           fetch の横取り側でエラー応答に変換する。 */
        localStorage.setItem(
          SESSION_PREFIX + String(args.deviceToken || ""),
          JSON.stringify({
            answersJson: args.answersJson,
            currentLayer: args.currentLayer,
            savedAt: new Date().toISOString()
          })
        );
        return { ok: true };
      }
      case "submitApplication": {
        /* 申込みの送信（決済確定後）。本番ではサーバーの台帳へ記録される。
           リハーサルでは端末内に控えを残し、受付時刻を返す。
           控えを残せなかった時は成功を返さない（F-05）。例外はそのまま投げ、
           fetch の横取り側でエラー応答に変換する。 */
        var key = "rehearsal.applications.v1";
        var list = JSON.parse(localStorage.getItem(key) || "[]");
        if (!Array.isArray(list)) throw new Error("application store is broken");
        list.push({
          branch: args.branch,
          summary: args.summary,
          amount: args.amount,
          receivedAt: new Date().toISOString()
        });
        localStorage.setItem(key, JSON.stringify(list));
        return { ok: true, receivedAt: new Date().toISOString() };
      }
      case "clearSession": {
        try {
          localStorage.removeItem(
            SESSION_PREFIX + String(args.deviceToken || "")
          );
        } catch (e) {}
        return { ok: true };
      }
    }
    return null;
  }

  var origFetch = window.fetch;
  window.fetch = function (input, init) {
    try {
      var url =
        typeof input === "string" ? input : (input && input.url) || "";
      var method =
        (init && init.method) || (input && input.method) || "GET";
      if (
        /\/actions([?#]|$)/.test(url) &&
        String(method).toUpperCase() === "POST" &&
        init &&
        typeof init.body === "string"
      ) {
        var payload = JSON.parse(init.body);
        var data;
        try {
          data = handleAction(payload.action, payload.args);
        } catch (err) {
          /* 保存の失敗など、アクション側の失敗は成功として返さず、
             エラー応答にする（F-05）。通常の fetch へは逃がさない。 */
          return Promise.resolve(errorResponse(err));
        }
        if (data !== null) return Promise.resolve(jsonResponse(data));
      }
    } catch (e) {
      /* 横取りに失敗したら通常の fetch に任せる */
    }
    return origFetch.apply(this, arguments);
  };
})();
