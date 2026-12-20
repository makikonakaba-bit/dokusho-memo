// =====================================================
// ことのは：本の話をしながら、気づきを深める（声で答える）
// ・「ことのはと話す」を押すと、ことのはの窓（ポップアップ）がひらく。窓は上の帯をつかんで動かせる
// ・先に欄を選ばない。本の話をしているうちに気づきが出てきたら、ことのはが
//   「『不易』の気づきかもしれません」のように、５つの視点の名前をそっと添える
// ・対話は LINE のように：ことのはは左、自分は右。答えは「声で答える」で声に出す
// ・「まとめる」を押すと、ことのはが対話をまとめ、どの視点の欄に書くとよさそうかを添える。欄には入れない
//   → まとめはコピーして欄に貼りつけても、見ながら自分の言葉で書いてもよい
// ・ことのはの頼み方は、Netlify の係（netlify/edge-functions/kotonoha.js）の中にある
// =====================================================

const KOTO_URL = "/api/kotonoha";
let kotoCode = localStorage.getItem("koto-code") || "";   // 招待コード（一度入れたら、引き出しに覚えておく）
let kotoTalk = [];      // この本についての対話 [{ who: "koto"|"me"|"draft", text: "…", time: "10:05", field }]
let kotoBusy = false;   // ことのはが考えているあいだは true
let kotoFresh = null;   // いま届いたばかりの言葉（一文ずつ、そっと浮かび上がらせる。見せたら null）
let kotoBook = [];      // 本のタイトルを聞くあいだのやりとり [{ who: "me"|"koto", text, guess }]（タイトルが決まったら、からっぽ）
const KOTO_ICON = '<span class="koto-icon" aria-hidden="true"><img src="img/kotonoha.png" alt=""></span>';   // ことのはの顔（葉っぱ）

// 欄の名前（「比較」など）を、FIELDS から取り出す
function kotoFieldName(key) {
  for (let j = 0; j < FIELDS.length; j++) {
    if (FIELDS[j].key == key) return FIELDS[j].name;
  }
  return "";
}

// 今の時刻「10:05」
function kotoTime() {
  const t = new Date();
  return t.getHours() + ":" + String(t.getMinutes()).padStart(2, "0");
}

// ===== ことのはの窓（ページに1つだけ置く）=====
const kotoPanel = $(
  '<div class="koto" id="koto" role="dialog" aria-label="ことのはとの対話">' +
    '<div class="koto-head" title="ここをつかんで、窓を動かせます">' +
      KOTO_ICON +
      '<span class="koto-title">ことのは<small class="koto-field"></small></span>' +
      '<button class="koto-size" type="button">大きく</button>' +
      '<button class="koto-close" type="button" aria-label="とじる">×</button>' +
    '</div>' +
    '<div class="koto-log" aria-live="polite"></div>' +
    '<div class="koto-gate">' +
      '<p class="koto-gate-text">ことのはと話すには、招待コードを入れてください。</p>' +
      '<div class="koto-row">' +
        '<input type="password" id="koto-code" placeholder="招待コード" autocomplete="off">' +
        '<button class="koto-enter" type="button">入る</button>' +
      '</div>' +
    '</div>' +
    '<div class="koto-answer">' +
      '<button class="mic koto-mic" type="button" data-target="koto-answer">声で答える</button>' +
      '<div class="koto-row">' +
        '<textarea id="koto-answer" rows="1" placeholder="声で答えるか、ここに書く"></textarea>' +
        '<button class="koto-send" type="button">送る</button>' +
      '</div>' +
      '<button class="koto-draft" type="button">ここまでを、まとめてもらう</button>' +
    '</div>' +
  '</div>'
);
$("body").append(kotoPanel);
kotoPanel.hide();

