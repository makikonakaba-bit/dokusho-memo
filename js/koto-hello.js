// =====================================================
// ことのはのあいさつ（イノチAI のしくみを、図書館の司書に）
// ・時間帯で8つに分けて、ぜんぶで35通り。日ごとに順番にかわる
//   （同じ日の同じ時間帯は、ひらきなおしても同じ言葉。毎回かわると落ちつかないので）
// ・はじめての日だけは、あいさつのかわりに自己紹介
// ・2行目に、本だなを知っている司書のひとこと（冊数、前の本、ひさしぶり）
// ・「ことのはについて」を押すと、説明がひらく
// =====================================================

const KOTO_HELLO = [
  { until: 4, lines: [   // 深夜 0〜3時
    "こんな時間に。灯りをひとつ、つけておきますね。",
    "夜ふけの図書館へ、ようこそ。お体、大切にしてくださいね。",
    "眠れない夜は、本のそばで。すこしだけ、お話ししましょうか。",
    "遅くまで、おつかれさまです。ページをめくる音だけの時間ですね。"
  ] },
  { until: 6, lines: [   // 明け方 4〜5時
    "早いですね。まだ開館前ですが、どうぞお入りください。",
    "夜明け前の、しんとした書架のあいだへ、ようこそ。",
    "おはようございます。早起きの朝に、一冊を。",
    "空が明るくなる前の、いちばん静かな時間ですね。"
  ] },
  { until: 10, lines: [  // 朝 6〜9時
    "おはようございます。開館したばかりの図書館に、ようこそ。",
    "おはようございます。今朝は、どの本と過ごしましょうか。",
    "おはようございます。よく眠れましたか。",
    "朝の光が、書架にさしこんできました。",
    "おはようございます。昨日読んだところ、覚えていますか。"
  ] },
  { until: 12, lines: [  // 昼前 10〜11時
    "午前のひととき、ようこそ。",
    "お茶でも飲みながら、本の話をどうぞ。",
    "閲覧室が、ちょうど静かな時間です。",
    "お昼前の、ちょっとしたすき間に。"
  ] },
  { until: 15, lines: [  // 昼 12〜14時
    "こんにちは。お昼はもう、召し上がりましたか。",
    "こんにちは。ひと休みの読書に、ようこそ。",
    "こんにちは。午後も、ご自分のペースで読みましょう。",
    "こんにちは。おだやかな時間ですね。"
  ] },
  { until: 17, lines: [  // 午後 15〜16時
    "日がすこし傾いてきました。窓ぎわの席が、あいていますよ。",
    "午後のお茶の時間ですね。本のお供にどうぞ。",
    "一日の折り返しをすぎましたね。ここまで、おつかれさまです。",
    "午後の光は、本の文字がやわらかく見えますね。"
  ] },
  { until: 20, lines: [  // 夕方 17〜19時
    "おかえりなさい。今日は、どんな一日でしたか。",
    "夕焼けの時間ですね。今日読んだところを、ふりかえってみませんか。",
    "今日も一日、おつかれさまでした。",
    "おかえりなさい。ほっとできる時間になりますように。",
    "日が暮れてきました。灯りのある席へ、どうぞ。"
  ] },
  { until: 24, lines: [  // 夜 20〜23時
    "こんばんは。閉館前の、静かな時間ですね。",
    "おつかれさまでした。一日のおわりに、ようこそ。",
    "こんばんは。今日、心に残った一文はありましたか。",
    "静かな夜ですね。今日を、本といっしょに閉じましょう。",
    "こんばんは。眠る前に、すこしだけ本の話を。"
  ] }
];

const KOTO_INTRO = "はじめまして。この図書館の司書、ことのはです。\n本の話をしながら、あなたの気づきを、いっしょにさがします。";

// 「2026-12-18」の形
function helloYmd(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
// 1970年からかぞえて何日目か（日ごとに言葉をかえるため）
function helloDayNo(d) {
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
}

// 時間に合わせた言葉
function kotoHelloLine(now) {
  const h = now.getHours();
  let band = KOTO_HELLO[KOTO_HELLO.length - 1];
  for (let i = 0; i < KOTO_HELLO.length; i++) {
    if (h < KOTO_HELLO[i].until) { band = KOTO_HELLO[i]; break; }
  }
  return band.lines[helloDayNo(now) % band.lines.length];
}

// ===== 前に来た日を、ひらいたときに一度だけしらべる =====
const helloToday = helloYmd(new Date());
const helloLastVisit = localStorage.getItem("koto-visit");   // 前に来た日（はじめてなら null）
localStorage.setItem("koto-visit", helloToday);
let helloMet = localStorage.getItem("koto-met");             // はじめて会った日
if (!helloMet) {
  // もうメモがある人は、前から来ている人。「はじめまして」は言わない
  helloMet = records.length > 0 ? "before" : helloToday;
  localStorage.setItem("koto-met", helloMet);
}
// 何日ぶりか（はじめてなら 0）
let helloGap = 0;
if (helloLastVisit) {
  helloGap = Math.round((new Date(helloToday + "T00:00") - new Date(helloLastVisit + "T00:00")) / 86400000);
}

// 本だなを知っている司書の、ひとこと（なければ ""）
function kotoHelloShelf(now) {
  if (helloGap >= 14) return "おひさしぶりです。また来てくださって、うれしいです。";
  const titles = [];   // 本だなの本（同じ本のメモがいくつあっても、1冊とかぞえる）
  for (let i = 0; i < records.length; i++) {
    if (titles.indexOf(records[i].title) < 0) titles.push(records[i].title);
  }
  const n = titles.length;
  if (n == 0) return "最初の一冊を、お待ちしていました。";
  if (n == 1) return "本だなに、はじめての一冊がならびましたね。";
  if ([5, 10, 20, 30, 50, 100].indexOf(n) >= 0) return "本だなに、" + n + "冊。すてきな棚になってきました。";
  if (helloDayNo(now) % 2 == 0) return "本だなに、" + n + "冊ならびました。";
  const last = records[records.length - 1].title;   // いちばん新しく読んだ本（読んだ日の順にならんでいる）
  return "『" + last + "』のつづきも、新しい一冊も、どうぞ。";
}

// あいさつを出す（ひらいたとき・書きとめたとき・消したとき）
function kotoHelloShow() {
  const now = new Date();
  let text;
  if (helloMet == helloToday) {
    text = KOTO_INTRO;                  // はじめての日は、自己紹介
  } else {
    text = kotoHelloLine(now);
    const shelf = kotoHelloShelf(now);
    if (shelf) text += "\n" + shelf;
  }
  $("#koto-hello").text(text);          // 本のタイトルも入るので、文字として入れる
}
kotoHelloShow();

// 「ことのはについて」：説明をひらく・とじる
$("#write").on("click", ".koto-about-open", function () {
  const open = $(this).attr("aria-expanded") == "true";
  $(this).attr("aria-expanded", open ? "false" : "true");
  if (open) {
    $("#koto-about").slideUp(300);
  } else {
    $("#koto-about").hide().removeAttr("hidden").slideDown(400);
  }
});
