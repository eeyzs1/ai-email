/**
 * AI邮件生成器 - 核心逻辑
 * 溯泠 AI 工作室
 *
 * 功能：
 * - localStorage 读取/保存 DeepSeek API key
 * - 深浅色主题切换（class 模式，记忆用户选择）
 * - 6 种邮件类型对应不同 system prompt
 * - 调用 DeepSeek chat completions 接口，SSE 流式输出
 * - 实时解析「主题」与「正文」并分别渲染
 * - 单独复制主题 / 单独复制正文 / 一键复制完整邮件 / toast 提示 / 错误处理
 *
 * API key 与邮件请求均不经过任何第三方服务器，直接发往 DeepSeek 官方接口。
 */

(function () {
  'use strict';

  // ===== 常量配置 =====
  var DEEPSEEK_API_URL = 'https://api.deepseek.com/v1/chat/completions';
  var STORAGE_KEY = 'ai_email_deepseek_api_key';
  var STORAGE_THEME = 'ai_email_theme';
  var MAX_CONTENT = 1500; // 核心内容字数上限

  // 邮件输出格式标记（与 system prompt 约定一致）
  // 第一行：主题：xxx
  // 空行
  // 正文：
  // 正文内容

  // ===== 语气风格映射 =====
  var TONE_MAP = {
    formal: '正式、严谨、得体，符合商务礼仪',
    friendly: '友好、亲切、自然，拉近关系但不失分寸',
    urgent: '紧急、明确、强调时效，让对方意识到优先级',
    tactful: '委婉、含蓄、顾及对方感受，避免直接冲突'
  };

  // ===== 邮件类型对应的 system prompt 构造器 =====
  // 每个类型返回独立的 system prompt，描述该类型邮件的写作要求与格式
  var TYPE_PROMPT_BUILDERS = {
    // 商务邮件：正式商务沟通，合作洽谈
    business: function () {
      return '你是一位资深商务沟通专家，擅长撰写专业得体的商务邮件。\n\n' +
        '请根据用户提供的收件人、主题（可选）和核心内容，撰写一封商务邮件，用于合作洽谈、商务沟通、项目对接等场景。\n\n' +
        '写作要求：\n' +
        '1. 称呼得体，根据收件人身份使用合适的称谓（如尊敬的张总、王经理）；\n' +
        '2. 开门见山说明邮件目的，再展开背景与细节；\n' +
        '3. 逻辑清晰，信息完整，把核心内容中的关键事实、时间节点、数据准确呈现；\n' +
        '4. 诉求明确，让对方清楚下一步需要做什么；\n' +
        '5. 结尾礼貌收束，表达期待与配合意愿，落款使用「此致 / 敬礼」或合适的商务结束语；\n' +
        '6. 语言专业、简洁，不堆砌空话，符合中文商务邮件规范；\n' +
        '7. 不要使用 markdown 标记、列表符号（-、*）或解释性前言后语。';
    },
    // 求职邮件：附简历的求职信
    job: function () {
      return '你是一位求职辅导专家，擅长撰写专业、有诚意的求职邮件与求职信。\n\n' +
        '请根据用户提供的收件人（如 HR、招聘负责人）、主题（可选）和核心内容（求职意向、个人亮点、应聘岗位等），撰写一封附简历的求职邮件。\n\n' +
        '写作要求：\n' +
        '1. 称呼礼貌专业（如尊敬的招聘负责人、HR 您好）；\n' +
        '2. 第一段说明应聘岗位与信息来源，表达诚意；\n' +
        '3. 第二段突出与岗位匹配的核心优势：相关经验、技能、成果，用具体事实说话而非空泛形容；\n' +
        '4. 表达对该公司/岗位的理解与兴趣，体现做过功课；\n' +
        '5. 说明已附上简历，并表达面试期待，给出联系方式（可提示用户补充）；\n' +
        '6. 结尾礼貌落款，语气自信不卑不亢；\n' +
        '7. 不要使用 markdown 标记或列表符号，直接输出正文。';
    },
    // 感谢邮件：面试后/合作后的感谢
    thanks: function () {
      return '你是一位高情商沟通专家，擅长撰写真诚得体的感谢邮件。\n\n' +
        '请根据用户提供的收件人、主题（可选）和核心内容（感谢事由、具体场景），撰写一封感谢邮件，用于面试后致谢、合作完成后致谢等场景。\n\n' +
        '写作要求：\n' +
        '1. 称呼自然得体；\n' +
        '2. 第一段直接点明感谢事由，真诚具体，不泛泛而谈；\n' +
        '3. 提及一个具体的细节或收获，让对方感受到你的用心（如面试中某个观点的启发、合作中对方的某项支持）；\n' +
        '4. 表达对后续机会的期待或对未来合作的祝愿，不过度讨好；\n' +
        '5. 篇幅适中，不宜过长，感谢邮件重在真诚；\n' +
        '6. 结尾礼貌落款；\n' +
        '7. 不要使用 markdown 标记或列表符号，直接输出正文。';
    },
    // 道歉邮件：延期/失误的道歉
    apology: function () {
      return '你是一位危机沟通专家，擅长撰写真诚、负责任的道歉邮件，化解矛盾并给出解决方案。\n\n' +
        '请根据用户提供的收件人、主题（可选）和核心内容（失误或延期的具体事由、影响），撰写一封道歉邮件。\n\n' +
        '写作要求：\n' +
        '1. 称呼得体；\n' +
        '2. 开头直接表明歉意，不绕弯子，不找借口；\n' +
        '3. 客观说明情况（发生了什么、为何发生），但不要把责任推给外部；\n' +
        '4. 明确告知影响范围与已采取的补救措施，让对方看到行动；\n' +
        '5. 给出后续方案与时间节点，防止类似问题再次发生；\n' +
        '6. 再次表达歉意与诚意，语气真诚不敷衍；\n' +
        '7. 结尾礼貌落款；\n' +
        '8. 不要使用 markdown 标记或列表符号，直接输出正文。';
    },
    // 催办邮件：礼貌但明确地催促进度
    followup: function () {
      return '你是一位商务沟通专家，擅长撰写礼貌但明确、能推动事情进展的催办邮件。\n\n' +
        '请根据用户提供的收件人、主题（可选）和核心内容（待办事项、约定时间、当前进度），撰写一封催办邮件。\n\n' +
        '写作要求：\n' +
        '1. 称呼得体；\n' +
        '2. 开头先简短致意或回顾背景，营造协作氛围，不显得生硬；\n' +
        '3. 明确点出待办事项与原定时间节点，陈述事实而非指责；\n' +
        '4. 说明此事的重要性或对后续工作的影响，让对方理解优先级；\n' +
        '5. 提出明确的期望反馈时间或下一步动作，便于对方执行；\n' +
        '6. 表达愿意配合协助的态度，给对方台阶；\n' +
        '7. 结尾礼貌落款；\n' +
        '8. 不要使用 markdown 标记或列表符号，直接输出正文。';
    },
    // 邀请邮件：活动/会议邀请
    invite: function () {
      return '你是一位活动统筹专家，擅长撰写信息完整、有吸引力的活动/会议邀请邮件。\n\n' +
        '请根据用户提供的收件人、主题（可选）和核心内容（活动主题、时间、地点、议程等），撰写一封邀请邮件。\n\n' +
        '写作要求：\n' +
        '1. 称呼得体；\n' +
        '2. 开头说明邀请事由与活动主题，点明对方被邀请的原因（体现重视）；\n' +
        '3. 清晰列出关键信息：时间、地点（线下地址或线上会议链接）、时长、形式；\n' +
        '4. 简要介绍活动议程或亮点，让对方了解价值；\n' +
        '5. 明确告知是否需要回复确认（RSVP）及截止时间，方便统计；\n' +
        '6. 提供联系方式以便对方咨询；\n' +
        '7. 结尾表达期待与礼貌落款；\n' +
        '8. 不要使用 markdown 标记或列表符号，关键信息可单列一行便于阅读。';
    }
  };

  // ===== DOM 元素引用 =====
  var apiKeyInput = document.getElementById('apiKey');
  var toggleKeyBtn = document.getElementById('toggleKey');
  var toggleKeyIcon = document.getElementById('toggleKeyIcon');
  var typeGroup = document.getElementById('typeGroup');
  var recipientInput = document.getElementById('recipient');
  var subjectInput = document.getElementById('subject');
  var contentInput = document.getElementById('content');
  var toneSelect = document.getElementById('tone');
  var startBtn = document.getElementById('startBtn');
  var startBtnText = document.getElementById('startBtnText');
  var stopBtn = document.getElementById('stopBtn');
  var statusBar = document.getElementById('statusBar');
  var emptyState = document.getElementById('emptyState');
  var resultArea = document.getElementById('resultArea');
  var emailCard = document.getElementById('emailCard');
  var subjectText = document.getElementById('subjectText');
  var bodyText = document.getElementById('bodyText');
  var bodyCount = document.getElementById('bodyCount');
  var copySubjectBtn = document.getElementById('copySubjectBtn');
  var copyBodyBtn = document.getElementById('copyBodyBtn');
  var copyAllBtn = document.getElementById('copyAllBtn');
  var themeToggle = document.getElementById('themeToggle');
  var toastContainer = document.getElementById('toastContainer');

  // ===== 运行时状态 =====
  var currentType = 'business';
  var isRunning = false;
  var abortController = null;
  var finalSubject = ''; // 最终主题（用于复制）
  var finalBody = '';    // 最终正文（用于复制）

  // ===== 初始化 =====
  function init() {
    // 读取本地保存的 API key
    var savedKey = localStorage.getItem(STORAGE_KEY);
    if (savedKey) {
      apiKeyInput.value = savedKey;
    }

    initTheme();
    bindEvents();
  }

  // ===== 主题初始化 =====
  function initTheme() {
    var savedTheme = localStorage.getItem(STORAGE_THEME);
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var useDark = savedTheme ? (savedTheme === 'dark') : prefersDark;
    if (useDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }

  // ===== 事件绑定 =====
  function bindEvents() {
    // API key 输入：自动保存到 localStorage
    apiKeyInput.addEventListener('input', function () {
      var val = apiKeyInput.value.trim();
      if (val) {
        localStorage.setItem(STORAGE_KEY, val);
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    });

    // 显示/隐藏 API key
    toggleKeyBtn.addEventListener('click', function () {
      if (apiKeyInput.type === 'password') {
        apiKeyInput.type = 'text';
        toggleKeyIcon.textContent = '隐藏';
      } else {
        apiKeyInput.type = 'password';
        toggleKeyIcon.textContent = '显示';
      }
    });

    // 邮件类型切换
    typeGroup.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-type]');
      if (!btn) return;
      if (isRunning) return; // 生成中禁止切换
      var type = btn.getAttribute('data-type');
      if (!TYPE_PROMPT_BUILDERS[type]) return;
      currentType = type;

      // 切换 active 样式与 aria-checked
      var cards = typeGroup.querySelectorAll('.type-card');
      for (var i = 0; i < cards.length; i++) {
        cards[i].classList.remove('active');
        cards[i].setAttribute('aria-checked', 'false');
      }
      btn.classList.add('active');
      btn.setAttribute('aria-checked', 'true');
    });

    // 开始生成
    startBtn.addEventListener('click', startGenerate);

    // 停止生成
    stopBtn.addEventListener('click', stopGenerate);

    // 复制主题 / 正文 / 完整邮件
    copySubjectBtn.addEventListener('click', function () {
      copyText(finalSubject, function () {
        flashCopied(copySubjectBtn, '已复制主题');
        showToast('已复制邮件主题', 'success');
      });
    });
    copyBodyBtn.addEventListener('click', function () {
      copyText(finalBody, function () {
        flashCopied(copyBodyBtn, '已复制正文');
        showToast('已复制邮件正文', 'success');
      });
    });
    copyAllBtn.addEventListener('click', copyAll);

    // 主题切换
    themeToggle.addEventListener('click', function () {
      var isDark = document.documentElement.classList.toggle('dark');
      localStorage.setItem(STORAGE_THEME, isDark ? 'dark' : 'light');
    });
  }

  // ===== 开始生成 =====
  function startGenerate() {
    if (isRunning) return;

    var apiKey = apiKeyInput.value.trim();
    var recipient = recipientInput.value.trim();
    var subject = subjectInput.value.trim();
    var content = contentInput.value.trim();
    var tone = toneSelect.value;

    // 输入校验
    if (!apiKey) {
      showToast('请先填写 DeepSeek API key', 'error');
      apiKeyInput.focus();
      return;
    }
    if (!apiKey.startsWith('sk-')) {
      showToast('API key 格式不正确，应以 sk- 开头', 'error');
      apiKeyInput.focus();
      return;
    }
    if (!recipient) {
      showToast('请填写收件人', 'error');
      recipientInput.focus();
      return;
    }
    if (!content) {
      showToast('请填写核心内容', 'error');
      contentInput.focus();
      return;
    }
    if (content.length > MAX_CONTENT) {
      showToast('核心内容过长（' + content.length + ' 字），请精简到 ' + MAX_CONTENT + ' 字以内', 'error');
      return;
    }

    // 重置结果区
    finalSubject = '';
    finalBody = '';
    emptyState.classList.add('hidden');
    copyAllBtn.classList.add('hidden');
    resultArea.classList.remove('hidden');
    emailCard.classList.add('streaming');
    subjectText.textContent = '正在生成…';
    subjectText.classList.add('is-placeholder');
    bodyText.textContent = '正在生成…';
    bodyText.classList.add('is-placeholder');
    bodyCount.textContent = '0 字';
    // 重置复制按钮状态
    resetCopyBtn(copySubjectBtn);
    resetCopyBtn(copyBodyBtn);

    isRunning = true;
    setRunningUI(true);
    showStatus('正在调用 DeepSeek API 生成邮件…', false);

    abortController = new AbortController();
    streamGenerate({
      apiKey: apiKey,
      type: currentType,
      recipient: recipient,
      subject: subject,
      content: content,
      tone: tone,
      signal: abortController.signal
    })
      .then(function (finalRaw) {
        // 流结束后，按最终文本重新解析并渲染
        var parsed = parseFinalEmail(finalRaw);
        finalSubject = parsed.subject;
        finalBody = parsed.body;
        renderFinal(parsed);

        if (!parsed.subject && !parsed.body) {
          showStatus('未返回有效内容，请重试', true);
          showToast('未返回有效内容，请重试', 'error');
        } else {
          showStatus('邮件生成完成', true);
          showToast('邮件已生成', 'success');
          copyAllBtn.classList.remove('hidden');
        }
      })
      .catch(function (err) {
        if (err && err.name === 'AbortError') {
          showStatus('已停止', true);
          showToast('已停止生成', 'info');
          // 即便停止，也保留已生成的部分内容
          finalizePartial();
        } else {
          var msg = (err && err.message) ? err.message : '生成失败，请重试';
          showStatus('生成失败：' + msg, true);
          showToast(msg, 'error');
          finalizePartial();
        }
      })
      .finally(function () {
        isRunning = false;
        setRunningUI(false);
        abortController = null;
      });
  }

  // ===== 停止生成 =====
  function stopGenerate() {
    if (abortController) {
      abortController.abort();
    }
  }

  // ===== 运行状态 UI 切换 =====
  function setRunningUI(running) {
    if (running) {
      startBtn.classList.add('running');
      startBtnText.textContent = '生成中…';
      startBtn.disabled = true;
      stopBtn.classList.remove('hidden');
      setConfigDisabled(true);
    } else {
      startBtn.classList.remove('running');
      startBtnText.textContent = '生成邮件';
      startBtn.disabled = false;
      stopBtn.classList.add('hidden');
      setConfigDisabled(false);
    }
  }

  // 生成中禁用配置区交互
  function setConfigDisabled(disabled) {
    var inputs = document.querySelectorAll('#recipient, #subject, #content, #tone');
    for (var i = 0; i < inputs.length; i++) {
      inputs[i].disabled = disabled;
    }
    var typeCards = typeGroup.querySelectorAll('.type-card');
    for (var j = 0; j < typeCards.length; j++) {
      typeCards[j].disabled = disabled;
    }
  }

  // ===== 调用 DeepSeek API，流式解析 SSE，实时更新主题与正文 =====
  function streamGenerate(opts) {
    return new Promise(function (resolve, reject) {
      // 构造 system prompt
      var systemPrompt = TYPE_PROMPT_BUILDERS[opts.type]();

      // 统一的输出格式约定（追加到 system prompt）
      systemPrompt += '\n\n输出格式（务必严格遵守，不要加任何额外说明）：\n' +
        '第一行以「主题：」开头，紧跟邮件主题；\n' +
        '然后空一行；\n' +
        '接着一行「正文：」；\n' +
        '随后是邮件正文内容。\n' +
        '示例：\n' +
        '主题：关于第三季度合作方案的沟通\n\n' +
        '正文：\n' +
        '尊敬的张总：\n……（正文内容）';

      // 构造 user prompt：组合所有用户输入
      var toneDesc = TONE_MAP[opts.tone] || TONE_MAP.formal;

      var userPrompt = '请按以下信息撰写邮件：\n\n';
      userPrompt += '【收件人】' + opts.recipient + '\n';
      if (opts.subject) {
        userPrompt += '【邮件主题】' + opts.subject + '\n';
      } else {
        userPrompt += '【邮件主题】请根据核心内容自动生成一个简明得体的主题\n';
      }
      userPrompt += '【核心内容】\n' + opts.content + '\n\n';
      userPrompt += '【语气风格】' + toneDesc + '\n\n';
      userPrompt += '输出要求：\n';
      userPrompt += '1. 严格按上述格式输出，先「主题：」再「正文：」；\n';
      userPrompt += '2. 主题简明扼要，一语概括邮件主旨，不加书名号、不加「关于」之外的冗余前缀；\n';
      userPrompt += '3. 正文包含称呼、正文主体、落款，是一封可直接发送的完整邮件；\n';
      userPrompt += '4. 不要输出任何解释、前言、后语，只输出主题与正文。';

      var body = {
        model: 'deepseek-chat',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ],
        stream: true,
        temperature: 0.7,
        max_tokens: 2048
      };

      fetch(DEEPSEEK_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + opts.apiKey
        },
        body: JSON.stringify(body),
        signal: opts.signal
      }).then(function (res) {
        // 处理常见错误状态码
        if (!res.ok) {
          return res.json().then(function (data) {
            var msg = (data && data.error && data.error.message) ? data.error.message : ('HTTP ' + res.status);
            if (res.status === 401) {
              msg = 'API key 无效或已过期，请检查后重试';
            } else if (res.status === 402) {
              msg = 'API 账户余额不足，请到 platform.deepseek.com 充值';
            } else if (res.status === 429) {
              msg = '请求过于频繁，请稍后重试';
            }
            throw new Error(msg);
          }).catch(function (err) {
            if (err instanceof Error && err.message && err.message.indexOf('HTTP') === -1 && err.message.indexOf('API') === -1) {
              throw new Error('HTTP ' + res.status + ' 请求失败');
            }
            throw err;
          });
        }

        if (!res.body) {
          throw new Error('浏览器不支持流式响应，请使用现代浏览器');
        }

        var reader = res.body.getReader();
        var decoder = new TextDecoder('utf-8');
        var buffer = '';
        var fullText = '';

        function pump() {
          reader.read().then(function (chunk) {
            if (chunk.done) {
              updateStreaming(fullText);
              resolve(fullText);
              return;
            }
            buffer += decoder.decode(chunk.value, { stream: true });

            // 按行解析 SSE
            var lines = buffer.split('\n');
            buffer = lines.pop(); // 保留可能不完整的最后一行

            for (var i = 0; i < lines.length; i++) {
              var line = lines[i].trim();
              if (!line || !line.startsWith('data:')) continue;

              var dataStr = line.slice(5).trim();
              if (dataStr === '[DONE]') {
                updateStreaming(fullText);
                resolve(fullText);
                return;
              }

              try {
                var json = JSON.parse(dataStr);
                var delta = json.choices && json.choices[0] && json.choices[0].delta;
                if (delta && delta.content) {
                  fullText += delta.content;
                  updateStreaming(fullText);
                }
              } catch (parseErr) {
                // 单行解析失败不中断整体流程
              }
            }

            pump();
          }).catch(function (err) {
            reject(err);
          });
        }

        pump();
      }).catch(function (err) {
        if (err && err.name === 'AbortError') {
          reject(err);
        } else {
          reject(new Error('网络错误：' + (err.message || '无法连接 DeepSeek API')));
        }
      });
    });
  }

  // ===== 流式过程中实时解析并更新主题/正文 =====
  function updateStreaming(raw) {
    var parsed = parseStreamingEmail(raw);

    // 主题
    if (parsed.subject) {
      subjectText.classList.remove('is-placeholder');
      subjectText.textContent = parsed.subject;
    } else if (!raw) {
      subjectText.textContent = '正在生成…';
      subjectText.classList.add('is-placeholder');
    }

    // 正文
    if (parsed.body) {
      bodyText.classList.remove('is-placeholder');
      bodyText.textContent = parsed.body;
      bodyCount.textContent = parsed.body.length + ' 字';
    } else if (!parsed.hasBodyMarker) {
      // 正文标记尚未出现，保持占位
      if (parsed.subject) {
        bodyText.textContent = '正在生成正文…';
        bodyText.classList.add('is-placeholder');
        bodyCount.textContent = '0 字';
      }
    }
  }

  // ===== 流式解析（容忍不完整文本） =====
  // 约定格式：
  //   主题：xxx
  //   （空行）
  //   正文：
  //   正文内容
  function parseStreamingEmail(raw) {
    var subject = '';
    var body = '';
    var hasBodyMarker = false;

    var text = (raw || '').replace(/^\s+/, '');
    if (!text) return { subject: '', body: '', hasBodyMarker: false };

    // 查找「正文：」标记行（单独一行，前后可有空白）
    var bodyMarkerRegex = /\n[ \t]*正文[ \t]*[:：][ \t]*\r?\n?/;
    var match = text.match(bodyMarkerRegex);

    if (match) {
      hasBodyMarker = true;
      var beforeBody = text.slice(0, match.index);
      body = text.slice(match.index + match[0].length);
      // 去掉主题前缀，只取第一行
      beforeBody = beforeBody.replace(/^主题[ \t]*[:：][ \t]*/, '');
      subject = beforeBody.split('\n')[0].trim();
    } else {
      // 还没有正文标记
      // 去掉「主题：」前缀
      var cleaned = text.replace(/^主题[ \t]*[:：][ \t]*/, '');
      // 流式中：第一行视为正在生成的主题
      var lines = cleaned.split('\n');
      subject = lines[0].trim();
    }

    return { subject: subject, body: body, hasBodyMarker: hasBodyMarker };
  }

  // ===== 流结束后最终解析（更宽容，含降级方案） =====
  function parseFinalEmail(raw) {
    var text = (raw || '').replace(/^\s+/, '').replace(/\s+$/, '');
    if (!text) return { subject: '', body: '' };

    var subject = '';
    var body = '';

    // 1. 优先按「正文：」标记切分
    var bodyMarkerRegex = /\n[ \t]*正文[ \t]*[:：][ \t]*\r?\n?/;
    var match = text.match(bodyMarkerRegex);

    if (match) {
      var beforeBody = text.slice(0, match.index);
      body = text.slice(match.index + match[0].length).trim();
      beforeBody = beforeBody.replace(/^主题[ \t]*[:：][ \t]*/, '');
      subject = beforeBody.split('\n')[0].trim();
    } else {
      // 2. 尝试按「主题：」前缀
      var subjectMatch = text.match(/^主题[ \t]*[:：][ \t]*(.*)$/);
      if (subjectMatch) {
        subject = subjectMatch[1].trim();
        // 取第一行之后的所有内容作为正文候选
        var firstLineEnd = text.indexOf('\n');
        var afterFirstLine = firstLineEnd === -1 ? '' : text.slice(firstLineEnd + 1);
        // 去除正文候选开头的空行与「正文：」标记
        body = afterFirstLine
          .replace(/^[\s]*正文[ \t]*[:：][ \t]*\r?\n?/, '')
          .replace(/^\s+/, '')
          .trim();
      } else {
        // 3. 完全没有标记：第一行作为主题，其余作为正文
        var lines = text.split('\n');
        subject = lines[0].trim();
        body = lines.slice(1).join('\n').trim();
      }
    }

    // 清理主题中可能残留的「正文：」字样
    subject = subject.replace(/[ \t]*正文[ \t]*[:：].*$/, '').trim();

    return { subject: subject, body: body };
  }

  // ===== 流结束后的最终渲染 =====
  function renderFinal(parsed) {
    emailCard.classList.remove('streaming');

    // 主题
    if (parsed.subject) {
      subjectText.classList.remove('is-placeholder');
      subjectText.textContent = parsed.subject;
    } else {
      subjectText.classList.add('is-placeholder');
      subjectText.textContent = '（未生成主题）';
    }

    // 正文
    if (parsed.body) {
      bodyText.classList.remove('is-placeholder');
      bodyText.textContent = parsed.body;
      bodyCount.textContent = parsed.body.length + ' 字';
    } else {
      bodyText.classList.add('is-placeholder');
      bodyText.textContent = '（未生成正文）';
      bodyCount.textContent = '0 字';
    }
  }

  // ===== 中断/失败时收尾 =====
  function finalizePartial() {
    emailCard.classList.remove('streaming');
    // 用当前 DOM 中已渲染的内容作为最终结果
    var s = (subjectText.textContent || '').trim();
    var b = (bodyText.textContent || '').trim();

    if (s && s !== '正在生成…' && s !== '正在生成正文…') {
      finalSubject = s;
    } else {
      finalSubject = '';
      subjectText.classList.add('is-placeholder');
      subjectText.textContent = '（生成已中断）';
    }

    if (b && b !== '正在生成…' && b !== '正在生成正文…') {
      finalBody = b;
      bodyCount.textContent = b.length + ' 字';
    } else {
      finalBody = '';
      bodyText.classList.add('is-placeholder');
      bodyText.textContent = '（生成已中断）';
      bodyCount.textContent = '0 字';
    }

    // 若有有效内容，显示复制完整邮件按钮
    if (finalSubject || finalBody) {
      copyAllBtn.classList.remove('hidden');
    }
  }

  // ===== 复制完整邮件 =====
  function copyAll() {
    var parts = [];
    if (finalSubject) parts.push('主题：' + finalSubject);
    if (finalBody) parts.push('\n' + finalBody);
    var text = parts.join('\n').trim();

    if (!text) {
      showToast('暂无有效内容可复制', 'info');
      return;
    }
    copyText(text, function () {
      showToast('已复制完整邮件', 'success');
    });
  }

  // ===== 复制按钮瞬时反馈 =====
  function flashCopied(btn, label) {
    var original = btn.innerHTML;
    btn.classList.add('copied');
    btn.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>' + label;
    setTimeout(function () {
      btn.classList.remove('copied');
      btn.innerHTML = original;
    }, 1500);
  }

  // 重置复制按钮（生成开始时调用）
  function resetCopyBtn(btn) {
    btn.classList.remove('copied');
  }

  // ===== 复制文本到剪贴板 =====
  function copyText(text, onSuccess) {
    if (!text) {
      showToast('暂无内容可复制', 'info');
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        if (onSuccess) onSuccess();
        else showToast('已复制到剪贴板', 'success');
      }).catch(function () {
        fallbackCopy(text, onSuccess);
      });
    } else {
      fallbackCopy(text, onSuccess);
    }
  }

  // 降级复制方案（旧浏览器 / 非 https 环境）
  function fallbackCopy(text, onSuccess) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.setAttribute('readonly', '');
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      if (onSuccess) onSuccess();
      else showToast('已复制到剪贴板', 'success');
    } catch (e) {
      showToast('复制失败，请手动选中复制', 'error');
    }
    document.body.removeChild(ta);
  }

  // ===== 状态条 =====
  function showStatus(msg, done) {
    statusBar.textContent = msg;
    statusBar.classList.remove('hidden');
    statusBar.classList.toggle('done', !!done);
    if (done) {
      setTimeout(function () {
        statusBar.classList.add('hidden');
      }, 3500);
    }
  }

  // ===== Toast 提示 =====
  function showToast(message, type) {
    type = type || 'info';
    var icons = { success: '✓', error: '✕', info: 'i' };
    var toast = document.createElement('div');
    toast.className = 'toast toast-' + type + ' toast-in';
    toast.setAttribute('role', 'status');
    toast.innerHTML =
      '<span class="toast-icon" aria-hidden="true">' + (icons[type] || icons.info) + '</span>' +
      '<span>' + escapeHtml(message) + '</span>';
    toastContainer.appendChild(toast);

    setTimeout(function () {
      toast.classList.add('toast-out');
      setTimeout(function () {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 300);
    }, 3000);
  }

  // ===== 工具：HTML 转义 =====
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // ===== 启动 =====
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