// まとめの下に出す「書きにいく」ボタン（すすめる欄を先頭に、ほかの欄は小さく）
function kotoGotoButtons(field) {
  let html = '<div class="koto-row"><button class="koto-goto" type="button" data-field="' + field + '">「' + kotoFieldName(field) + '」の欄に書きにいく</button>' +
             '<button class="koto-more" type="button">もう少し話す</button></div>';
  html += '<p class="koto-other">ほかの欄に書く：';
  for (let j = 0; j < FIELDS.length; j++) {
    if (FIELDS[j].key == field) continue;
    html += '<button class="koto-goto koto-goto-small" type="button" data-field="' + FIELDS[j].key + '">' + FIELDS[j].name + '</button>';
  }
  return html + '</p>';
}

// ===== 対話を画面に並べる（LINE 風）=====
function kotoShow() {
  const log = kotoPanel.find(".koto-log");
  log.html("");
  const talk = kotoTalk;
  if (kotoPanel.hasClass("needbook")) {   // 本のタイトルがまだのときは、ことのはが吹き出しでたずねる
    log.append('<div class="koto-line koto-left">' + KOTO_ICON +
      '<div><span class="koto-name">ことのは</span><div class="koto-bubbles"><p class="koto-say koto-askbook">ことのはです。どの本について、お話ししましょうか。本のタイトルを、「声で答える」を押して話すか、書いて「送る」を押してください。</p></div></div></div>');
    for (let i = 0; i < kotoBook.length; i++) {
      const b = kotoBook[i];
      if (b.who == "me") {
        log.append('<div class="koto-line koto-right"><div class="koto-bubbles"><p class="koto-me">' + esc(b.text) + '</p></div></div>');
      } else {
        // タイトルのたしかめ：「はい」「ちがう」のボタンをつける（いちばん新しいときだけ）
        const buttons = b.guess && i == kotoBook.length - 1
          ? '<div class="koto-row"><button class="koto-goto koto-book-yes" type="button">はい、この本で</button><button class="koto-more koto-book-no" type="button">ちがう</button></div>' : "";
        log.append('<div class="koto-line koto-left">' + KOTO_ICON +
          '<div><span class="koto-name">ことのは</span><div class="koto-bubbles"><div class="koto-say koto-confirm"><p>' + esc(b.text) + '</p>' + buttons + '</div></div></div></div>');
      }
    }
  }
  for (let i = 0; i < talk.length; i++) {
    const t = talk[i];
    const time = '<span class="koto-time">' + (t.time || "") + '</span>';
    if (t.who == "koto") {
      const words = t === kotoFresh ? kotoSentences(t.text) : esc(t.text);
      log.append('<div class="koto-line koto-left">' + KOTO_ICON +
        '<div><span class="koto-name">ことのは</span><div class="koto-bubbles"><p class="koto-say">' + words + '</p>' + time + '</div></div></div>');
    } else if (t.who == "me") {
      log.append('<div class="koto-line koto-right"><div class="koto-bubbles">' + time + '<p class="koto-me">' + esc(t.text) + '</p></div></div>');
    } else if (t.who == "draft") {
      // ことのはのまとめ：コピーして欄に貼りつけられる
      const name = kotoFieldName(t.field);
      const tip = t.field == "impress"
        ? "この本を思い出す手がかりになりそうです。「ハイライト」の欄に、残してみてください。"
        : "「" + name + "」の気づきかもしれません。その欄に、残してみてください。";
      log.append('<div class="koto-line koto-left">' + KOTO_ICON +
        '<div><span class="koto-name">ことのは</span>' +
        '<div class="koto-memo' + (t === kotoFresh ? ' koto-fresh' : '') + '"><p class="koto-memo-head">ここまでのお話を、まとめてみました</p>' +
        '<p class="koto-memo-text">' + esc(t.text) + '</p>' +
        '<p class="koto-memo-tip">' + tip + 'コピーして貼りつけても、自分の言葉に直してもかまいません。</p>' +
        '<button class="koto-copy" type="button">まとめをコピー</button>' +
        kotoGotoButtons(t.field) +
        '</div></div></div>');
    }
  }
  if (kotoBusy) {
    log.append('<div class="koto-line koto-left koto-ma">' + KOTO_ICON +
      '<p class="koto-say koto-wait" aria-label="ことのはが、ことばを選んでいます"><span>・</span><span>・</span><span>・</span></p></div>');
  }
  kotoFresh = null;   // 一度見せたら、次からは、ふつうに出す
  // 自分が1回でも答えたら「まとめてもらう」を押せる
  const answered = talk.some(function (t) { return t.who == "me"; });
  kotoPanel.find(".koto-draft").prop("disabled", !answered || kotoBusy);
  kotoPanel.find(".koto-send").prop("disabled", kotoBusy);
  log.scrollTop(log.prop("scrollHeight"));   // いちばん新しい言葉が見えるように
}

