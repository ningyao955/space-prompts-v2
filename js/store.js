// 数据层 v2：数据来自服务端 /api/prompts，不再用 localStorage 存条目。
// localStorage 现在只存两样东西：上次填的作者名、自己提交过的条目的删除凭证。
// 通过 window.Store 暴露给视图层，不使用 ES Module。
(function () {
  'use strict';

  var AUTHOR_KEY = 'space-prompts:author';
  // 自己提交过的条目 id -> 删除凭证（提交时服务端返回，只存在本机浏览器）。
  var TOKEN_KEY = 'space-prompts:tokens:v2';

  // 固定分类列表，顺序与页面筛选按钮一致。v1.1：跟随新种子数据的分类。
  var CATEGORIES = Object.freeze([
    '生活记录',
    '工作办公',
    '学习效率',
    '娱乐玩法',
    '出行规划',
    '其他',
  ]);

  // 服务端返回的全部条目缓存（种子 + 大家提交的），按 createdAt 倒序。
  var cache = [];
  var loaded = false;

  // 按字符（码点）计数，避免 emoji 等代理对被算成两个字符。
  function charLength(value) {
    return Array.from(value).length;
  }

  function loadTokens() {
    try {
      var raw = localStorage.getItem(TOKEN_KEY);
      if (!raw) return {};
      var data = JSON.parse(raw);
      return data && typeof data === 'object' ? data : {};
    } catch (err) {
      console.warn('读取删除凭证失败。', err);
      return {};
    }
  }

  function saveTokens(tokens) {
    try {
      localStorage.setItem(TOKEN_KEY, JSON.stringify(tokens));
    } catch (err) {
      console.warn('保存删除凭证失败。', err);
    }
  }

  function isMine(id) {
    return !!loadTokens()[id];
  }

  // 服务端条目统一归一化；mine 表示「是这台浏览器提交的」，决定是否显示「我的」角标和删除按钮。
  function normalize(entry) {
    return {
      id: entry.id,
      title: entry.title,
      content: entry.content,
      category: CATEGORIES.indexOf(entry.category) === -1 ? '其他' : entry.category,
      author: typeof entry.author === 'string' ? entry.author : '',
      createdAt: typeof entry.createdAt === 'number' && isFinite(entry.createdAt)
        ? entry.createdAt
        : Date.now(),
      image: typeof entry.image === 'string' ? entry.image : '',
      source: entry.source === 'seed' ? 'seed' : (entry.source === 'ai' ? 'ai' : 'local'),
      mine: isMine(entry.id),
    };
  }

  function sortCache() {
    cache.sort(function (a, b) {
      return b.createdAt - a.createdAt;
    });
  }

  function readJson(res) {
    return res.json().catch(function () {
      return {};
    });
  }

  // 首次加载：从服务端拉取全部条目。失败时返回 rejected Promise，页面显示加载失败。
  function load() {
    return fetch('/api/prompts', { headers: { 'Accept': 'application/json' } })
      .then(function (res) {
        if (!res.ok) throw new Error('加载失败（HTTP ' + res.status + '）');
        return res.json();
      })
      .then(function (data) {
        var list = data && Array.isArray(data.prompts) ? data.prompts : [];
        cache = list.filter(function (item) {
          return item && typeof item === 'object' &&
            typeof item.id === 'string' && item.id &&
            typeof item.title === 'string' &&
            typeof item.content === 'string';
        }).map(normalize);
        sortCache();
        loaded = true;
        return cache.slice();
      });
  }

  function ensureLoaded() {
    if (!loaded) throw new Error('数据尚未加载完成，请稍候再试');
  }

  // 读取全部条目：已按创建时间倒序，返回新数组。
  function getAll() {
    ensureLoaded();
    return cache.slice();
  }

  function getById(id) {
    if (!id) return null;
    ensureLoaded();
    for (var i = 0; i < cache.length; i++) {
      if (cache[i].id === id) return cache[i];
    }
    return null;
  }

  // 关键词搜索：空格分隔的每个词都必须在标题或正文中命中（不区分大小写）。
  function query(options) {
    var opts = options || {};
    var q = opts.q === undefined || opts.q === null ? '' : String(opts.q);
    var category = opts.category || '';
    var keywords = q.toLowerCase().split(/\s+/).filter(function (word) {
      return word.length > 0;
    });

    return getAll().filter(function (prompt) {
      if (category && category !== '全部' && prompt.category !== category) {
        return false;
      }
      if (keywords.length === 0) return true;
      var haystack = (String(prompt.title) + '\n' + String(prompt.content)).toLowerCase();
      return keywords.every(function (word) {
        return haystack.indexOf(word) !== -1;
      });
    });
  }

  // 与 v1 完全相同的校验规则与错误文案；失败返回 rejected Promise，error.fields 记录字段错误。
  function validate(input) {
    var data = input || {};
    var fields = {};

    var title = typeof data.title === 'string' ? data.title.trim() : '';
    var content = typeof data.content === 'string' ? data.content.trim() : '';
    var category = typeof data.category === 'string' ? data.category : '';
    var author = typeof data.author === 'string' ? data.author.trim() : '';
    // image 可选：前端压缩好的 data URL，原样传给服务端校验；空串表示无图。
    var image = typeof data.image === 'string' ? data.image : '';

    if (!title) {
      fields.title = '请输入标题';
    } else if (charLength(title) > 80) {
      fields.title = '标题不能超过 80 字';
    }

    if (!content) {
      fields.content = '请输入提示词正文';
    } else if (charLength(content) > 5000) {
      fields.content = '正文不能超过 5000 字';
    }

    if (!category) {
      fields.category = '请选择分类';
    } else if (CATEGORIES.indexOf(category) === -1) {
      fields.category = '分类不在可选范围内';
    }

    if (charLength(author) > 30) {
      fields.author = '作者名不能超过 30 字';
    }

    return { fields: fields, values: { title: title, content: content, category: category, author: author, image: image } };
  }

  // 提交到服务端。成功后把删除凭证存到本机，并把新条目放进缓存，返回新条目（Promise）。
  function add(input) {
    var check = validate(input);
    if (Object.keys(check.fields).length > 0) {
      var validationError = new Error('请检查表单内容');
      validationError.fields = check.fields;
      return Promise.reject(validationError);
    }

    var body = check.values;
    if (input && input.source === 'ai') body.source = 'ai';

    return fetch('/api/prompts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(body),
    })
      .then(function (res) {
        return readJson(res).then(function (data) {
          if (!res.ok) {
            var err = new Error((data && data.error) || '提交失败，请重试');
            if (data && data.fields) err.fields = data.fields;
            throw err;
          }
          return data;
        });
      })
      .then(function (data) {
        var entry = normalize(data.prompt);
        entry.mine = true;
        var tokens = loadTokens();
        if (data.deleteToken) tokens[entry.id] = data.deleteToken;
        saveTokens(tokens);
        cache.push(entry);
        sortCache();
        return entry;
      })
      .catch(function (err) {
        if (err && err.fields) throw err;
        if (err instanceof TypeError) throw new Error('提交失败：网络异常，请检查网络后重试');
        throw err;
      });
  }

  function generate(idea, category) {
    return fetch('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ idea: idea, category: category || '' }),
    }).then(function (res) {
      return readJson(res).then(function (data) {
        if (!res.ok) throw new Error((data && data.error) || '生成失败，请重试');
        return { title: data.title, content: data.content, category: data.category };
      });
    }).catch(function (err) {
      if (err instanceof TypeError) throw new Error('生成失败：网络异常，请检查网络后重试');
      throw err;
    });
  }

  // 只允许删除本机提交过的条目（有删除凭证才发请求）。成功返回 true，否则返回 false。
  function remove(id) {
    if (!id) return Promise.resolve(false);
    var tokens = loadTokens();
    var token = tokens[id];
    if (!token) return Promise.resolve(false);

    return fetch('/api/prompts?id=' + encodeURIComponent(id), {
      method: 'DELETE',
      headers: { 'Accept': 'application/json', 'x-delete-token': token },
    })
      .then(function (res) {
        if (res.status === 404 || res.status === 403) return false;
        if (!res.ok) throw new Error('删除失败（HTTP ' + res.status + '）');
        cache = cache.filter(function (item) {
          return item.id !== id;
        });
        delete tokens[id];
        saveTokens(tokens);
        return true;
      })
      .catch(function (err) {
        if (err instanceof TypeError) throw new Error('删除失败：网络异常，请检查网络后重试');
        throw err;
      });
  }

  function getLastAuthor() {
    try {
      var name = localStorage.getItem(AUTHOR_KEY);
      return typeof name === 'string' ? name.trim() : '';
    } catch (err) {
      console.warn('读取上次作者名失败。', err);
      return '';
    }
  }

  function setLastAuthor(name) {
    var value = typeof name === 'string' ? name.trim() : '';
    try {
      if (value) {
        localStorage.setItem(AUTHOR_KEY, value);
      } else {
        localStorage.removeItem(AUTHOR_KEY);
      }
    } catch (err) {
      console.warn('保存上次作者名失败。', err);
    }
  }

  window.Store = {
    CATEGORIES: CATEGORIES,
    load: load,
    getAll: getAll,
    getById: getById,
    query: query,
    add: add,
    generate: generate,
    remove: remove,
    getLastAuthor: getLastAuthor,
    setLastAuthor: setLastAuthor,
  };
})();
