const select = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const books = [
  { id: 'network', title: 'ネットワークをほどく', category: 'tech', subtitle: 'つながる仕組みを、一つずつ。', color: '#344f43', review: true, chapters: [
    { title: 'ネットワークの全体像', summary: '通信は、複数の役割を持つ仕組みの組み合わせで成り立っています。', points: ['送り手と受け手が、共通のルールで情報を交換する。', '役割ごとに分けると、問題の場所を探しやすくなる。', 'この教材では、ブラウザとサーバーのやり取りに注目する。'], hint: '「誰から、誰へ、何を送るのか」を先に言葉にすると、通信の図を読みやすくなります。' },
    { title: 'リクエストとレスポンス', summary: 'ブラウザは必要な情報をリクエストし、サーバーは処理した結果をレスポンスとして返します。', points: ['ブラウザが、取得したいリソースを指定してリクエストする。', 'サーバーがリクエストを受け取り、必要な処理を行う。', 'レスポンスを受け取ったブラウザが、結果を表示する。'], hint: 'レストランの注文にたとえると、リクエストは注文、サーバーの処理は調理、レスポンスは提供される料理に対応します。', flow: ['ブラウザ', 'サーバー', 'ブラウザ'], steps: ['① ブラウザがリクエストを送ります。例：記事の内容を取得したい。', '② サーバーがリクエストを処理し、レスポンスを用意します。', '③ ブラウザがレスポンスを受け取り、記事を表示します。'] }
  ] },
  { id: 'habits', title: '小さな習慣のつくり方', category: 'life', subtitle: '毎日の小さな一歩を、続ける。', color: '#bda174', review: true, chapters: [
    { title: '行動を小さくする', summary: '続けたい行動を、今日でも始められる大きさまで小さくします。', points: ['「本を一冊読む」を「一ページ開く」に置き換えてみる。', 'すでにある習慣の後に、新しい行動を結びつける。', '実行できたかを振り返り、自分に合う大きさに調整する。'], hint: '今夜の実験：「歯を磨いたら、本を開く」。一週間後に、続けやすかったか振り返ってみましょう。', flow: ['きっかけ', '小さな行動', '振り返り'], steps: ['① 日常のきっかけを選びます。例：夜、歯を磨いたあと。', '② すぐできる行動を試します。例：本を開いて一ページ読む。', '③ 負担が大きすぎなかったか振り返り、次の行動を調整します。'] }
  ] },
  { id: 'algorithms', title: '並べて学ぶアルゴリズム', category: 'tech', subtitle: '手を動かして、考え方をつかむ。', color: '#596277', review: true, chapters: [
    { title: '順番に探すということ', summary: '線形探索は、先頭から一つずつ値を確かめて目的の要素を探す方法です。', points: ['最初の要素から順に、探している値と比較する。', '値が一致したら、その位置を結果として返す。', '最後まで一致しなければ、見つからなかったと判断する。'], hint: 'この例では [8, 3, 5] から 5 を探します。数が増えるほど、最悪の場合に必要な比較回数も増えます。', flow: ['8', '3', '5'], steps: ['① 8 と 5 を比較します。一致しないため、次へ進みます。', '② 3 と 5 を比較します。一致しないため、次へ進みます。', '③ 5 と 5 が一致しました。3番目の要素で見つかりました。'] }
  ] }
];
let activeBook = books[0];
let chapterIndex = 0;
let filter = 'all';
let page = 'library';
let step = 0;
let timer = null;
let toastTimer;
const notes = new Map();
function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function toast(message) {
  clearTimeout(toastTimer);
  select('#toast').textContent = message;
  select('#toast').hidden = false;
  toastTimer = setTimeout(() => { select('#toast').hidden = true; }, 3000);
}
function renderBooks() {
  const query = select('#search').value.trim().toLocaleLowerCase();
  const visible = books.filter(book => (page !== 'review' || book.review) && (filter === 'all' || book.category === filter) && `${book.title} ${book.subtitle}`.toLocaleLowerCase().includes(query));
  select('#books').replaceChildren();
  for (const book of visible) {
    const card = element('button', 'book-card');
    card.setAttribute('aria-label', `${book.title}をひらく`);
    const wrap = element('div', 'cover-wrap');
    const cover = element('div', 'cover');
    cover.style.setProperty('--cover', book.color);
    cover.append(element('small', '', book.imported ? 'READING LAB / NOTE' : 'READING LAB / SAMPLE'), element('strong', '', book.title), element('hr'), element('small', '', book.category === 'tech' ? 'TECHNOLOGY & IDEAS' : 'LIFE & PRACTICE'));
    wrap.append(cover);
    const meta = element('div', 'book-meta');
    meta.append(element('span', '', book.category === 'tech' ? '技術書' : '自己啓発・実用'), element('small', '', book.imported ? '仮取り込み' : '架空のサンプル'));
    const bottom = element('div', 'book-bottom');
    bottom.append(element('span', '', `${book.chapters.length}つの章・教材`), element('span', '', book.review ? '◷ あとで復習' : 'ひらく ↗'));
    card.append(wrap, meta, element('h3', '', book.title), element('p', '', book.subtitle), bottom);
    card.addEventListener('click', () => { location.hash = `book/${book.id}/0`; });
    select('#books').append(card);
  }
  select('#empty').hidden = visible.length > 0;
  select('#count').textContent = books.length;
  select('#review-count').textContent = books.filter(book => book.review).length;
}
function pause() { clearInterval(timer); timer = null; select('#play').textContent = '▶ 再生'; }
function renderStep() {
  const chapter = activeBook.chapters[chapterIndex];
  if (!chapter.flow) return;
  select('#nodes').replaceChildren();
  select('#dots').replaceChildren();
  chapter.flow.forEach((label, index) => {
    if (index) select('#nodes').append(element('span', 'arrow', '→'));
    select('#nodes').append(element('div', `node${index === step ? ' active' : ''}`, label));
    select('#dots').append(element('span', `dot${index === step ? ' active' : ''}`));
  });
  select('#step-text').textContent = chapter.steps[step];
  select('#previous').disabled = step === 0;
  select('#next').disabled = step === chapter.steps.length - 1;
}
function tab(name) {
  pause();
  all('[data-tab]').forEach(button => { const current = button.dataset.tab === name; button.setAttribute('aria-selected', String(current)); button.tabIndex = current ? 0 : -1; });
  select('#summary').hidden = name !== 'summary';
  select('#animation').hidden = name !== 'animation';
  if (name === 'animation') renderStep();
}
function noteKey() { return `${activeBook.id}/${chapterIndex}`; }
function reviewButton() { select('#review-toggle').textContent = activeBook.review ? '✓ 復習リストに追加済み' : 'あとで復習に追加'; select('#review-toggle').setAttribute('aria-pressed', String(activeBook.review)); }
const savedChapters = new Set();
let offline = false;