// ことのはからのお知らせ（エラーなど）。対話の記録には入れない
function kotoNote(text) {
  const log = kotoPanel.find(".koto-log");
  log.append('<p class="koto-note">' + esc(text) + '</p>');
  log.scrollTop(log.prop("scrollHeight"));
}

// ===== 係（Netlify）に頼む =====
async function kotoAsk(mode) {
  const notes = {};
  for (let j = 0; j < FIELDS.length; j++) {
    notes[FIELDS[j].key] = $("#" + FIELDS[j].key).val();
  }
  const history = kotoTalk.filter(function (t) { return t.who != "draft"; });   // まとめは送らない
  return kotoFetch({
    mode: mode,               // "talk"（対話）か "draft"（まとめ）
    book: { title: $("#title").val(), author: $("#author").val() },
    notes: notes,
    history: history
  });
}

async function kotoFetch(body) {
  try {
    const res = await fetch(KOTO_URL, {
      method: "POST",
      headers: { "content-type": "application/json", "x-invite-code": encodeURIComponent(kotoCode) },
      body: JSON.stringify(body)
    });
    const text = await res.text();
    return JSON.parse(text.trim());   // 待っているあいだに届く空白を、のぞいて読む
  } catch (e) {
    return { error: "ことのはと、つながりませんでした。ネットにつながっているか、たしかめてください。" };
  }
}

// 招待コードがちがうとき：コードを忘れて、入れなおしてもらう
function kotoNeedCode(res) {
  if (res.code == "need_code" || res.code == "bad_code") {
    kotoCode = "";
    localStorage.removeItem("koto-code");
    kotoPanel.removeClass("needbook").addClass("locked");
    kotoPanel.find(".koto-gate .koto-gate-text").text(res.code == "bad_code" ? "招待コードがちがうようです。もう一度入れてください。" : "ことのはと話すには、招待コードを入れてください。");
    return true;
  }
  return false;
}

// ===== ことのはに、次の問いかけをしてもらう =====
async function kotoTalkNext() {
  kotoBusy = true;
  kotoShow();
  const talk = kotoTalk;
  const res = await kotoAsk("talk");
  kotoBusy = false;
  if (kotoNeedCode(res)) { kotoShow(); return; }
  if (talk != kotoTalk) return;     // 待っているあいだに、新しいメモに移っていたら、ここまで
  if (res.text) {
    kotoFresh = { who: "koto", text: res.text, time: kotoTime() };
    kotoTalk.push(kotoFresh);
  }
  kotoShow();
  if (res.error) kotoNote(res.error);
}

// 届いた言葉を、一文ずつ、少しずつ間をあけて浮かび上がらせる
function kotoSentences(text) {
  const parts = String(text).match(/[^。？！?!\n]+[。？！?!]*\n*|\n+/g) || [String(text)];
  let html = "";
  for (let i = 0; i < parts.length; i++) {
    html += '<span class="koto-sent" style="animation-delay:' + (0.2 + i * 1.3).toFixed(1) + 's">' + esc(parts[i]) + '</span>';
  }
  return html;
}

// ===== 「ことのはと話す」を押したとき =====
$("#write").on("click", ".koto-open", function () {
  if (kotoPanel.is(":visible") && !kotoPanel.hasClass("leaving")) {   // もう一度押したら、とじる
    kotoClose();
    return;
  }
  kotoPanel.stop(true, true).removeClass("leaving");   // 消えていくとちゅうなら、とめる
  micStop();
  $("#write .koto-open").addClass("on");
  kotoPanel.find(".koto-field").text($("#title").val().trim() ? "・『" + $("#title").val().trim() + "』" : "");
  kotoPanel.show();
  kotoKeepInside();
  $("#koto-answer").val("");
  if (kotoTalk.length == 0 && kotoBook.length == 0) {
    kotoBreathe(function () {         // はじめて話すときは、ひと呼吸してから
      kotoShow();
      kotoBegin();
    });
    return;
  }
  kotoShow();
  kotoBegin();
});

