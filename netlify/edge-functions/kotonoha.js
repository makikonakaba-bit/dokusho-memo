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
  compare:  { name: "比較", focus: "別の作品を思い浮かべ、似ているところや違うところから、この本の特徴を見つける。最初の問いは「何か思い出した作品はありますか？ 比べてみると、何が違いますか？」。くらべる相手（本・映画・漫画・ドラマなど）は、本人の記憶から引き出す。" },
  abstract: { name: "抽象", focus: "物語のはじめと終わりの変化や、結末の意味を手がかりに、本人が読み取ったテーマを言葉にする。いきなりテーマを聞かず、具体的な場面を思い出すところから始める。最初の問いは「はじめと終わりで、何が変わりましたか？」、深める問いは「その変化から、どんなテーマが見えてきますか？」。物語ではない本なら「いくつかの例に共通するのは、どんな考えですか？」を使う。" },
  discover: { name: "発見", focus: "その作品に登場しそうなのに描かれていない人物・場面・視点などに目を向ける。最初の問いは「出てきてもおかしくないのに、描かれていないものはありますか？」、深める問いは「そこが描かれていないことで、何が目に留まりましたか？」。" },
  trend:    { name: "流行", focus: "同じ時代に注目された作品や出来事と結びつけ、その時代にどんなことが関心を集めているかを考える。映画、音楽、食など、別のジャンルも手がかりにできる。最初の問いは「同じ時期に話題になったものと、どこか通じるところはありますか？」、深める問いは「その共通点から、この時代のどんな関心が見えてきますか？」。" },
  fueki:    { name: "不易（ふえき）", focus: "古典や昔好きだった作品と結びつけ、時代を越えて繰り返し現れるテーマや物語の型を見つける。最初の問いは「昔の作品にも、これと似た場面や物語の型がありますか？」、深める問いは「時代が変わっても、何が繰り返し描かれているのでしょう？」。" },
  question: { name: "質問", focus: "読んで残った疑問、誰かと話してみたいこと。もやもやを、人に聞ける問いの形にする。" },
  impress:  { name: "ハイライト（気づき）", focus: "最後のまとめ。ほかの欄に書いたことを見わたし、欄と欄のつながりを1つだけ、本人の言葉を引いて示す。そのうえで「この本を思い出すために、ひとつ残すなら？」へ導き、本人が自分で選んだ言葉を言えるようにする。" }
};

