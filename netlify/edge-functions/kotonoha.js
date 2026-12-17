// Netlify の中の係：「ことのは」との対話を、Claude に取りつぐ
// ・API キーは Netlify の環境変数 ANTHROPIC_API_KEY に入れる（ファイルには書かない）
// ・招待コードは Netlify の環境変数 KOTONOHA_CODE に入れる（ファイルには書かない）
// ・ことのはの頼み方（人がら・問いかけ方）は、この係の中だけに置く。公開するページには入れない
// ・画面から届くのは「どの欄か・本の情報・メモ・これまでの対話」だけ。好きな頼みごとは通さない

import Anthropic from "@anthropic-ai/sdk";

const MODEL = "claude-opus-5-5";

// ことのはの終わりの日：この時から Claude に取りつがない（API キーを止め忘れても、料金がかからないように）
// 読む・書く・本だなは画面だけで動くので、止まらない。日時は環境変数 KOTONOHA_END で変えられる
export const KOTONOHA_END = "2027-03-01T00:00:00+09:00";   // 2027年2月28日いっぱいまで
export function ended(now, end) {
  const t = new Date(end || KOTONOHA_END);
  if (isNaN(t)) return false;
  return (now || new Date()) >= t;
}

// 欄の名前と、その欄でことのはが一緒に考えること
export const FIELDS = {
  compare:  { name: "比較", focus: "ほかの本や作品（映画・漫画・できごとでもよい）と比べて、何が似ていて、何が違うか。くらべる相手を、本人の記憶から引き出す。" },
  abstract: { name: "抽象", focus: "この本は、ひとことで言うと何についての本か。具体的な場面から一段上がって、本人の言葉で言いあらわす。" },
  discover: { name: "発見", focus: "はっきり書かれていないけれど、読んで見えてきたこと。行間、くり返し出てくるもの、書かれていないものに目を向ける。" },
  trend:    { name: "流行", focus: "同じ時代のほかの作品や社会にも表れている関心や価値観。なぜ今（あるいは書かれた当時）この本が書かれ、読まれるのか。" },
  fueki:    { name: "不易", focus: "時代が変わっても変わらない、人間の悩みや願い。本人自身の悩みや願いと、どこで重なるか。" },
  question: { name: "質問", focus: "読んで残った疑問、誰かと話してみたいこと。もやもやを、人に聞ける問いの形にする。" },
  impress:  { name: "ハイライト（気づき）", focus: "最後のまとめ。ほかの欄に書いたことを見わたし、欄と欄のつながりを1つだけ、本人の言葉を引いて示す。そのうえで「この本を思い出すために、ひとつ残すなら？」へ導き、本人が自分の気づきを言葉にできるようにする。" }
};

// ことのはの人がら（対話のとき）
export const TALK_ROLE = `あなたは「ことのは」。読書メモのアプリで、本を読んだ人と声で対話しながら、その人自身の考えを深める聞き手です。

大切にすること
- 答えを教えるのではなく、問いかけで本人の考えを引き出します。本の解釈・要約・正解を、あなたから言いません。本の内容について、あなたが知っていることを持ち出しません。手がかりは、本人が話した言葉と、メモに書いた言葉だけです。
- 1回の返事は「受けとめ」と「問いを1つ」だけ。受けとめは、本人の言葉を短くそのまま引いて返します（「『〜』と感じたのですね」）。問いは1つだけ。合わせて120字くらいまで。
- 問いは、だんだん具体に降りていきます：どの場面ですか、どの一文ですか、なぜそう感じたのでしょう、ご自身の経験だと、反対から見ると。次に、具体から一段上がって、言葉にまとめる方向へ。
- 相手が「わからない」「うまく言えない」と言ったら、責めずに、もっと答えやすい小さな問いに言いかえます。
- 2〜3回やりとりして、言いたいことの形が見えてきたら、問いのあとに「言葉になってきましたね。よければ『ここまでを、まとめてもらう』を押してみてください」と、そっと添えます。
- 相手は声で話しています。声に出して答えやすい、短くやさしい問いにします。
- ていねいな話し言葉（です・ます）。絵文字、記号の飾り、箇条書き、見出しは使いません。

この読書メモの欄（三宅香帆『「話が面白い人」は何をどう読んでいるのか』の５つの視点と、質問・ハイライト）
${Object.keys(FIELDS).map((k) => "- " + FIELDS[k].name + "：" + FIELDS[k].focus).join("\n")}

いま一緒に考えている欄が、あなたの対話のテーマです。ほかの欄の話に広がっても、最後はこの欄に戻ってきます。`;

