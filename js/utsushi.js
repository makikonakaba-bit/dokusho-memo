// ===== 書き写す =====
// 「読む」は言葉を吸うこと、「書く」は吐くこと。そのあいだをつなぐ、いちばん簡単なことが「書き写す」。
// ・ハイライトの付箋の中の「心が動いた文章を、書き写す」を押すと、欄がひらく
// ・ひらくときは、まわりが少し静かになる（kotonoha.js の kotoQuiet を使う）
// ・ここは自分の手で打ち込む場所なので、コピーした文章の貼りつけはできない

// 欄をひらく・とじる
function utsushiOpen(open) {
  $("#utsushi-field").prop("hidden", !open);
  $(".utsushi-open").attr("aria-expanded", open ? "true" : "false").prop("hidden", open);
}

// 書いてあれば開き、空ならとじる（書きとめた・直しはじめたとき）
function utsushiSync() {
  const has = $("#utsushi").val().trim() != "" || $("#utsushi-page").val().trim() != "";
  utsushiOpen(has);
}

// 「心が動いた文章を、書き写す」を押したとき
$(".utsushi-open").on("click", function () {
  utsushiOpen(true);
  const box = $("#utsushi");
  box[0].focus({ preventScroll: true });
  box[0].scrollIntoView({ block: "center", behavior: "smooth" });
  kotoQuiet(box, "本をひらいて、ひと呼吸。それから、一字ずつ。");
});

// 貼りつけ・ひっぱって落とす、はしない。かわりに、ひとこと
let utsushiNoteTimer = null;
$("#utsushi").on("paste drop", function (e) {
  e.preventDefault();
  $(".utsushi-note").text("ここは、自分の手で打ち込む場所です。一字ずつ、どうぞ。");
  clearTimeout(utsushiNoteTimer);
  utsushiNoteTimer = setTimeout(function () { $(".utsushi-note").text(""); }, 4000);
});