function renderSaved() {
  const list = select('#saved-list');
  list.replaceChildren();
  for (const book of books) {
    book.chapters.forEach((chapter, index) => {
      if (!savedChapters.has(`${book.id}/${index}`)) return;
      const row = element('li');
      const link = element('a', 'secondary', `${book.title} / ${chapter.title}`);
      link.href = `#book/${book.id}/${index}`;
      row.append(link);
      list.append(row);
    });
  }
  select('#saved-empty').hidden = list.children.length > 0;
}

select('#connection').addEventListener('click', () => {
  offline = !offline;
  select('#connection').setAttribute('aria-pressed', String(offline));
  select('#connection').textContent = offline ? '接続中に戻す' : 'オフラインを試す';
  select('#connection-status').textContent = offline
    ? 'オフラインの想定 · 保存済み教材を閲覧できます'
    : '接続中の想定 · 保存は仮操作です';
  route();
});

select('#save-chapter').addEventListener('click', () => {
  const key = noteKey();
  if (savedChapters.has(key)) {
    savedChapters.delete(key);
    toast('章の仮保存を解除しました。');
  } else {
    savedChapters.add(key);
    toast('章を端末に仮保存しました。再読み込みすると解除されます。');
  }
  updateSaveButton();
});

function updateSaveButton() {
  const button = select('#save-chapter');
  const saved = savedChapters.has(noteKey());
  button.setAttribute('aria-pressed', String(saved));
  button.textContent = saved ? '仮保存済み · 解除する' : 'この章を端末に仮保存';
}