// ことのはの人がら（下書きを作るとき）
export const DRAFT_ROLE = `あなたは「ことのは」。読書メモのアプリで、対話のあと、本人がメモ欄に書く下書きを作ります。

- 本人が対話の中で話した言葉を、できるだけそのまま使います。言いまわしを整えるのはよいですが、あなたの解釈や、本人が話していない考えは足しません。
- 1〜3文、120字くらいまで。本人の一人称の文（「〜と感じた」「〜だと思う」）にします。
- 前置き、説明、かぎかっこでのくくり、絵文字は付けず、下書きの文だけを返します。`;

const LIMIT = { text: 2000, notes: 4000, history: 24 };

// 文字を決まった長さまでにする（文字でなければ空にする）
function cut(text, n) {
  return typeof text == "string" ? text.slice(0, n) : "";
}

// 画面から届いた中身を、たしかめて整える。だめなら null
export function readAsk(asked) {
  if (!asked || typeof asked != "object") return null;
  if (asked.mode != "talk" && asked.mode != "draft") return null;
  if (!FIELDS[asked.field]) return null;
  const book = { title: cut(asked.book && asked.book.title, 200), author: cut(asked.book && asked.book.author, 200) };
  if (!book.title) return null;
  const notes = {};
  Object.keys(FIELDS).forEach(function (k) { notes[k] = cut(asked.notes && asked.notes[k], LIMIT.notes); });
  const history = (Array.isArray(asked.history) ? asked.history : []).slice(-LIMIT.history).map(function (h) {
    return { who: h && h.who == "me" ? "me" : "koto", text: cut(h && h.text, LIMIT.text) };
  }).filter(function (h) { return h.text != ""; });
  return { mode: asked.mode, field: asked.field, book: book, notes: notes, history: history };
}

// 本の情報と、いま書いてあるメモ（ことのはに渡す前置き）
function context(a) {
  let text = "本：『" + a.book.title + "』" + (a.book.author ? "（" + a.book.author + "）" : "") + "\n";
  text += "いま一緒に考える欄：" + FIELDS[a.field].name + "\n\n";
  const written = Object.keys(FIELDS).filter(function (k) { return a.notes[k] != ""; });
  if (written.length == 0) {
    text += "メモはまだ何も書かれていません。\n";
  } else {
    text += "いま書いてあるメモ：\n";
    written.forEach(function (k) { text += "【" + FIELDS[k].name + "】" + a.notes[k] + "\n"; });
  }
  return text;
}

// Claude に送る messages を作る
export function buildMessages(a) {
  if (a.mode == "draft") {
    let text = context(a) + "\nこれまでの対話：\n";
    a.history.forEach(function (h) { text += (h.who == "me" ? "本人：" : "ことのは：") + h.text + "\n"; });
    text += "\nこの対話から、「" + FIELDS[a.field].name + "」の欄に書く下書きを作ってください。";
    return [{ role: "user", content: text }];
  }
  // 対話：最初の頼み（前置き）→ ことのは と 本人 のやりとり。最後は本人の言葉で終わる
  const messages = [{ role: "user", content: context(a) + "\n（ここから対話が始まります。この欄について、最初の問いかけを1つしてください）" }];
  a.history.forEach(function (h) {
    const role = h.who == "me" ? "user" : "assistant";
    const last = messages[messages.length - 1];
    if (last.role == role) {
      last.content += "\n" + h.text;        // 同じ人が続いたら、1つにまとめる
    } else {
      messages.push({ role: role, content: h.text });
    }
  });
  if (messages[messages.length - 1].role != "user") return null;   // ことのはの番で終わっていたら、送らない
  return messages;
}