// ===== 話す前の、ひと呼吸 =====
// 窓の中で、ことのはが少し大きくなって（吸う）、ゆっくり小さくなって（吐く）、そっと消えていく。ことばはなし。
// 動きは css の koto-breath（11秒）。終わったら、ことのはが問いかける。葉っぱを押すと、すぐ対話へ
let kotoBreathTimer = null;
let kotoBreathDone = null;
function kotoBreathe(done) {
  kotoBreathStop();
  kotoBreathDone = done;
  kotoPanel.addClass("breathing");
  kotoPanel.find(".koto-log").html(
    '<div class="koto-breath" role="img" aria-label="話す前の、ひと呼吸">' +
      '<div class="koto-breath-leaf">' + KOTO_ICON + '</div>' +
    '</div>'
  );
  kotoBreathTimer = setTimeout(kotoBreathEnd, 11000);
}
function kotoBreathEnd() {
  if (!kotoPanel.hasClass("breathing")) return;
  const done = kotoBreathDone;
  kotoBreathStop();
  done();
}
function kotoBreathStop() {
  clearTimeout(kotoBreathTimer);
  kotoBreathDone = null;
  kotoPanel.removeClass("breathing");
}
kotoPanel.on("click", ".koto-breath", kotoBreathEnd);

// 対話をはじめる（招待コード → 本のタイトル → ことのはの最初の問い、の順にたしかめる）
function kotoBegin() {
  if (!kotoCode) {
    kotoPanel.removeClass("needbook").addClass("locked");   // コードを入れるまでは、答える欄をかくす
    kotoShow();
    $("#koto-code").focus();
    return;
  }
  kotoPanel.removeClass("locked");
  if ($("#title").val().trim() == "") {
    kotoPanel.addClass("needbook");   // タイトルがまだなら、ことのはが対話の中で聞く
    $("#koto-answer").attr("placeholder", "本のタイトル");
    kotoShow();
    $("#koto-answer").focus();
    return;
  }
  kotoPanel.removeClass("needbook");
  kotoBook = [];
  kotoPanel.find(".koto-field").text("・『" + $("#title").val().trim() + "』");
  kotoShow();                         // 本を聞いたやりとりを、けす
  $("#koto-answer").attr("placeholder", "声で答えるか、ここに書く");
  if (kotoTalk.length == 0) {
    kotoTalkNext();                   // はじめてなら、ことのはから問いかける
  }
}


// ===== 招待コードの「入る」=====
kotoPanel.on("click", ".koto-enter", async function () {
  const code = $("#koto-code").val().trim();
  if (code == "") return;
  kotoCode = code;
  const res = await kotoFetch({ check: true });
  if (kotoNeedCode(res)) return;
  if (res.error) { kotoNote(res.error); return; }
  localStorage.setItem("koto-code", code);
  $("#koto-code").val("");
  kotoBegin();
});
kotoPanel.on("keydown", "#koto-code", function (e) {
  if (e.key == "Enter") kotoPanel.find(".koto-enter").click();
});

// ===== 「送る」=====
kotoPanel.on("click", ".koto-send", function () {
  if (kotoBusy) return;
  micStop();                // 声を聞いている途中なら、止める
  const text = $("#koto-answer").val().trim();
  if (text == "") {
    kotoNote("「声で答える」を押して話すか、書いてから「送る」を押してください。");
    return;
  }
  $("#koto-answer").val("");
  kotoGrow();
  if (kotoPanel.hasClass("needbook")) {   // 本のタイトルの答え：ことのはが取り出して、たしかめる
    kotoAskTitle(text);
    return;
  }
  kotoTalk.push({ who: "me", text: text, time: kotoTime() });
  kotoTalkNext();
});

