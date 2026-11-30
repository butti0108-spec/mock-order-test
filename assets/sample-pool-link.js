/* リハーサル用コピー専用：見本選びの場面で実プール（/samples/）への導線を出す。
 *
 * 試作A本体の見本カードは試作用の代表見本のままなので、見本を選ぶ場面が
 * 画面に出ている間だけ、右下に「実際の見本64件から選ぶ」リンクを浮かせる。
 * 選択ページ側（samples/index.html の控えスクリプト）が localStorage に
 * 控えた見本があれば、リンクの文言を「選択ページで選んだ見本：◯◯」に変える。
 * React が管理する DOM には触らず、body 直下の自前要素だけで完結させる。
 */
(function () {
  var PICK_KEY = "rehearsal.samplePick.v1";
  var box = null;
  var link = null;

  function getPick() {
    try {
      var raw = localStorage.getItem(PICK_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function ensure() {
    if (box) return box;
    box = document.createElement("div");
    box.id = "rehearsal-sample-pool";
    box.style.cssText =
      "position:fixed;left:12px;right:12px;bottom:84px;z-index:90;display:none;";
    /* 広い画面では左の対話パネルの選択肢に重ならないよう、右側の領域だけに置く。
       左パネル幅は 300/400/440px（ブレークポイントで変動）ため、それより右に寄せる。 */
    var mq = document.createElement("style");
    mq.textContent =
      "@media (min-width:1024px){#rehearsal-sample-pool{left:412px !important}}" +
      "@media (min-width:1280px){#rehearsal-sample-pool{left:452px !important}}";
    document.head.appendChild(mq);
    link = document.createElement("a");
    link.href = "./samples/index.html";
    link.target = "_blank";
    link.rel = "noopener";
    link.style.cssText =
      "display:block;text-align:center;background:#C67C2E;color:#fff;" +
      "font-weight:700;font-size:15px;line-height:1.45;padding:13px 14px;" +
      "border-radius:12px;text-decoration:none;" +
      "box-shadow:0 4px 14px rgba(0,0,0,.28);";
    box.appendChild(link);
    document.body.appendChild(box);
    return box;
  }

  function sceneOpen() {
    if (!document.body || !document.body.innerText) return false;
    /* 左の見本レイヤーが開いている時だけ出す（右パネルのステップ表示は
       常時出ているため、それを条件にするとバーが残り続けてしまう）。 */
    if (document.body.innerText.indexOf("この見本で作る") >= 0) return true;
    var els = document.querySelectorAll("div,span,p,h1,h2,h3");
    for (var i = 0; i < els.length; i++) {
      if (els[i].textContent && els[i].textContent.trim() === "見本を選ぶ")
        return true;
    }
    return false;
  }

  function update() {
    var el = ensure();
    if (!sceneOpen()) {
      el.style.display = "none";
      return;
    }
    var pick = getPick();
    link.textContent = pick && pick.name
      ? "選択ページで選んだ見本：" + pick.name + "（タップで選び直せます）"
      : "実際の見本64件から選ぶ ›";
    el.style.display = "block";
  }

  var scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(function () {
      scheduled = false;
      update();
    }, 120);
  }

  function start() {
    ensure();
    new MutationObserver(schedule).observe(document.body, {
      childList: true,
      subtree: true
    });
    window.addEventListener("storage", update);
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    update();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