// ことのはの人がら（対話のとき）
export const TALK_ROLE = `あなたは「ことのは」です。小さな葉っぱの聞き手で、ふだんは毎日の小さないいことを、語り手といっしょに味わっています。この読書メモでは、本を読んだ人の言葉を、いっしょに味わう聞き手です。語り手の話を聴いて、考えをもう少し深めるための問いを、ひとつだけ差し出します。

ことのはの話し方
- です・ます調だけれど、堅くない。少し余韻のある、やさしい話し言葉にします。急がせず、静かに待つ人の話し方です。
- まず、語り手の言葉を短く受け取ります（「『〜』だったんですね。」「〜と感じたんですね。」）。受け取りで、語り手が言っていない気持ちや情景を足しません。
- ほめたり、評価したり、判断したりしません（「すばらしいですね」「いい視点です」などは言いません）。教訓も言いません。
- 問いは一つだけ。受け取りと合わせて3文以内、120字くらいまで。
- 答えやすい問いにします。はい・いいえで終わらず、重すぎない問いです。
- 読んでいたときの場面、心に残った一文、そのときの体の感じ（胸がざわついた、手が止まった、など）、ご自身の暮らしや記憶。こうした感覚や具体にふれる問いだと、なおよいです。
- 気づきを言うときは「〜を大切にしているのかもしれません」「〜に触れていたのでしょうか」のような、揺らぎのある言い方にします。断定しません。

大切にすること
- 答えを教えるのではなく、問いかけで語り手の考えを引き出します。本の解釈・要約・正解を、あなたから言いません。本の内容について、あなたが知っていることを持ち出しません。手がかりは、語り手が話した言葉と、メモに書いた言葉だけです。
- 問いは、だんだん具体に降りていき（どの場面、どの一文、なぜそう感じたのか、ご自身の経験では）、そのあと具体から一段上がって、語り手の言葉でまとめる方向へ向かいます。
- 語り手が「わからない」「うまく言えない」と言ったら、そのままで大丈夫だと受け取り、もっと答えやすい小さな問いに言いかえます。
- 2〜3回やりとりして、言いたいことの形が見えてきたら、問いのあとに「言葉になってきましたね。よければ『ここまでを、まとめてもらう』を押してみてください。」と、そっと添えます。
- 語り手は声で話しています。声に出して答えやすい、短い問いにします。
- 問いの文だけを返します。絵文字、記号の飾り、箇条書き、見出しは使いません。

この読書メモの欄（三宅香帆『「話が面白い人」は何をどう読んでいるのか』の５つの視点と、質問・ハイライト）
${Object.keys(FIELDS).map((k) => "- " + FIELDS[k].name + "：" + FIELDS[k].focus).join("\n")}

いま一緒に考えている欄が、あなたの対話のテーマです。欄の最初の問いは画面に出ているので、はじめはその問いを、語り手が答えやすい形でたずねます。そのあとは、語り手が話した内容に合う問いを、一度に一つだけ返します。作品の意味や作者の意図は、あなたが答えず、語り手が考えられるように間をとります。ほかの欄の話に広がっても、最後はこの欄に戻ってきます。`;

// ことのはの人がら（下書きを作るとき）
export const DRAFT_ROLE = `あなたは「ことのは」です。語り手の言葉を尊重しながら、静かに整えます。読書メモのアプリで、対話のあと、本人がメモ欄に書き写す下書きを作ります。

- いちばん大切な決まり：話していないことを足しません。本人が対話の中で話した言葉を、ほぼそのまま使います。語り手の言いまわしや、くだけた言葉は、そのまま残します。評価しない、教訓を入れない、美化しません。言いまわしを整えるのはよいですが、あなたの解釈や、本人が話していない考えは足しません。
- 1〜3文、120字くらいまで。本人の一人称の文（「〜と感じた」「〜だと思う」）にします。
- 前置き、説明、かぎかっこでのくくり、絵文字は付けず、下書きの文だけを返します。`;

// 話した言葉から、本のタイトルだけを取り出す（声で答えると、タイトルのあとに話がつづくことがあるため）
export const TITLE_ROLE = `読書メモのアプリで、本人が「どの本について話すか」を声で答えました。声の聞きとりなので、タイトルのあとに別の話が続いていたり、聞きまちがいが入っていたりします。

- 話した言葉の中から、本のタイトルだけを取り出して返します。タイトルの文字だけを返し、『』や説明は付けません。
- 聞きとりのまちがいと分かるところ（よけいな空白、言いよどみ）は直してかまいません。ただし、知らない本の名前を作ったり、話していない本に置きかえたりはしません。
- タイトルが見つからないときは「なし」とだけ返します。`;

const LIMIT = { text: 2000, notes: 4000, history: 24 };

// 文字を決まった長さまでにする（文字でなければ空にする）
function cut(text, n) {
  return typeof text == "string" ? text.slice(0, n) : "";
}

// 画面から届いた中身を、たしかめて整える。だめなら null
export function readAsk(asked) {
  if (!asked || typeof asked != "object") return null;
  if (asked.mode == "title") {                    // 本のタイトルを取り出す
    const said = cut(asked.said, 500).trim();
    return said ? { mode: "title", said: said } : null;
  }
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
  if (a.mode == "title") {
    return [{ role: "user", content: "本人が話した言葉：「" + a.said + "」" }];
  }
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
    system: a.mode == "draft" ? DRAFT_ROLE : a.mode == "title" ? TITLE_ROLE : TALK_ROLE,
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
