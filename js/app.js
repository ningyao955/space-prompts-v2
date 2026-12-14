// 视图层 v2：hash 路由、列表渲染、搜索与分类筛选。
// 数据来自服务端（window.Store 先 load() 再渲染）；导入导出已移除，共享走服务端。
// 通过 window.Store 读写数据，不使用 ES Module。
(function () {
  'use strict';

  var appEl = document.getElementById('app');
  var toastEl = document.getElementById('toast');
  var lastListHash = '#/';
  var listState = { q: '', category: '全部' };
  var searchTimer = null;
  var toastTimer = null;
  var isComposing = false;

  // 列表页中需要复用的节点，只重渲染结果区时使用。
  var searchInput = null;
  var resultArea = null;
  var resultCount = null;
  var categoryBar = null;

  function pad2(num) {
    return num < 10 ? '0' + num : String(num);
  }

  // 所有插入 innerHTML 的动态文本都必须经过这里。
  function escapeHtml(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDate(timestamp) {
    var date = new Date(timestamp);
    if (isNaN(date.getTime())) return '';
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
  }

  function formatDateTime(timestamp) {
    var date = new Date(timestamp);
    if (isNaN(date.getTime())) return '';
    return formatDate(timestamp) + ' ' + pad2(date.getHours()) + ':' + pad2(date.getMinutes());
  }

  // 顶部短暂提示，2 秒后自动隐藏；toast 节点在 #app 之外，重渲染不会打断它。
  function showToast(message) {
    if (!toastEl) return;
    clearTimeout(toastTimer);
    toastEl.textContent = String(message === undefined || message === null ? '' : message);
    toastEl.hidden = false;
    toastTimer = setTimeout(function () {
      toastEl.hidden = true;
    }, 2000);
  }

  function isAnonymous(author) {
    return !author || String(author).trim() === '';
  }

  // 摘要按可见字符截取前 100 字，换行与连续空白折叠成一个空格。
  function makeExcerpt(content) {
    var text = String(content === undefined || content === null ? '' : content)
      .replace(/\r\n/g, '\n')
      .replace(/\s+/g, ' ')
      .trim();
    var chars = Array.from(text);
    if (chars.length > 100) {
      return chars.slice(0, 100).join('') + '…';
    }
    return text;
  }

  // 解析 hash：'' / '#' / '#/' / '#/?...' 为列表，'#/p/<id>' 为详情，'#/new' 为提交页。
  function parseHash() {
    var hash = window.location.hash || '';
    var body = hash.charAt(0) === '#' ? hash.slice(1) : hash;

    if (!body || body === '/') {
      return { view: 'list', id: null, params: new URLSearchParams() };
    }

    if (body === '/new') {
      return { view: 'new', id: null, params: new URLSearchParams() };
    }

    if (body.indexOf('/p/') === 0) {
      var rest = body.slice(3);
      var qIndex = rest.indexOf('?');
      if (qIndex !== -1) rest = rest.slice(0, qIndex);
      var id = rest;
      try {
        id = decodeURIComponent(rest);
      } catch (err) {
        // 非法百分号编码时保留原串，详情页会按「不存在」处理，不能白屏。
        id = rest;
      }
      var detailQuery = body.indexOf('?');
      return {
        view: 'detail',
        id: id,
        params: new URLSearchParams(detailQuery === -1 ? '' : body.slice(detailQuery + 1)),
      };
    }

    if (body.indexOf('/?') === 0) {
      var index = body.indexOf('?');
      return {
        view: 'list',
        id: null,
        params: new URLSearchParams(index === -1 ? '' : body.slice(index + 1)),
      };
    }

    // 未知 hash 一律回落到列表页。
    return { view: 'list', id: null, params: new URLSearchParams() };
  }

  function normalizeCategory(value) {
    if (!value || value === '全部') return '全部';
    return Store.CATEGORIES.indexOf(value) === -1 ? '全部' : value;
  }

  // 列表状态写回 hash；没有搜索词和分类时用最短的 '#/'。
  function buildListHash(q, category) {
    var params = new URLSearchParams();
    if (q) params.set('q', q);
    if (category && category !== '全部') params.set('c', category);
    var queryString = params.toString();
    return queryString ? '#/?' + queryString : '#/';
  }

  function categoryButtonHtml(category) {
    var active = category === listState.category;
    return '<button type="button" class="category-chip' + (active ? ' is-active' : '') +
      '" data-category="' + escapeHtml(category) + '" aria-pressed="' +
      (active ? 'true' : 'false') + '">' + escapeHtml(category) + '</button>';
  }

  // 封面图：只有带 image 字段的条目才渲染。图片加载失败时 onerror 隐藏 <img>，
  // 露出底下的渐变占位（.card-image--fallback / .detail-image--fallback），不留 broken 图。
  function coverHtml(prompt, imgClass) {
    if (!prompt || !prompt.image) return '';
    return '<div class="cover cover-' + imgClass + '">' +
      '<div class="' + imgClass + '--fallback"></div>' +
      '<img class="' + imgClass + '" src="' + escapeHtml(prompt.image) + '" alt="' +
      escapeHtml(prompt.title) + '" loading="lazy" onerror="this.style.display=\'none\'">' +
    '</div>';
  }

  function cardHtml(prompt) {
    var href = '#/p/' + encodeURIComponent(String(prompt.id));
    var isMine = !!prompt.mine;
    var author = isAnonymous(prompt.author) ? '匿名' : String(prompt.author).trim();
    return '<a class="prompt-card' + (isMine ? ' is-local' : '') + '" href="' +
      escapeHtml(href) + '">' +
      coverHtml(prompt, 'card-image') +
      '<div class="card-top">' +
        '<span class="category-tag">' + escapeHtml(prompt.category) + '</span>' +
        (prompt.source === 'ai' ? '<span class="badge-ai">AI 生成</span>' : '') +
        (isMine ? '<span class="badge-my">我的</span>' : '') +
      '</div>' +
      '<h2 class="card-title">' + escapeHtml(prompt.title) + '</h2>' +
      '<p class="card-excerpt">' + escapeHtml(makeExcerpt(prompt.content)) + '</p>' +
      '<div class="card-meta">' +
        '<span class="card-author">' + escapeHtml(author) + '</span>' +
        '<time class="card-date" datetime="' + escapeHtml(formatDate(prompt.createdAt)) + '">' +
          escapeHtml(formatDate(prompt.createdAt)) + '</time>' +
      '</div>' +
    '</a>';
  }

  function emptyStateHtml() {
    return '<div class="empty-state">' +
      '<p>没有找到匹配的提示词</p>' +
      '<button type="button" class="btn" id="clear-filters">清空筛选</button>' +
    '</div>';
  }

  function updateCategoryButtons() {
    if (!categoryBar) return;
    var buttons = categoryBar.querySelectorAll('button[data-category]');
    for (var i = 0; i < buttons.length; i++) {
      var active = buttons[i].getAttribute('data-category') === listState.category;
      buttons[i].classList.toggle('is-active', active);
      buttons[i].setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  // 只更新结果数与卡片区，不重建搜索框，避免输入时丢焦点。
  function renderResults() {
    if (!resultArea || !resultCount || !resultArea.isConnected) return;
    var results = Store.query({ q: listState.q, category: listState.category });
    resultCount.textContent = '共 ' + results.length + ' 条';
    resultArea.innerHTML = results.length
      ? results.map(cardHtml).join('')
      : emptyStateHtml();
    updateCategoryButtons();
  }

  // 搜索/分类变化：写回 hash（replaceState 不触发 hashchange），再局部刷新结果。
  function applyListState(q, category) {
    // 用户可能在防抖等待期间已经点进详情或提交页，这时丢弃迟到的搜索更新，
    // 否则会把地址栏改回列表 hash，而画面仍停留在详情页。
    if (!resultArea || !resultArea.isConnected) return;
    listState.q = q;
    listState.category = normalizeCategory(category);
    var newHash = buildListHash(listState.q, listState.category);
    try {
      if (window.location.hash !== newHash) {
        history.replaceState(null, '', newHash);
      }
    } catch (err) {
      console.warn('更新地址栏失败，筛选仍会生效。', err);
    }
    lastListHash = newHash;
    renderResults();
  }

  function scheduleSearch(q) {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      applyListState(q, listState.category);
    }, 200);
  }

  function renderList(params) {
    clearTimeout(searchTimer);
    searchTimer = null;
    isComposing = false;

    var q = params.get('q') || '';
    var category = normalizeCategory(params.get('c') || '');
    listState = { q: q, category: category };

    var results = Store.query({ q: q, category: category });
    var categories = ['全部'].concat(Store.CATEGORIES.slice());

    appEl.innerHTML =
      '<section class="view view-list">' +
        '<section class="ai-panel home-ai-panel" aria-labelledby="home-gen-heading">' +
          '<div class="ai-panel-heading"><div><h1 id="home-gen-heading">AI 生成提示词</h1>' +
            '<p>描述你想做的空间，AI 帮你写成完整提示词。</p></div></div>' +
          '<div class="form-field"><label for="home-gen-idea">想做什么空间</label>' +
            '<textarea id="home-gen-idea" class="text-input" rows="2" maxlength="400" ' +
              'placeholder="例如：记录我每天背了多少单词"></textarea>' +
            '<div class="home-gen-examples" aria-label="示例灵感">' +
              '<button type="button" class="category-chip home-gen-example">记录我每天背了多少单词</button>' +
              '<button type="button" class="category-chip home-gen-example">一个纳指 K 线看板</button>' +
              '<button type="button" class="category-chip home-gen-example">修仙宗门养成游戏</button>' +
              '<button type="button" class="category-chip home-gen-example">每周食堂新菜记录</button>' +
            '</div>' +
          '</div>' +
          '<button type="button" class="btn btn-primary" id="home-gen-btn">开始生成</button>' +
        '</section>' +
        '<section class="list-hero">' +
          '<div class="list-intro">' +
            '<h1 class="page-title">发现提示词</h1>' +
            '<p class="page-subtitle">挑一条，带进你的下一次想象。</p>' +
          '</div>' +
          '<div class="search-row">' +
            '<input id="search-input" class="search-input" type="search" ' +
              'placeholder="搜索标题或正文，空格分隔多个关键词" aria-label="搜索提示词" ' +
              'autocomplete="off" value="' + escapeHtml(q) + '">' +
          '</div>' +
        '</section>' +
        '<div class="category-bar" id="category-bar" role="group" aria-label="按分类筛选">' +
          categories.map(categoryButtonHtml).join('') +
        '</div>' +
        '<div class="result-meta"><span id="result-count">共 ' + results.length + ' 条</span></div>' +
        '<div id="result-area" class="card-grid">' +
          (results.length ? results.map(cardHtml).join('') : emptyStateHtml()) +
        '</div>' +
      '</section>';

    searchInput = document.getElementById('search-input');
    resultArea = document.getElementById('result-area');
    resultCount = document.getElementById('result-count');
    categoryBar = document.getElementById('category-bar');

    var homeIdea = document.getElementById('home-gen-idea');
    document.querySelectorAll('.home-gen-example').forEach(function (button) {
      button.addEventListener('click', function () {
        homeIdea.value = button.textContent;
        homeIdea.focus();
      });
    });
    document.getElementById('home-gen-btn').addEventListener('click', function () {
      sessionStorage.setItem('home-gen-idea', homeIdea.value);
      window.location.hash = '#/new';
    });

    searchInput.addEventListener('input', function (event) {
      if (isComposing || event.isComposing) return;
      scheduleSearch(event.target.value);
    });

    searchInput.addEventListener('compositionstart', function () {
      isComposing = true;
      clearTimeout(searchTimer);
    });

    searchInput.addEventListener('compositionend', function () {
      isComposing = false;
      scheduleSearch(searchInput.value);
    });

    categoryBar.addEventListener('click', function (event) {
      var button = event.target.closest('button[data-category]');
      if (!button) return;
      clearTimeout(searchTimer);
      applyListState(searchInput.value, button.getAttribute('data-category'));
    });

    resultArea.addEventListener('click', function (event) {
      if (!event.target || event.target.id !== 'clear-filters') return;
      clearTimeout(searchTimer);
      searchInput.value = '';
      applyListState('', '全部');
      searchInput.focus();
    });
  }

  // 先尝试现代剪贴板 API，失败时退回隐藏 textarea + execCommand（file:// 下兼容）。
  function legacyCopy(text) {
    var textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    var succeeded = false;
    try {
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, textarea.value.length);
      succeeded = document.execCommand('copy');
    } catch (err) {
      console.warn('execCommand 复制失败。', err);
    }
    document.body.removeChild(textarea);
    return succeeded;
  }

  function copyToClipboard(text, onResult) {
    function tryLegacy() {
      onResult(legacyCopy(text));
    }

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        navigator.clipboard.writeText(text).then(function () {
          onResult(true);
        }, tryLegacy);
      } catch (err) {
        tryLegacy();
      }
    } else {
      tryLegacy();
    }
  }

  function copyPromptText(text, button) {
    var restoreTimer = null;

    function markResult(succeeded) {
      if (!succeeded) {
        showToast('复制失败，请手动选择正文复制');
        return;
      }
      if (!button) {
        showToast('已复制');
        return;
      }
      if (!button.dataset.originalText) {
        button.dataset.originalText = button.textContent;
      }
      button.textContent = '已复制 ✓';
      button.classList.add('is-copied');
      clearTimeout(restoreTimer);
      restoreTimer = setTimeout(function () {
        button.textContent = button.dataset.originalText || '复制提示词';
        button.classList.remove('is-copied');
      }, 2000);
      button.focus();
    }

    copyToClipboard(text, markResult);
  }

  // 相同 hash 不会触发 hashchange，需要主动重渲染。
  function goToHash(hash) {
    var target = hash || '#/';
    if (window.location.hash === target) {
      render();
    } else {
      window.location.hash = target;
    }
  }

  function setFieldError(name, message) {
    var errorEl = document.getElementById(name + '-error');
    var inputEl = document.getElementById(name + '-input');
    if (errorEl) {
      errorEl.textContent = message || '';
      errorEl.hidden = !message;
    }
    if (inputEl) {
      inputEl.classList.toggle('has-error', !!message);
      if (message) {
        inputEl.setAttribute('aria-invalid', 'true');
      } else {
        inputEl.removeAttribute('aria-invalid');
      }
    }
  }

  function clearAllFieldErrors() {
    ['title', 'category', 'content', 'author', 'image'].forEach(function (name) {
      setFieldError(name, '');
    });
  }

  function renderDetail(id) {
    var prompt = Store.getById(id);
    var backHash = lastListHash || '#/';
    var back = escapeHtml(backHash);

    if (!prompt) {
      appEl.innerHTML =
        '<section class="view view-detail">' +
          '<a class="back-link" href="' + back + '">← 返回列表</a>' +
          '<div class="empty-state detail-empty">' +
            '<h1 class="page-title">这条提示词不存在</h1>' +
            '<p class="page-subtitle">它可能已经被删除，或者链接有误。</p>' +
            '<p><a class="btn" href="' + back + '">返回列表</a></p>' +
          '</div>' +
        '</section>';
      return;
    }

    var isMine = !!prompt.mine;
    var author = isAnonymous(prompt.author) ? '匿名' : String(prompt.author).trim();
    var fullDate = formatDateTime(prompt.createdAt);

    appEl.innerHTML =
      '<section class="view view-detail">' +
        '<a class="back-link" href="' + back + '">← 返回列表</a>' +
        '<article class="detail-card">' +
          coverHtml(prompt, 'detail-image') +
          '<div class="detail-tags">' +
            '<span class="category-tag">' + escapeHtml(prompt.category) + '</span>' +
            (prompt.source === 'ai' ? '<span class="badge-ai">AI 生成</span>' : '') +
            (isMine ? '<span class="badge-my">我的</span>' : '') +
          '</div>' +
          '<h1 class="detail-title">' + escapeHtml(prompt.title) + '</h1>' +
          '<p class="detail-meta">' +
            '<span>作者：' + escapeHtml(author) + '</span>' +
            '<time datetime="' + escapeHtml(fullDate) + '">' + escapeHtml(fullDate) + '</time>' +
          '</p>' +
          '<div class="detail-actions">' +
            '<button type="button" class="btn btn-primary" id="copy-btn">复制提示词</button>' +
            (isMine
              ? '<button type="button" class="btn btn-danger" id="delete-btn">删除</button>'
              : '') +
          '</div>' +
          '<div class="detail-content">' + escapeHtml(prompt.content) + '</div>' +
        '</article>' +
      '</section>';

    var copyButton = document.getElementById('copy-btn');
    copyButton.addEventListener('click', function () {
      copyPromptText(prompt.content, copyButton);
    });

    if (isMine) {
      document.getElementById('delete-btn').addEventListener('click', function () {
        if (!window.confirm('确定删除这条提示词吗？删除后无法恢复。')) return;
        Store.remove(prompt.id).then(function (ok) {
          if (!ok) {
            showToast('删除失败，条目可能已不存在');
            return;
          }
          showToast('已删除');
          goToHash(lastListHash || '#/');
        }).catch(function () {
          showToast('删除失败，请检查网络后重试');
        });
      });
    }
  }

  function renderNew() {
    var back = escapeHtml(lastListHash || '#/');
    var lastAuthor = Store.getLastAuthor();
    var options = Store.CATEGORIES.map(function (category) {
      return '<option value="' + escapeHtml(category) + '">' +
        escapeHtml(category) + '</option>';
    }).join('');

    appEl.innerHTML =
      '<section class="view view-new">' +
        '<a class="back-link" href="' + back + '">← 返回列表</a>' +
        '<div class="list-intro">' +
          '<h1 class="page-title">提交提示词</h1>' +
          '<p class="page-subtitle">提交后会立刻出现在网站上，所有人都能看到。</p>' +
        '</div>' +
        '<section class="ai-panel" aria-labelledby="gen-heading">' +
          '<div class="ai-panel-heading"><div><h2 id="gen-heading">AI 生成提示词</h2>' +
            '<p>一句话描述你想做的空间，AI 帮你写成完整提示词。生成内容默认仅自己可见，点「分享到主页」才会公开。</p></div></div>' +
          '<div class="form-field"><label for="gen-idea">想做什么空间</label>' +
            '<textarea id="gen-idea" class="text-input" rows="2" maxlength="400" ' +
              'placeholder="例如：帮我管 10 个人的节日礼物"></textarea>' +
            '<p class="char-counter" id="gen-idea-counter">已输入 0 / 200</p></div>' +
          '<div class="form-field"><label for="gen-category">分类</label>' +
            '<select id="gen-category" class="select-input"><option value="">自动</option>' + options +
            '</select></div>' +
          '<div class="form-field"><span class="form-label">试试这些灵感</span><div class="chip-list">' +
            '<button type="button" class="category-chip gen-example" data-idea="记录我每天背了多少单词">记录我每天背了多少单词</button>' +
            '<button type="button" class="category-chip gen-example" data-idea="一个纳指 K 线看板">一个纳指 K 线看板</button>' +
            '<button type="button" class="category-chip gen-example" data-idea="修仙宗门养成游戏">修仙宗门养成游戏</button>' +
            '<button type="button" class="category-chip gen-example" data-idea="每周食堂新菜记录">每周食堂新菜记录</button>' +
          '</div></div>' +
          '<div class="avatar-picker"><h3>头像</h3>' +
            '<p class="field-hint">选择一种画风，或从角色灵感开始</p>' +
            '<div class="chip-list avatar-styles">' +
              '<button type="button" class="category-chip avatar-style" data-style="像素风" aria-pressed="false">像素风</button>' +
              '<button type="button" class="category-chip avatar-style" data-style="3D 公仔风" aria-pressed="false">3D 公仔</button>' +
              '<button type="button" class="category-chip avatar-style" data-style="日系动漫风" aria-pressed="false">日系动漫</button>' +
              '<button type="button" class="category-chip avatar-style" data-style="未来科技机器人风" aria-pressed="false">未来科技机器人</button>' +
              '<button type="button" class="category-chip avatar-style" data-style="专业商务助理风" aria-pressed="false">专业商务助理</button>' +
              '<button type="button" class="category-chip avatar-style" data-style="剪纸拼贴风" aria-pressed="false">剪纸拼贴</button>' +
            '</div>' +
            '<div class="avatar-examples">' +
              '<button type="button" class="avatar-card" data-avatar="Cozy Coach" data-description="温暖耐心、善于鼓励的陪伴教练">' +
                '<strong>Cozy Coach</strong><span>温暖耐心，善于鼓励</span></button>' +
              '<button type="button" class="avatar-card" data-avatar="Night-Owl Witch" data-description="夜猫子女巫，聪明俏皮又有点神秘">' +
                '<strong>Night-Owl Witch</strong><span>聪明俏皮，带点神秘</span></button>' +
              '<button type="button" class="avatar-card" data-avatar="Space Robot" data-description="好奇可靠、热爱探索的太空机器人">' +
                '<strong>Space Robot</strong><span>好奇可靠，热爱探索</span></button>' +
              '<button type="button" class="avatar-card" data-avatar="Tiny Dragon" data-description="勇敢可爱、喜欢收集宝物的小龙">' +
                '<strong>Tiny Dragon</strong><span>勇敢可爱，喜欢收集宝物</span></button>' +
            '</div>' +
          '</div>' +
          '<p class="field-error" id="gen-error" hidden></p>' +
          '<button type="button" class="btn btn-primary" id="gen-btn">生成提示词</button>' +
          '<div class="gen-preview" id="gen-preview" hidden>' +
            '<div class="form-field"><label for="gen-title">标题</label>' +
              '<input id="gen-title" class="text-input" type="text"></div>' +
            '<div class="form-field"><label for="gen-preview-category">分类</label>' +
              '<select id="gen-preview-category" class="select-input">' + options + '</select></div>' +
            '<div class="form-field"><label for="gen-content">提示词正文</label>' +
              '<textarea id="gen-content" class="textarea-input" rows="10"></textarea>' +
              '<p class="char-counter" id="gen-content-counter">已输入 0 / 5000</p></div>' +
            '<div class="gen-preview-actions"><button type="button" class="btn btn-primary" id="gen-copy-btn">复制提示词</button>' +
              '<button type="button" class="btn" id="gen-share-btn">分享到主页</button>' +
              '<button type="button" class="btn" id="gen-again-btn">再生成一次</button></div>' +
          '</div>' +
        '</section>' +
        '<form class="prompt-form" id="new-form" novalidate>' +
          '<div class="form-field">' +
            '<label for="title-input">标题 <span class="required">*</span></label>' +
            '<input id="title-input" name="title" class="text-input" type="text" ' +
              'autocomplete="off" placeholder="给这条提示词起个名字">' +
            '<p class="field-error" id="title-error" hidden></p>' +
          '</div>' +
          '<div class="form-field">' +
            '<label for="category-input">分类 <span class="required">*</span></label>' +
            '<select id="category-input" name="category" class="select-input">' +
              '<option value="">请选择分类</option>' + options +
            '</select>' +
            '<p class="field-error" id="category-error" hidden></p>' +
          '</div>' +
          '<div class="form-field">' +
            '<label for="content-input">提示词正文 <span class="required">*</span></label>' +
            '<textarea id="content-input" name="content" class="textarea-input" rows="10" ' +
              'placeholder="把完整的提示词写在这里，换行会保留"></textarea>' +
            '<p class="char-counter" id="content-counter">已输入 0 / 5000</p>' +
            '<p class="field-error" id="content-error" hidden></p>' +
          '</div>' +
          '<div class="form-field">' +
            '<label for="author-input">作者名 <span class="optional">（选填）</span></label>' +
            '<input id="author-input" name="author" class="text-input" type="text" ' +
              'autocomplete="nickname" placeholder="不填则显示「匿名」" value="' +
              escapeHtml(lastAuthor) + '">' +
            '<p class="field-error" id="author-error" hidden></p>' +
          '</div>' +
          '<div class="form-field">' +
            '<label for="image-input">封面图片 <span class="optional">（选填）</span></label>' +
            '<input id="image-input" name="image" class="file-input" type="file" accept="image/*">' +
            '<p class="field-hint">可选。图片会自动压缩到最长边 800px（JPEG 质量 0.75），压缩后仍超过 500KB 会被拒绝。</p>' +
            '<div class="image-preview" id="image-preview" hidden>' +
              '<img id="image-preview-img" alt="封面图片预览">' +
              '<button type="button" class="btn btn-small" id="image-remove-btn">移除图片</button>' +
            '</div>' +
            '<p class="field-error" id="image-error" hidden></p>' +
          '</div>' +
          '<p class="form-error" id="form-error" hidden></p>' +
          '<div class="form-actions">' +
            '<button type="submit" class="btn btn-primary">提交</button>' +
            '<button type="button" class="btn" id="cancel-btn">取消</button>' +
          '</div>' +
        '</form>' +
      '</section>';

    var form = document.getElementById('new-form');
    var titleInput = document.getElementById('title-input');
    var categoryInput = document.getElementById('category-input');
    var contentInput = document.getElementById('content-input');
    var authorInput = document.getElementById('author-input');
    var contentCounter = document.getElementById('content-counter');
    var formError = document.getElementById('form-error');
    var genIdea = document.getElementById('gen-idea');
    var genCategory = document.getElementById('gen-category');
    var genError = document.getElementById('gen-error');
    var genPreview = document.getElementById('gen-preview');
    var avatarStyle = '';
    var avatarDescription = '';

    var homeIdea = sessionStorage.getItem('home-gen-idea');
    if (homeIdea !== null) {
      genIdea.value = homeIdea;
      sessionStorage.removeItem('home-gen-idea');
      updateIdeaCounter();
    }

    function updateIdeaCounter() {
      document.getElementById('gen-idea-counter').textContent =
        '已输入 ' + Array.from(genIdea.value).length + ' / 200';
    }

    function selectAvatarStyle(style, button) {
      avatarStyle = avatarStyle === style ? '' : style;
      document.querySelectorAll('.avatar-style').forEach(function (item) {
        var active = item === button && avatarStyle === style;
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      if (avatarDescription || avatarStyle) {
        genIdea.value = '给我的 Muse 设计一个头像，' + avatarDescription +
          (avatarDescription && avatarStyle ? '，' : '') + avatarStyle;
        genCategory.value = '娱乐玩法';
        updateIdeaCounter();
      }
    }

    function runGeneration() {
      genError.hidden = true;
      genError.textContent = '';
      var buttons = [document.getElementById('gen-btn'), document.getElementById('gen-again-btn')];
      buttons.forEach(function (button) {
        if (button) { button.disabled = true; button.textContent = '生成中…'; }
      });
      Store.generate(genIdea.value, genCategory.value).then(function (result) {
        document.getElementById('gen-title').value = result.title;
        document.getElementById('gen-content').value = result.content;
        document.getElementById('gen-preview-category').value = result.category;
        document.getElementById('gen-content-counter').textContent =
          '已输入 ' + Array.from(result.content).length + ' / 5000';
        genPreview.hidden = false;
      }).catch(function (err) {
        genError.textContent = err && err.message ? err.message : '生成失败，请重试';
        genError.hidden = false;
      }).then(function () {
        buttons.forEach(function (button, index) {
          if (button) { button.disabled = false; button.textContent = index === 0 ? '生成提示词' : '再生成一次'; }
        });
      });
    }

    genIdea.addEventListener('input', updateIdeaCounter);
    document.querySelectorAll('.gen-example').forEach(function (button) {
      button.addEventListener('click', function () {
        genIdea.value = button.getAttribute('data-idea') || '';
        if (button.getAttribute('data-category')) genCategory.value = button.getAttribute('data-category');
        updateIdeaCounter();
      });
    });
    document.querySelectorAll('.avatar-style').forEach(function (button) {
      button.addEventListener('click', function () { selectAvatarStyle(button.getAttribute('data-style'), button); });
    });
    document.querySelectorAll('.avatar-card').forEach(function (button) {
      button.addEventListener('click', function () {
        avatarDescription = button.getAttribute('data-description') || '';
        document.querySelectorAll('.avatar-card').forEach(function (item) {
          item.classList.toggle('is-active', item === button);
        });
        genIdea.value = '给我的 Muse 设计一个头像，' + avatarDescription +
          (avatarStyle ? '，' + avatarStyle : '');
        genCategory.value = '娱乐玩法';
        updateIdeaCounter();
      });
    });
    document.getElementById('gen-btn').addEventListener('click', runGeneration);
    document.getElementById('gen-again-btn').addEventListener('click', runGeneration);
    document.getElementById('gen-content').addEventListener('input', function () {
      document.getElementById('gen-content-counter').textContent =
        '已输入 ' + Array.from(this.value).length + ' / 5000';
    });
    document.getElementById('gen-copy-btn').addEventListener('click', function () {
      copyToClipboard(document.getElementById('gen-content').value, function (succeeded) {
        showToast(succeeded ? '已复制，粘贴到你的 Muse 里用' : '复制失败，请手动选中复制');
      });
    });
    document.getElementById('gen-share-btn').addEventListener('click', function () {
      var shareButton = this;
      if (shareButton.disabled) return;
      shareButton.disabled = true;
      genError.hidden = true;
      genError.textContent = '';
      Store.add({
        title: document.getElementById('gen-title').value,
        content: document.getElementById('gen-content').value,
        category: document.getElementById('gen-preview-category').value,
        author: Store.getLastAuthor(),
        image: '',
        source: 'ai',
      }).then(function (entry) {
        showToast('已分享到主页');
        goToHash('#/p/' + encodeURIComponent(entry.id));
      }).catch(function (err) {
        genError.textContent = err && err.message ? err.message : '分享失败，请重试';
        genError.hidden = false;
        shareButton.disabled = false;
      });
    });

    function updateCounter() {
      contentCounter.textContent = '已输入 ' + Array.from(contentInput.value).length + ' / 5000';
    }

    updateCounter();

    titleInput.addEventListener('input', function () {
      setFieldError('title', '');
    });
    categoryInput.addEventListener('change', function () {
      setFieldError('category', '');
    });
    contentInput.addEventListener('input', function () {
      updateCounter();
      setFieldError('content', '');
    });
    authorInput.addEventListener('input', function () {
      setFieldError('author', '');
    });

    // 封面图片：选图后用 canvas 压缩到最长边 800px、JPEG 质量 0.75；
    // 压缩后仍超过 500KB 则拒绝。压缩好的 data URL 随提交一起发给服务端。
    var MAX_IMAGE_SIDE = 800;
    var MAX_IMAGE_BYTES = 500 * 1024;
    var imageInput = document.getElementById('image-input');
    var imagePreview = document.getElementById('image-preview');
    var imagePreviewImg = document.getElementById('image-preview-img');
    var imageRemoveBtn = document.getElementById('image-remove-btn');
    var selectedImage = '';
    var imageProcessing = false;

    function dataUrlBytes(dataUrl) {
      var comma = dataUrl.indexOf(',');
      var b64 = comma === -1 ? '' : dataUrl.slice(comma + 1);
      return Math.floor(b64.length * 3 / 4);
    }

    function compressImage(file) {
      return new Promise(function (resolve, reject) {
        var reader = new FileReader();
        reader.onerror = function () {
          reject(new Error('读取图片失败，请重试'));
        };
        reader.onload = function () {
          var img = new Image();
          img.onerror = function () {
            reject(new Error('图片无法读取，请换一张'));
          };
          img.onload = function () {
            var scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
            var width = Math.max(1, Math.round(img.naturalWidth * scale));
            var height = Math.max(1, Math.round(img.naturalHeight * scale));
            var canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            var ctx = canvas.getContext('2d');
            if (!ctx) {
              reject(new Error('浏览器不支持图片处理，请换一个浏览器'));
              return;
            }
            ctx.drawImage(img, 0, 0, width, height);
            var dataUrl;
            try {
              dataUrl = canvas.toDataURL('image/jpeg', 0.75);
            } catch (err) {
              reject(new Error('图片压缩失败，请换一张'));
              return;
            }
            if (dataUrlBytes(dataUrl) > MAX_IMAGE_BYTES) {
              reject(new Error('图片压缩后仍超过 500KB，请换一张更小的图'));
              return;
            }
            resolve(dataUrl);
          };
          img.src = reader.result;
        };
        reader.readAsDataURL(file);
      });
    }

    function clearImage() {
      selectedImage = '';
      imageInput.value = '';
      imagePreviewImg.removeAttribute('src');
      imagePreview.hidden = true;
      setFieldError('image', '');
    }

    imageInput.addEventListener('change', function () {
      var file = imageInput.files && imageInput.files[0];
      if (!file) {
        clearImage();
        return;
      }
      if (!file.type || file.type.indexOf('image/') !== 0) {
        clearImage();
        setFieldError('image', '请选择图片文件');
        return;
      }
      imageProcessing = true;
      setFieldError('image', '');
      compressImage(file).then(function (dataUrl) {
        selectedImage = dataUrl;
        imagePreviewImg.src = dataUrl;
        imagePreview.hidden = false;
      }).catch(function (err) {
        var message = (err && err.message) ? err.message : '图片处理失败';
        clearImage();
        setFieldError('image', message);
      }).then(function () {
        imageProcessing = false;
      });
    });

    imageRemoveBtn.addEventListener('click', clearImage);

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      clearAllFieldErrors();
      formError.hidden = true;
      formError.textContent = '';

      if (imageProcessing) {
        formError.textContent = '图片处理中，请稍候再提交';
        formError.hidden = false;
        return;
      }

      Store.add({
        title: titleInput.value,
        content: contentInput.value,
        category: categoryInput.value,
        author: authorInput.value,
        image: selectedImage,
      }).then(function (entry) {
        Store.setLastAuthor(authorInput.value);
        showToast('提交成功');
        goToHash('#/p/' + encodeURIComponent(entry.id));
      }).catch(function (err) {
        if (err && err.fields) {
          var firstInvalid = null;
          ['title', 'category', 'content', 'author', 'image'].forEach(function (name) {
            if (err.fields[name]) {
              setFieldError(name, err.fields[name]);
              if (!firstInvalid) firstInvalid = name;
            }
          });
          if (firstInvalid) {
            var inputEl = document.getElementById(firstInvalid + '-input');
            if (inputEl) inputEl.focus();
          }
          return;
        }
        formError.textContent = (err && err.message) ? err.message : '提交失败，请重试';
        formError.hidden = false;
        showToast('提交失败');
      });
    });

    document.getElementById('cancel-btn').addEventListener('click', function () {
      goToHash(lastListHash || '#/');
    });
  }

  function render() {
    // 离开列表页时取消尚未触发的搜索防抖，避免迟到的回调改写当前路由。
    clearTimeout(searchTimer);
    searchTimer = null;
    var route = parseHash();
    if (route.view === 'list') {
      lastListHash = window.location.hash || '#/';
      renderList(route.params);
    } else if (route.view === 'detail') {
      renderDetail(route.id);
    } else {
      renderNew();
    }
  }

  // 数据加载失败时显示错误页，不白屏。
  function renderLoadError() {
    appEl.innerHTML =
      '<section class="view view-list">' +
        '<div class="empty-state">' +
          '<h1 class="page-title">数据加载失败</h1>' +
          '<p class="page-subtitle">请检查网络后重试。v2 需要部署后访问，本地双击打开无法加载数据。</p>' +
          '<p><button type="button" class="btn" id="reload-btn">重新加载</button></p>' +
        '</div>' +
      '</section>';
    document.getElementById('reload-btn').addEventListener('click', function () {
      window.location.reload();
    });
  }

  // 先从服务端拉数据，拉到之后再按 hash 渲染；hash 变化时同样等数据就绪。
  var dataReady = Store.load();
  dataReady.catch(function (err) {
    console.warn('数据加载失败', err);
    renderLoadError();
  });

  function renderWhenReady() {
    dataReady.then(render, function () {
      // 加载失败时 renderLoadError 已在上面显示，不再重复渲染。
    });
  }

  window.addEventListener('hashchange', renderWhenReady);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderWhenReady);
  } else {
    renderWhenReady();
  }
})();