// ===== 「まとめてもらう」：対話をまとめ、どの視点の欄に書くとよさそうかを添えて見せる（欄には入れない）=====
kotoPanel.on("click", ".koto-draft", async function () {
  if (kotoBusy) return;
  micStop();
  kotoBusy = true;
  kotoShow();
  const talk = kotoTalk;
  const res = await kotoAsk("draft");
  kotoBusy = false;
  if (kotoNeedCode(res)) { kotoShow(); return; }
  if (talk != kotoTalk) return;
  if (res.text) {
    const field = kotoFieldName(res.field) ? res.field : "impress";   // 視点が分からなければ、ハイライトへ
    kotoFresh = { who: "draft", text: res.text, field: field, time: kotoTime() };
    kotoTalk.push(kotoFresh);
  }
  kotoShow();
  if (res.error) kotoNote(res.error);
});

// 「〇〇の欄に書きにいく」：その欄を開いて見えるところに出し、書けるようにする（窓はひらいたまま）
kotoPanel.on("click", ".koto-goto[data-field]", function () {
  const field = $(this).attr("data-field");
  lensOpen(field);
  const box = $("#" + field);
  if (window.matchMedia("(max-width: 600px)").matches) {
    // スマホでは窓が画面の下半分をおおうので、欄を画面の上の方に出す
    box.closest(".field")[0].scrollIntoView({ block: "start", behavior: "smooth" });
  } else {
    box[0].scrollIntoView({ block: "center", behavior: "smooth" });
  }
  box[0].focus({ preventScroll: true });
  box.addClass("koto-target");                          // 書く欄を、少しのあいだ光らせる
  setTimeout(function () { box.removeClass("koto-target"); }, 2000);
  kotoQuiet(box);
});

// ===== 書き写す前の静けさ =====
// 書きにいく欄のまわりが、そっと暗くなる。ことのはの窓も、少しうしろへ下がる。
// 欄には手書きの字で「ひと呼吸してから、ご自分の言葉で。」。書きはじめるか、6秒たつと、ゆっくり元にもどる
let kotoQuietTimer = null;
let kotoQuietBox = null;
function kotoQuiet(box, ph) {        // ph：静けさのあいだ、欄に出す言葉（なければ「ご自分の言葉で」）
  kotoQuietEnd(true);                 // 前の静けさが残っていたら、すぐ片づける
  kotoQuietBox = box;
  box.attr("data-ph", box.attr("placeholder") || "").attr("placeholder", ph || "ひと呼吸してから、ご自分の言葉で。");
  box.closest(".field").addClass("quiet-here");
  kotoPanel.addClass("quiet");
  $('<div class="quiet-veil" aria-hidden="true"></div>').appendTo("body").hide().fadeIn(900);
  box.on("input.quiet", function () { kotoQuietEnd(); });
  kotoQuietTimer = setTimeout(function () { kotoQuietEnd(); }, 6000);
}
function kotoQuietEnd(now) {
  clearTimeout(kotoQuietTimer);
  kotoPanel.removeClass("quiet");
  $(".quiet-veil").stop(true).fadeOut(now ? 0 : 1500, function () {
    $(this).remove();
    if (!$(".quiet-veil").length) $(".quiet-here").removeClass("quiet-here");
  });
  if (now) $(".quiet-here").removeClass("quiet-here");
  if (kotoQuietBox) {
    kotoQuietBox.off(".quiet").attr("placeholder", kotoQuietBox.attr("data-ph")).removeAttr("data-ph");
    if (!kotoQuietBox.attr("placeholder")) kotoQuietBox.removeAttr("placeholder");
    kotoQuietBox = null;
  }
}
$(document).on("mousedown touchstart", ".quiet-veil", function () { kotoQuietEnd(); });

// 「もう少し話す」
kotoPanel.on("click", ".koto-more", function () {
  $("#koto-answer").focus();
});

// ===== とじる =====
function kotoClose() {
  kotoBreathStop();
  kotoQuietEnd(true);
  micStop();
  kotoPanel.stop(true, true).removeClass("leaving").hide();
  $("#write .koto-open").removeClass("on");
}
kotoPanel.on("click", ".koto-close", kotoClose);

