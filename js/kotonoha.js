// =====================================================
// ことのは：欄ごとに、声で対話しながら考えを深める
// ・各欄の「ことのはと話す」を押すと、その欄の下に対話の窓がひらく
// ・ことのはが問いかけ → 声で答える（「声で答える」ボタン）→ 送る、をくり返す
// ・「欄にまとめる」で、対話から下書きを作り、欄に入れる（そのあと自分の言葉に整える）
// ・ことのはの頼み方は、Netlify の係（netlify/edge-functions/kotonoha.js）の中にある
// =====================================================

const KOTO_URL = "/api/kotonoha";
let kotoCode = localStorage.getItem("koto-code") || "";   // 招待コード（一度入れたら、引き出しに覚えておく）
let kotoTalk = {};      // 欄ごとの対話 { compare: [{ who: "koto", text: "…" }, { who: "me", text: "…" }], … }
let kotoField = null;   // いま対話している欄（していないときは null）
let kotoBusy = false;   // ことのはが考えているあいだは true

// ===== 対話の窓（1つだけ作って、押された欄へ動かして使う）=====
const kotoPanel = $(
  '<div class="koto" id="koto">' +
    '<div class="koto-log" aria-live="polite"></div>' +
    '<div class="koto-book">' +
      '<p class="koto-say"><span class="koto-name">ことのは</span>こんにちは。どの本について話しましょうか？</p>' +
      '<div class="koto-row">' +
        '<input type="text" id="koto-title" placeholder="本のタイトル">' +
        '<button class="koto-start" type="button">はじめる</button>' +
      '</div>' +
    '</div>' +
    '<div class="koto-gate">' +
      '<p class="koto-gate-text">ことのはと話すには、招待コードを入れてください。</p>' +
      '<div class="koto-row">' +
        '<input type="password" id="koto-code" placeholder="招待コード" autocomplete="off">' +
        '<button class="koto-enter" type="button">入る</button>' +
      '</div>' +
    '</div>' +
    '<div class="koto-answer">' +
      '<textarea id="koto-answer" placeholder="「声で答える」を押して、声に出して答えてみましょう（書いても大丈夫です）"></textarea>' +
      '<div class="koto-row">' +
        '<button class="mic koto-mic" type="button" data-target="koto-answer">声で答える</button>' +
        '<button class="koto-send" type="button">送る</button>' +
      '</div>' +
    '</div>' +
    '<div class="koto-foot">' +
      '<button class="koto-draft" type="button">欄にまとめる</button>' +
      '<button class="koto-close" type="button">とじる</button>' +
    '</div>' +
  '</div>'
);

// ===== 各欄の見出しの横に「ことのはと話す」ボタンを足す =====
$("#write .label-row").each(function () {
  const mic = $(this).find(".mic");
  const field = mic.attr("data-target");
  mic.wrap('<span class="label-tools"></span>');   // 「ことのはと話す」と「話す」を、右に並べる箱
  mic.before('<button class="koto-btn" type="button" data-field="' + field + '">ことのはと話す</button>');
});

// ===== 対話を画面に並べる =====
function kotoShow() {
  const log = kotoPanel.find(".koto-log");
  log.html("");
  const talk = kotoTalk[kotoField] || [];
  for (let i = 0; i < talk.length; i++) {
    const t = talk[i];
    if (t.who == "koto") {
      log.append('<p class="koto-say"><span class="koto-name">ことのは</span>' + esc(t.text) + '</p>');
    } else {
      log.append('<p class="koto-me">' + esc(t.text) + '</p>');
    }
  }
  if (kotoBusy) {
    log.append('<p class="koto-say koto-wait"><span class="koto-name">ことのは</span>考えています…</p>');
  }
  // 自分が1回でも答えたら「欄にまとめる」を押せる
  const answered = talk.some(function (t) { return t.who == "me"; });
  kotoPanel.find(".koto-draft").prop("disabled", !answered || kotoBusy);
  kotoPanel.find(".koto-send").prop("disabled", kotoBusy);
  log.scrollTop(log.prop("scrollHeight"));   // いちばん新しい言葉が見えるように
}

// ことのはからのお知らせ（エラーなど）。対話の記録には入れない
function kotoNote(text) {
  kotoPanel.find(".koto-log").append('<p class="koto-note">' + esc(text) + '</p>');
}

// ===== 係（Netlify）に頼む =====
async function kotoAsk(mode) {
  const notes = {};
  for (let j = 0; j < FIELDS.length; j++) {
    notes[FIELDS[j].key] = $("#" + FIELDS[j].key).val();
  }
  const body = {
    mode: mode,               // "talk"（対話）か "draft"（下書き）
    field: kotoField,
    book: { title: $("#title").val(), author: $("#author").val() },
    notes: notes,
    history: kotoTalk[kotoField] || []
  };
  return kotoFetch(body);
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
    kotoPanel.addClass("locked");
    kotoPanel.find(".koto-gate-text").text(res.code == "bad_code" ? "招待コードがちがうようです。もう一度入れてください。" : "ことのはと話すには、招待コードを入れてください。");
    return true;
  }
  return false;
}