function route() {
  pause();
  const segments = location.hash.slice(1).split('/');
  const book = books.find(candidate => candidate.id === segments[1]);
  const requestedChapter = Number(segments[2]);
  const index = book && Number.isInteger(requestedChapter)
    ? Math.max(0, Math.min(book.chapters.length - 1, requestedChapter))
    : 0;
  const requestedDetail = segments[0] === 'book' && book;
  const blocked = offline && requestedDetail && !savedChapters.has(`${book.id}/${index}`);
  const detail = requestedDetail && !blocked;
  const savedPage = !detail && (offline || segments[0] === 'saved');
  select('#saved').hidden = !savedPage;
  select('#offline-notice').textContent = blocked
    ? 'この章は未保存です。Macに接続して端末に保存してください。'
    : '';
  all('[data-nav]').forEach(link => {
    link.hidden = offline && link.dataset.nav !== 'saved';
  });
  select('#save-chapter').hidden = offline;
  select('#note-editor').hidden = offline;
  select('#review-toggle').hidden = offline;
  select('#library').hidden = Boolean(detail || savedPage);
  select('#detail').hidden = !detail;
  if (detail) {
    activeBook = book;
    chapterIndex = index;
    updateSaveButton();
    step = 0;
    const chapter = book.chapters[chapterIndex];
    select('#breadcrumb').textContent = `本棚 / ${book.title}`;
    select('#book-title').textContent = book.title;
    select('#subtitle').textContent = book.subtitle;
    select('#category').textContent = book.category === 'tech' ? 'TECHNOLOGY' : 'LIFE & PRACTICE';
    select('#source').textContent = book.imported ? '取り込んだ文章です。出典情報は本番の仕様で検討します。' : '架空のサンプル教材です。実際の書籍のページは参照していません。';
    select('#content-origin').textContent = book.imported ? '取り込んだ文章' : 'サンプル教材';
    select('#chapters').replaceChildren();
    book.chapters.forEach((item, index) => { const button = element('button', '', `${String(index + 1).padStart(2, '0')}　${item.title}`); if (index === chapterIndex) button.setAttribute('aria-current', 'true'); button.addEventListener('click', () => { location.hash = `book/${book.id}/${index}`; }); select('#chapters').append(button); });
    select('#chapter-number').textContent = `CHAPTER ${String(chapterIndex + 1).padStart(2, '0')}`;
    select('#chapter-title').textContent = chapter.title;
    select('#lead').textContent = chapter.summary;
    select('#points').replaceChildren();
    chapter.points.forEach((point, index) => { const row = element('div', 'point'); row.append(element('span', '', index + 1), element('p', '', point)); select('#points').append(row); });
    select('#hint').textContent = chapter.hint;
    select('#note').value = notes.get(noteKey()) || '';
    select('#animation-tab').disabled = !chapter.flow;
    reviewButton(); tab('summary');
  } else if (savedPage) {
    page = 'saved';
    select('#breadcrumb').textContent = 'ワークスペース / 端末に保存';
    renderSaved();
  } else {
    page = segments[0] === 'review' ? 'review' : 'library';
    select('#list-heading').textContent = page === 'review' ? 'あとで復習' : 'あなたの本棚';
    select('#breadcrumb').textContent = `ワークスペース / ${page === 'review' ? 'あとで復習' : '本棚'}`;
    select('#feature').hidden = page === 'review';
    renderBooks();
  }
  select('#back').textContent = offline || page === 'saved' ? '← 保存済み一覧に戻る' : '← 本棚に戻る';
  all('[data-nav]').forEach(link => { if (link.dataset.nav === (detail ? 'library' : page)) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current'); });
}
select('#search').addEventListener('input', renderBooks);
function setFilter(value) { filter = value; all('[data-filter]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.filter === value))); renderBooks(); }
all('[data-filter]').forEach(button => button.addEventListener('click', () => setFilter(button.dataset.filter)));
select('#back').addEventListener('click', () => { location.hash = offline ? 'saved' : page; });
select('#review-toggle').addEventListener('click', () => { activeBook.review = !activeBook.review; reviewButton(); renderBooks(); toast(activeBook.review ? 'あとで復習に追加しました' : '復習リストから外しました'); });
all('[data-tab]').forEach(button => {
  button.addEventListener('click', () => tab(button.dataset.tab));
  button.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const tabs = all('[data-tab]').filter(candidate => !candidate.disabled);
    const index = tabs.indexOf(button);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    tab(tabs[next].dataset.tab); tabs[next].focus();
  });
});
select('#previous').addEventListener('click', () => { pause(); step = Math.max(0, step - 1); renderStep(); });
select('#next').addEventListener('click', () => { pause(); step = Math.min(activeBook.chapters[chapterIndex].steps.length - 1, step + 1); renderStep(); });
select('#reset').addEventListener('click', () => { pause(); step = 0; renderStep(); });
select('#speed').addEventListener('change', pause);
select('#play').addEventListener('click', () => {
  if (timer) { pause(); return; }
  const last = activeBook.chapters[chapterIndex].steps.length - 1;
  if (step === last) { step = 0; renderStep(); }
  select('#play').textContent = 'Ⅱ 一時停止';
  timer = setInterval(() => { step = Math.min(last, step + 1); renderStep(); if (step === last) pause(); }, Number(select('#speed').value));
});
select('#note').addEventListener('input', () => notes.set(noteKey(), select('#note').value));
select('#note-save').addEventListener('click', () => toast('メモを仮保存しました。このページ内で保持されます。'));
select('#import-open').addEventListener('click', () => select('#import-dialog').showModal());
for (const selector of ['#close', '#cancel']) select(selector).addEventListener('click', () => select('#import-dialog').close());
select('#file').addEventListener('change', async event => {
  const file = event.target.files[0];
  select('#import-error').textContent = '';
  if (!file) return;
  if (!/\.(md|txt)$/i.test(file.name) || file.size > 100000) { select('#import-error').textContent = '100KB以下の .md または .txt ファイルを選んでください。'; event.target.value = ''; return; }
  try { const content = await file.text(); if (content.length > 10000) { select('#import-error').textContent = '要約は10,000文字以内にしてください。'; return; } select('#import-text').value = content; }
  catch { select('#import-error').textContent = 'ファイルを読めませんでした。文章を貼り付けてください。'; }
});
select('#import-form').addEventListener('submit', event => {
  event.preventDefault();
  const title = select('#import-title').value.trim();
  const summary = select('#import-text').value.trim();
  if (!title || !summary || title.length > 100 || summary.length > 10000) { select('#import-error').textContent = 'タイトルは1〜100文字、要約は1〜10,000文字で入力してください。'; return; }
  books.push({ id: `import-${Date.now()}`, title, subtitle: '取り込んだ教材', category: select('#import-category').value, color: '#727d62', review: false, imported: true, chapters: [{ title: '取り込んだ要約', summary, points: [], hint: '文章を確認し、自分の気づきをメモしてみましょう。' }] });
  select('#import-dialog').close(); select('#import-form').reset(); select('#import-error').textContent = ''; select('#search').value = ''; setFilter('all'); location.hash = 'library'; route(); toast('本棚に仮追加しました。再読み込みすると消えます。');
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
window.addEventListener('hashchange', route);
route();
