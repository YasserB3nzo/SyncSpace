/* ==========================================================================
   SyncSpace Auth & Vault — Step-by-Step Navigation, Search & Code Highlight
   Zero external dependencies · Works cleanly over file:// or HTTP
   ========================================================================== */

(function () {
  'use strict';

  var TOTAL_STEPS = 9; // 0 through 8
  var currentStory = 0;
  var readMode = 'step'; // 'step' | 'all'

  var sidebar = document.getElementById('sidebar');
  var backdrop = document.getElementById('sidebarBackdrop');
  var menuToggle = document.getElementById('menuToggle');
  var mobileTitle = document.getElementById('mobileStepTitle');

  var modeStepBtn = document.getElementById('modeStepBtn');
  var modeAllBtn = document.getElementById('modeAllBtn');
  var sizeBtns = document.querySelectorAll('[data-set-size]');

  var progressLabel = document.getElementById('progressLabel');
  var progressPct = document.getElementById('progressPct');
  var progressFill = document.getElementById('progressFill');

  var indexNav = document.getElementById('indexNav');
  var indexGroups = document.querySelectorAll('.index-group');
  var storyPanels = document.querySelectorAll('.story-panel');
  var subLinks = document.querySelectorAll('.sub-link');

  var prevBtn = document.getElementById('prevStepBtn');
  var nextBtn = document.getElementById('nextStepBtn');
  var footerCounter = document.getElementById('footerCounter');

  var searchInput = document.getElementById('searchInput');
  var searchClear = document.getElementById('searchClear');
  var searchResults = document.getElementById('searchResults');

  // --------------------------------------------------------------------------
  // Safe Storage Helpers (graceful fallback on restricted file:// environments)
  // --------------------------------------------------------------------------
  function getSaved(key, fallback) {
    try {
      var v = window.localStorage.getItem(key);
      return v !== null ? v : fallback;
    } catch (_e) {
      return fallback;
    }
  }

  function savePref(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (_e) {
      // Ignore storage restrictions
    }
  }

  // --------------------------------------------------------------------------
  // Mobile Drawer Controls
  // --------------------------------------------------------------------------
  function closeSidebar() {
    sidebar.classList.remove('open');
    backdrop.classList.remove('open');
  }

  function openSidebar() {
    sidebar.classList.add('open');
    backdrop.classList.add('open');
  }

  menuToggle.addEventListener('click', function () {
    if (sidebar.classList.contains('open')) {
      closeSidebar();
    } else {
      openSidebar();
    }
  });
  backdrop.addEventListener('click', closeSidebar);

  // --------------------------------------------------------------------------
  // Font Size Controls (Anti-Eye-Strain Comfort)
  // --------------------------------------------------------------------------
  function applyFontSize(size) {
    var safeSize = size === 'sm' || size === 'lg' ? size : 'md';
    document.documentElement.setAttribute('data-size', safeSize);
    sizeBtns.forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-set-size') === safeSize);
    });
    savePref('syncspace_story_size', safeSize);
  }

  sizeBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      applyFontSize(btn.getAttribute('data-set-size'));
    });
  });

  // --------------------------------------------------------------------------
  // Reading Mode: Step-by-Step vs All Stories
  // --------------------------------------------------------------------------
  function applyMode(mode) {
    readMode = mode === 'all' ? 'all' : 'step';
    document.body.classList.toggle('mode-all', readMode === 'all');
    modeStepBtn.classList.toggle('active', readMode === 'step');
    modeAllBtn.classList.toggle('active', readMode === 'all');
    savePref('syncspace_story_mode', readMode);
    updateProgress();
  }

  modeStepBtn.addEventListener('click', function () {
    applyMode('step');
    selectStory(currentStory, { scrollTop: true });
  });

  modeAllBtn.addEventListener('click', function () {
    applyMode('all');
    var targetPanel = document.querySelector('.story-panel[data-story="' + currentStory + '"]');
    if (targetPanel) {
      targetPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  // --------------------------------------------------------------------------
  // Step Selection & Progress Updates
  // --------------------------------------------------------------------------
  function updateProgress() {
    var pct = Math.round(((currentStory + 1) / TOTAL_STEPS) * 100);
    progressLabel.textContent = 'Step ' + currentStory + ' of ' + (TOTAL_STEPS - 1);
    progressPct.textContent = pct + '%';
    progressFill.style.width = pct + '%';

    footerCounter.textContent = 'Step ' + currentStory + ' of ' + (TOTAL_STEPS - 1);
    prevBtn.disabled = currentStory === 0;
    nextBtn.disabled = currentStory === TOTAL_STEPS - 1;

    var activePanel = document.querySelector('.story-panel[data-story="' + currentStory + '"]');
    if (activePanel && mobileTitle) {
      mobileTitle.textContent = activePanel.getAttribute('data-title') || '';
    }
  }

  function selectStory(index, opts) {
    var options = opts || {};
    var idx = Math.max(0, Math.min(TOTAL_STEPS - 1, Number(index) || 0));
    currentStory = idx;

    storyPanels.forEach(function (panel) {
      var isMatch = Number(panel.getAttribute('data-story')) === idx;
      panel.classList.toggle('active', isMatch);
    });

    indexGroups.forEach(function (group) {
      var isMatch = Number(group.getAttribute('data-story-index')) === idx;
      group.classList.toggle('active', isMatch);
    });

    updateProgress();
    savePref('syncspace_story_step', String(idx));

    if (options.targetId) {
      var el = document.getElementById(options.targetId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        highlightSubLink(options.targetId);
      }
    } else if (options.scrollTop) {
      if (readMode === 'all') {
        var panel = document.querySelector('.story-panel[data-story="' + idx + '"]');
        if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }

    if (options.updateHash !== false) {
      var hash = options.targetId ? '#' + options.targetId : '#story-' + idx;
      try {
        window.history.replaceState(null, '', hash);
      } catch (_e) {
        // Ignore on strict file:// history policies
      }
    }
  }

  function highlightSubLink(id) {
    subLinks.forEach(function (link) {
      link.classList.toggle('current', link.getAttribute('href') === '#' + id);
    });
  }

  // Story buttons in sidebar
  document.querySelectorAll('[data-go-story]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var idx = Number(btn.getAttribute('data-go-story'));
      selectStory(idx, { scrollTop: true });
      closeSidebar();
    });
  });

  // Sub-step links (both sidebar & top chips)
  document.querySelectorAll('.sub-link, .step-chip').forEach(function (link) {
    link.addEventListener('click', function (e) {
      var href = link.getAttribute('href');
      if (!href || href.charAt(0) !== '#') return;
      var targetId = href.slice(1);
      var targetEl = document.getElementById(targetId);
      if (!targetEl) return;
      e.preventDefault();
      var parentPanel = targetEl.closest('.story-panel');
      var storyIdx = parentPanel ? Number(parentPanel.getAttribute('data-story')) : currentStory;
      selectStory(storyIdx, { targetId: targetId });
      closeSidebar();
    });
  });

  // Previous / Next Step buttons
  prevBtn.addEventListener('click', function () {
    if (currentStory > 0) selectStory(currentStory - 1, { scrollTop: true });
  });
  nextBtn.addEventListener('click', function () {
    if (currentStory < TOTAL_STEPS - 1) selectStory(currentStory + 1, { scrollTop: true });
  });

  // Keyboard shortcuts: Alt+Left / Alt+Right for steps, '/' to search, Escape to close
  document.addEventListener('keydown', function (e) {
    var tag = (e.target && e.target.tagName) || '';
    var typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

    if (e.key === '/' && !typing) {
      e.preventDefault();
      openSidebar();
      searchInput.focus();
      return;
    }

    if (e.key === 'Escape') {
      if (document.activeElement === searchInput || searchInput.value) {
        clearSearch();
        searchInput.blur();
      }
      closeSidebar();
      return;
    }

    if (!typing && readMode === 'step' && e.altKey) {
      if (e.key === 'ArrowLeft' && currentStory > 0) {
        e.preventDefault();
        selectStory(currentStory - 1, { scrollTop: true });
      } else if (e.key === 'ArrowRight' && currentStory < TOTAL_STEPS - 1) {
        e.preventDefault();
        selectStory(currentStory + 1, { scrollTop: true });
      }
    }
  });

  // --------------------------------------------------------------------------
  // Scroll-Spy for Active Sub-Step Highlight
  // --------------------------------------------------------------------------
  var scrollTimer = null;
  window.addEventListener('scroll', function () {
    if (scrollTimer) return;
    scrollTimer = window.setTimeout(function () {
      scrollTimer = null;
      var sections = readMode === 'all'
        ? document.querySelectorAll('.step-section')
        : document.querySelectorAll('.story-panel.active .step-section');

      var activeId = null;
      var activeStoryFromScroll = currentStory;
      for (var i = 0; i < sections.length; i++) {
        var rect = sections[i].getBoundingClientRect();
        if (rect.top <= 120) {
          activeId = sections[i].id;
          var panel = sections[i].closest('.story-panel');
          if (panel) activeStoryFromScroll = Number(panel.getAttribute('data-story'));
        }
      }

      if (readMode === 'all' && activeStoryFromScroll !== currentStory) {
        currentStory = activeStoryFromScroll;
        indexGroups.forEach(function (g) {
          g.classList.toggle('active', Number(g.getAttribute('data-story-index')) === currentStory);
        });
        updateProgress();
      }
      if (activeId) highlightSubLink(activeId);
    }, 80);
  });

  // --------------------------------------------------------------------------
  // Full-Text Search Across All 9 Stories
  // --------------------------------------------------------------------------
  var searchIndex = [];
  document.querySelectorAll('.step-section').forEach(function (sec) {
    var panel = sec.closest('.story-panel');
    var heading = sec.querySelector('h2');
    var badge = sec.querySelector('.sub-badge');
    searchIndex.push({
      id: sec.id,
      storyIdx: panel ? Number(panel.getAttribute('data-story')) : 0,
      storyTitle: panel ? panel.getAttribute('data-title') : '',
      badge: badge ? badge.textContent.trim() : '',
      title: heading ? heading.textContent.trim() : '',
      text: sec.textContent.replace(/\s+/g, ' ').trim(),
      lower: sec.textContent.replace(/\s+/g, ' ').trim().toLowerCase(),
    });
  });

  function clearSearch() {
    searchInput.value = '';
    searchClear.classList.remove('visible');
    searchResults.classList.remove('visible');
    searchResults.innerHTML = '';
    indexNav.style.display = '';
  }

  function makeSnippet(text, query) {
    var idx = text.toLowerCase().indexOf(query);
    if (idx === -1) return text.slice(0, 110) + '...';
    var start = Math.max(0, idx - 38);
    var end = Math.min(text.length, idx + query.length + 72);
    return (start > 0 ? '...' : '') + text.slice(start, end) + (end < text.length ? '...' : '');
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function runSearch() {
    var raw = searchInput.value.trim();
    searchClear.classList.toggle('visible', raw.length > 0);
    if (!raw) {
      clearSearch();
      return;
    }

    var q = raw.toLowerCase();
    var hits = searchIndex.filter(function (item) {
      return item.lower.indexOf(q) !== -1;
    });

    indexNav.style.display = 'none';
    searchResults.classList.add('visible');

    if (hits.length === 0) {
      searchResults.innerHTML =
        '<div class="search-count">No matching sections for "' + escapeHtml(raw) + '".</div>';
      return;
    }

    var html = '<div class="search-count">' + hits.length + ' matching step' + (hits.length === 1 ? '' : 's') + '</div>';
    hits.forEach(function (hit) {
      html +=
        '<button type="button" class="search-hit" data-hit-story="' + hit.storyIdx + '" data-hit-id="' + hit.id + '">' +
          '<div class="search-hit-story">' + escapeHtml(hit.storyTitle) + '</div>' +
          '<div class="search-hit-title">' + escapeHtml(hit.badge + ' · ' + hit.title) + '</div>' +
          '<div class="search-hit-snippet">' + escapeHtml(makeSnippet(hit.text, q)) + '</div>' +
        '</button>';
    });
    searchResults.innerHTML = html;

    searchResults.querySelectorAll('.search-hit').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var sIdx = Number(btn.getAttribute('data-hit-story'));
        var targetId = btn.getAttribute('data-hit-id');
        clearSearch();
        selectStory(sIdx, { targetId: targetId });
        closeSidebar();
      });
    });
  }

  searchInput.addEventListener('input', runSearch);
  searchClear.addEventListener('click', function () {
    clearSearch();
    searchInput.focus();
  });

  // --------------------------------------------------------------------------
  // One-Click Copy Buttons (with file:// fallback)
  // --------------------------------------------------------------------------
  function copyText(text, btn) {
    function markCopied() {
      var prev = btn.textContent;
      btn.textContent = 'Copied';
      btn.classList.add('copied');
      window.setTimeout(function () {
        btn.textContent = prev;
        btn.classList.remove('copied');
      }, 1400);
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(markCopied).catch(function () {
        fallbackCopy(text, markCopied);
      });
    } else {
      fallbackCopy(text, markCopied);
    }
  }

  function fallbackCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      done();
    } catch (_e) {
      // Ignore if blocked
    }
    document.body.removeChild(ta);
  }

  document.querySelectorAll('.code-card').forEach(function (card) {
    var btn = card.querySelector('.copy-btn');
    var codeEl = card.querySelector('pre code');
    if (!btn || !codeEl) return;
    var rawCode = codeEl.textContent;
    btn.addEventListener('click', function () {
      copyText(rawCode, btn);
    });
  });

  // --------------------------------------------------------------------------
  // Calm Single-Pass Syntax Highlighting (Low-Glare Diamond Blue Palette)
  // --------------------------------------------------------------------------
  var JS_KW = /^(?:import|from|export|default|async|await|function|const|let|var|return|if|else|try|catch|throw|new|for|of|in|typeof|true|false|null|undefined|class|implements|constructor|private|readonly|this)$/;
  var SH_KW = /^(?:if|then|fi|for|in|do|done|until|export|umask|echo|set|true|false)$/;
  var NGINX_KW = /^(?:log_format|map|default|limit_req_zone|limit_req|limit_req_status|location|proxy_pass|client_max_body_size|server|upstream|storage|listener)$/;

  function highlightCodeBlock(codeEl) {
    var lang = codeEl.getAttribute('data-lang') || 'js';
    var src = codeEl.textContent;
    var tokenRegex;

    if (lang === 'sh' || lang === 'yaml' || lang === 'nginx' || lang === 'hcl') {
      tokenRegex = /(#[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|\b(\d+(?:[smh%]|r\/m)?)\b|\b([A-Za-z_][A-Za-z0-9_-]*)\b/g;
    } else {
      tokenRegex = /(\/\/[^\n]*)|(`(?:\\.|[^`\\])*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|\b(\d+(?:_\d+)*)\b|\b([A-Za-z_$][A-Za-z0-9_$]*)\b/g;
    }

    var out = '';
    var lastIndex = 0;
    var match;

    while ((match = tokenRegex.exec(src)) !== null) {
      if (match.index > lastIndex) {
        out += escapeHtml(src.slice(lastIndex, match.index));
      }

      if (match[1]) {
        out += '<span class="tok-com">' + escapeHtml(match[1]) + '</span>';
      } else if (match[2]) {
        out += '<span class="tok-str">' + escapeHtml(match[2]) + '</span>';
      } else if (match[3]) {
        out += '<span class="tok-num">' + escapeHtml(match[3]) + '</span>';
      } else if (match[4]) {
        var word = match[4];
        var kwMatch =
          lang === 'sh' ? SH_KW.test(word) :
          lang === 'nginx' || lang === 'hcl' ? NGINX_KW.test(word) :
          lang === 'yaml' ? /^(?:true|false|internal|driver|entrypoint|command|volumes|networks)$/.test(word) :
          JS_KW.test(word);

        if (kwMatch) {
          out += '<span class="tok-kw">' + escapeHtml(word) + '</span>';
        } else if (src.charAt(tokenRegex.lastIndex) === '(') {
          out += '<span class="tok-fn">' + escapeHtml(word) + '</span>';
        } else {
          out += escapeHtml(word);
        }
      }
      lastIndex = tokenRegex.lastIndex;
    }

    if (lastIndex < src.length) {
      out += escapeHtml(src.slice(lastIndex));
    }
    codeEl.innerHTML = out;
  }

  document.querySelectorAll('pre code[data-lang]').forEach(highlightCodeBlock);

  // --------------------------------------------------------------------------
  // Initialize From Hash or Saved Preferences
  // --------------------------------------------------------------------------
  applyFontSize(getSaved('syncspace_story_size', 'md'));
  applyMode(getSaved('syncspace_story_mode', 'step'));

  var initialHash = window.location.hash ? window.location.hash.slice(1) : '';
  if (initialHash && /^story-(\d+)$/.test(initialHash)) {
    selectStory(Number(initialHash.split('-')[1]), { updateHash: false });
  } else if (initialHash && document.getElementById(initialHash)) {
    var targetEl = document.getElementById(initialHash);
    var parentPanel = targetEl.closest('.story-panel');
    var sIdx = parentPanel ? Number(parentPanel.getAttribute('data-story')) : 0;
    selectStory(sIdx, { targetId: initialHash, updateHash: false });
  } else {
    var savedStep = Number(getSaved('syncspace_story_step', '0'));
    selectStory(isNaN(savedStep) ? 0 : savedStep, { updateHash: false });
  }
})();