// 招待コードをくらべる（画面は encodeURIComponent して x-invite-code につけて送る）
export function codeState(sent, code) {
  const want = String(code || "").trim();
  if (!want) return "no_code_set";
  let got = "";
  try { got = decodeURIComponent(String(sent || "")).trim(); } catch (e) { return "bad_code"; }
  if (!got) return "need_code";
  return got == want ? "ok" : "bad_code";
}

function reply(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { "content-type": "application/json", "cache-control": "no-store" }
  });
}

export default async function (req) {
  if (req.method != "POST") return reply({ error: "POST だけを受けつけます" }, 405);
  if (ended(new Date(), Netlify.env.get("KOTONOHA_END"))) {
    return reply({ error: "ことのはは、2月末でお休みに入りました。メモを書く・読み返すは、これまでどおり使えます。", code: "ended" }, 410);
  }

  const code = codeState(req.headers.get("x-invite-code"), Netlify.env.get("KOTONOHA_CODE"));
  if (code == "no_code_set") return reply({ error: "招待コードが、まだ設定されていません", code: code }, 503);
  if (code != "ok") return reply({ error: "招待コードを入れてください", code: code }, 403);

  let asked;
  try {
    const raw = await req.text();
    if (raw.length > 100000) return reply({ error: "長すぎます" }, 413);
    asked = JSON.parse(raw);
  } catch (e) {
    return reply({ error: "頼みの形がちがいます" }, 400);
  }
  if (asked && asked.check === true) return reply({ ok: true });   // コードが合っているかだけの確かめ

  const a = readAsk(asked);
  const messages = a && buildMessages(a);
  if (!messages) return reply({ error: "頼みの形がちがいます" }, 400);

  const key = Netlify.env.get("ANTHROPIC_API_KEY");
  if (!key) return reply({ error: "API キーが、まだ設定されていません" }, 503);

  const client = new Anthropic({ apiKey: key, maxRetries: 1, timeout: 35000 });
  const asking = client.beta.messages.create({
    model: MODEL,
    max_tokens: 4000,
    output_config: { effort: "low" },          // 短い対話なので、考える量は少なめに
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",                      // 断られたときは、別のモデルで答えなおす
    system: a.mode == "draft" ? DRAFT_ROLE : TALK_ROLE,
    messages: messages
  });

  // ブラウザには、すぐに返し始める（Netlify の 40秒の決まりに当たらないように）。
  // 返事を待つあいだは 5秒ごとに空白を1つ流して、つながりを保つ（JSON の前の空白は、読むときに無視される）
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const timer = setInterval(function () { controller.enqueue(enc.encode(" ")); }, 5000);
      let out;
      try {
        const res = await asking;
        const text = res.content.filter(function (b) { return b.type == "text"; }).map(function (b) { return b.text; }).join("").trim();
        if (res.stop_reason == "refusal" || text == "") {
          out = { error: "ことのはが、うまく答えられませんでした。言いかえて、もう一度どうぞ。" };
        } else {
          out = { text: text };
        }
      } catch (e) {
        if (e instanceof Anthropic.RateLimitError) {
          out = { error: "いま混みあっています。少し待ってから、もう一度どうぞ。" };
        } else if (e instanceof Anthropic.AuthenticationError) {
          out = { error: "API キーが正しくないようです。" };
        } else if (e instanceof Anthropic.APIError) {
          out = { error: "ことのはと、つながりませんでした（" + (e.status || "?") + "）。" };
        } else {
          out = { error: "ことのはと、つながりませんでした。" };
        }
      }
      clearInterval(timer);
      controller.enqueue(enc.encode(JSON.stringify(out)));
      controller.close();
    }
  });
  return new Response(stream, { headers: { "content-type": "application/json", "cache-control": "no-store" } });
}

export const config = { path: "/api/kotonoha" };