// 新しいメモを書きはじめるとき（書きとめた・直しはじめた）は、対話をからっぽにもどす
// fade が true（書きとめたとき）なら、ことのはがひとこと残して、窓がゆっくり消えていく
function kotoReset(fade) {
  kotoQuietEnd(true);
  micStop();
  $("#write .koto-open").removeClass("on");
  kotoTalk = [];
  kotoBook = [];
  if (fade && kotoPanel.is(":visible")) {
    const log = kotoPanel.find(".koto-log");
    log.append('<p class="koto-bye">書きとめました。<br>この対話も、メモといっしょに本だなへ。<br>またいつでも、続きを。</p>');
    log.scrollTop(log.prop("scrollHeight"));
    kotoPanel.addClass("leaving")                  // 消えていくあいだは、押せない
      .delay(1600)                                 // ひと呼吸おいてから
      .fadeOut(2400, function () { kotoPanel.removeClass("leaving"); });   // 吐く息のように、ゆっくり
  } else {
    kotoClose();
  }
}

// 「直す」：そのメモにしまってあった対話を、もどす（続きから話せる）
function kotoLoad(talk) {
  kotoReset();
  kotoTalk = (talk || []).map(function (t) { return Object.assign({}, t); });
}

// ===== 窓を、上の帯をつかんで動かす =====
let kotoDrag = null;   // 動かしているあいだだけ { x, y, left, top } が入る

// この jQuery は、指やマウスの位置を渡してくれないので、もとの出来事（originalEvent）から読む
kotoPanel.on("pointerdown", ".koto-head", function (event) {
  const e = event.originalEvent;
  if ($(e.target).closest("button").length) return;   // ×ボタンを押したときは、動かさない
  const box = kotoPanel[0].getBoundingClientRect();
  kotoDrag = { x: e.clientX, y: e.clientY, left: box.left, top: box.top };
  this.setPointerCapture(e.pointerId);
  kotoPanel.addClass("dragging");
});
kotoPanel.on("pointermove", ".koto-head", function (event) {
  const e = event.originalEvent;
  if (!kotoDrag) return;
  kotoMoveTo(kotoDrag.left + e.clientX - kotoDrag.x, kotoDrag.top + e.clientY - kotoDrag.y);
});
kotoPanel.on("pointerup pointercancel", ".koto-head", function () {
  if (!kotoDrag) return;
  kotoDrag = null;
  kotoPanel.removeClass("dragging");
  const box = kotoPanel[0].getBoundingClientRect();
  localStorage.setItem("koto-pos", JSON.stringify({ left: box.left, top: box.top }));   // 置いた場所を覚えておく
});

// 窓を (left, top) に置く。画面の外にはみ出さないようにする
function kotoMoveTo(left, top) {
  const w = kotoPanel.outerWidth();
  const h = kotoPanel.outerHeight();
  left = Math.min(Math.max(0, left), window.innerWidth - w);
  top = Math.min(Math.max(0, top), window.innerHeight - h);
  kotoPanel.css({ left: left + "px", top: top + "px", right: "auto", bottom: "auto" });
}

// ひらいたとき・画面の大きさが変わったとき：覚えている場所に置く（はみ出していたら、もどす）
function kotoKeepInside() {
  const saved = JSON.parse(localStorage.getItem("koto-pos") || "null");
  if (saved) {
    kotoMoveTo(saved.left, saved.top);
  } else {
    const box = kotoPanel[0].getBoundingClientRect();
    kotoMoveTo(box.left, box.top);
  }
}
$(window).on("resize", function () {
  if (kotoPanel.is(":visible")) kotoKeepInside();
});