// ===== ことのはに、次の問いかけをしてもらう =====
async function kotoTalkNext() {
  kotoBusy = true;
  kotoShow();
  const field = kotoField;
  const res = await kotoAsk("talk");
  kotoBusy = false;
  if (kotoNeedCode(res)) { kotoShow(); return; }
  if (res.text) {
    kotoTalk[field].push({ who: "koto", text: res.text });
  }
  if (kotoField != field) return;   // 待っているあいだに、別の欄に移っていたら、ここまで
  kotoShow();
  if (res.error) kotoNote(res.error);
  if (res.text) $("#koto-answer").focus();
}

// ===== 「ことのはと話す」を押したとき =====
$("#write").on("click", ".koto-btn", function () {
  const field = $(this).attr("data-field");
  if (kotoField == field && kotoPanel.is(":visible")) {   // もう一度押したら、とじる
    kotoClose();
    return;
  }
  kotoField = field;
  if (!kotoTalk[field]) kotoTalk[field] = [];
  $("#write .koto-btn").removeClass("on");
  $(this).addClass("on");

  $("#" + field).before(kotoPanel);   // その欄の書くところの、すぐ上に窓を出す
  kotoPanel.show();
  $("#koto-answer").val("");
  kotoShow();
  kotoBegin();
});

// 対話をはじめる（本のタイトル → 招待コード → ことのはの最初の問い、の順にたしかめる）
function kotoBegin() {
  if ($("#title").val().trim() == "") {
    kotoPanel.addClass("needbook");   // タイトルがまだなら、窓の中で聞く
    $("#koto-title").val("").focus();
    return;
  }
  kotoPanel.removeClass("needbook");
  if (!kotoCode) {
    kotoPanel.addClass("locked");     // コードを入れるまでは、答える欄をかくす
    $("#koto-code").focus();
    return;
  }
  kotoPanel.removeClass("locked");
  if (kotoTalk[kotoField].length == 0) {
    kotoTalkNext();                   // はじめての欄なら、ことのはから問いかける
  }
}

// 「はじめる」：窓の中で入れたタイトルを、上の「本のタイトル」欄にも入れる
kotoPanel.on("click", ".koto-start", function () {
  const title = $("#koto-title").val().trim();
  if (title == "") { $("#koto-title").focus(); return; }
  $("#title").val(title);
  kotoBegin();
});
kotoPanel.on("keydown", "#koto-title", function (e) {
  if (e.key == "Enter") kotoPanel.find(".koto-start").click();
});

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
  kotoPanel.removeClass("locked");
  if (kotoTalk[kotoField].length == 0) {
    kotoTalkNext();
  } else {
    kotoShow();
  }
});
kotoPanel.on("keydown", "#koto-code", function (e) {
  if (e.key == "Enter") kotoPanel.find(".koto-enter").click();
});

// ===== 「送る」=====
kotoPanel.on("click", ".koto-send", function () {
  if (kotoBusy) return;
  if (rec) rec.stop();                // 声を聞いている途中なら、止める
  const text = $("#koto-answer").val().trim();
  if (text == "") {
    kotoNote("「声で答える」を押して話すか、ここに書いてから「送る」を押してください。");
    return;
  }
  kotoTalk[kotoField].push({ who: "me", text: text });
  $("#koto-answer").val("");
  kotoTalkNext();
});

// ===== 「欄にまとめる」：対話から下書きを作る =====
kotoPanel.on("click", ".koto-draft", async function () {
  if (kotoBusy) return;
  if (rec) rec.stop();
  kotoBusy = true;
  kotoShow();
  const field = kotoField;
  const res = await kotoAsk("draft");
  kotoBusy = false;
  if (kotoNeedCode(res)) { kotoShow(); return; }
  if (kotoField != field) return;
  kotoShow();
  if (res.error) { kotoNote(res.error); return; }

  const box = $('<div class="koto-proposal"><p class="koto-proposal-head">ことのはがまとめた下書き</p><p class="koto-proposal-text"></p>' +
    '<div class="koto-row"><button class="koto-put" type="button">欄に入れる</button><button class="koto-more" type="button">もう少し話す</button></div></div>');
  box.find(".koto-proposal-text").text(res.text);
  box.attr("data-text", res.text);
  kotoPanel.find(".koto-log").append(box);
  kotoPanel.find(".koto-log").scrollTop(kotoPanel.find(".koto-log").prop("scrollHeight"));
});

// 「欄に入れる」：下書きを欄に足して、窓をとじる
kotoPanel.on("click", ".koto-put", function () {
  const draft = $(this).closest(".koto-proposal").attr("data-text");
  const box = $("#" + kotoField);
  const now = box.val();
  box.val(now == "" ? draft : now + "\n" + draft);   // 書いてあったら、その下に足す
  const field = kotoField;
  kotoClose();
  $("#" + field).focus();
  $("#reply").html("ことのはとの対話を、欄に入れました。声に出して読み、自分の言葉に整えてみてください。");
});

// 「もう少し話す」：下書きを消して、対話にもどる
kotoPanel.on("click", ".koto-more", function () {
  $(this).closest(".koto-proposal").remove();
  $("#koto-answer").focus();
});

// ===== とじる =====
function kotoClose() {
  if (rec) rec.stop();
  kotoPanel.hide();
  $("#write .koto-btn").removeClass("on");
  kotoField = null;
}
kotoPanel.on("click", ".koto-close", kotoClose);

// 新しいメモを書きはじめるとき（書きとめた・直しはじめた）は、対話をからっぽにもどす
function kotoReset() {
  kotoClose();
  kotoTalk = {};
}

kotoPanel.hide();