// ===== 「まとめをコピー」：まとめの言葉をコピーして、欄に貼りつけられるように =====
// （対話の言葉も、ふつうにえらんでコピーできる）
kotoPanel.on("click", ".koto-copy", function () {
  const text = $(this).closest(".koto-memo").find(".koto-memo-text").text();
  const done = function () { kotoToast("コピーしました。欄に貼りつけられます。"); };
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(done, function () { kotoCopyOld(text) && done(); });
  } else if (kotoCopyOld(text)) {
    done();
  }
});
// 古いやり方：見えない欄に入れて、えらんでコピーする
function kotoCopyOld(text) {
  const box = $("<textarea>").val(text).css({ position: "fixed", top: 0, left: 0, opacity: 0 }).appendTo("body");
  box[0].select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
  box.remove();
  if (!ok) kotoToast("コピーできませんでした。言葉をえらんでコピーしてください。");
  return ok;
}

// 画面の下に、少しのあいだだけ出るお知らせ
const kotoToastBox = $('<p class="koto-toast" role="status"></p>').appendTo("body").hide();
let kotoToastTimer = null;
function kotoToast(text) {
  kotoToastBox.text(text).stop(true, true).fadeIn(150);
  clearTimeout(kotoToastTimer);
  kotoToastTimer = setTimeout(function () { kotoToastBox.fadeOut(300); }, 2600);
}

// ===== 「大きく」「小さく」：話の全体が見えるように、窓の大きさを切りかえる（覚えておく）=====
function kotoSetBig(big) {
  kotoPanel.toggleClass("big", big);
  kotoPanel.find(".koto-size").text(big ? "小さく" : "大きく");
  localStorage.setItem("koto-big", big ? "1" : "");
  if (kotoPanel.is(":visible")) kotoKeepInside();
  const log = kotoPanel.find(".koto-log");
  log.scrollTop(log.prop("scrollHeight"));
}
kotoSetBig(localStorage.getItem("koto-big") == "1");
kotoPanel.on("click", ".koto-size", function () {
  kotoSetBig(!kotoPanel.hasClass("big"));
});

// ===== 答える欄：話した（書いた）長さに合わせて、高くする =====
function kotoGrow() {
  const box = document.getElementById("koto-answer");
  box.style.height = "44px";
  box.style.height = Math.min(box.scrollHeight, 190) + "px";
  box.scrollTop = box.scrollHeight;   // いちばん新しい言葉が見えるように
}
kotoPanel.on("input", "#koto-answer", kotoGrow);

// ===== 本のタイトル：話した言葉から取り出して、「この本でよいですか？」とたしかめる =====
async function kotoAskTitle(said) {
  kotoBook.push({ who: "me", text: said });
  kotoBusy = true;
  kotoShow();
  const res = await kotoFetch({ mode: "title", said: said });
  kotoBusy = false;
  if (kotoNeedCode(res)) { kotoShow(); return; }
  let guess = res.text ? res.text.replace(/[『』「」。]/g, "").trim() : "";
  if (res.error) guess = said.replace(/[。、「」『』]/g, "").slice(0, 60);   // つながらないときは、話した言葉をそのまま
  if (guess == "" || guess == "なし") {
    kotoBook.push({ who: "koto", text: "ごめんなさい、本のタイトルがうまく聞きとれませんでした。タイトルだけを、もう一度話してください。" });
  } else {
    kotoBook.push({ who: "koto", text: "『" + guess + "』ですね。この本について、お話ししましょうか。", guess: guess });
  }
  kotoShow();
}

// 「はい、この本で」：上の「本のタイトル」欄に入れて、対話をはじめる
kotoPanel.on("click", ".koto-book-yes", function () {
  const last = kotoBook[kotoBook.length - 1];
  if (!last || !last.guess) return;
  $("#title").val(last.guess);
  kotoBegin();
});

// 「ちがう」：もう一度聞く
kotoPanel.on("click", ".koto-book-no", function () {
  kotoBook.push({ who: "koto", text: "わかりました。本のタイトルだけを、もう一度話してください。" });
  kotoShow();
  $("#koto-answer").focus();
});

// ===== 答える欄：Enter で「送る」（Shift+Enter は改行。日本語の変換を決める Enter では送らない）=====
kotoPanel.on("keydown", "#koto-answer", function (event) {
  const e = event.originalEvent;
  if (e.key != "Enter" || e.shiftKey || e.isComposing || e.keyCode == 229) return;
  event.preventDefault();
  kotoPanel.find(".koto-send").click();
});
