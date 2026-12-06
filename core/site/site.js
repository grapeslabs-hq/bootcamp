/* Bootcamp landing page (/). Signed out: the product page with the sign-in card. Signed in: your courses and your
 * progress in each. Course data comes from courses.json (built from courses/<id>/course.json) and the person's
 * progress from /api/progress. Everything dynamic is escaped; nothing here runs inline (CSP script-src 'self'). */
(function () {
  'use strict';
  var root = document.getElementById('root');
  var params = new URLSearchParams(location.search);
  var NEXT = /^\/[a-z][a-z0-9-]{0,30}\/$/.test(params.get('next') || '') ? params.get('next') : '';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function getJson(url) { return fetch(url, { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }
  /** POST JSON to our own API; resolves to { ok, status, body }. */
  function postJson(url, data) {
    return fetch(url, { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (b) { return { ok: r.ok, status: r.status, body: b || {} }; }); })
      .catch(function () { return { ok: false, status: 0, body: { message: 'Cannot reach the server. Check your connection and try again.' } }; });
  }
  var BRAND = '<span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 64 64"><path d="M14 40l18-22 18 22" /><path d="M22 48h20" /></svg></span>Bootcamp';

  // ------------------------------------------------------------------ signed out: the product page
  var slides = [
    { id: 'dashboard', tab: 'Your dashboard', path: 'claude / #/', title: 'Always know what’s next.', text: 'Continue where you left off, see your streak, accuracy and time left, and jump into any module.', image: 'landing/dashboard.webp', alt: 'The course dashboard with the next lesson, progress rings and modules' },
    { id: 'lesson', tab: 'Lessons', path: 'claude / #/lesson/cc-hooks', title: 'Read deeply, mark what matters.', text: 'Long-form lessons with diagrams and callouts. Highlight in four colours and attach notes to any passage.', image: 'landing/lesson.webp', alt: 'A lesson in dark mode with a highlighted paragraph' },
    { id: 'code', tab: 'Hands-on', path: 'claude / #/lesson/cc-hooks', title: 'Real configuration, real code.', text: 'Every example is copy-ready, highlighted and labelled with the file it belongs in.', image: 'landing/lesson-code.webp', alt: 'A lesson showing highlighted code blocks' },
    { id: 'cards', tab: 'Flashcards', path: 'claude / #/review', title: 'Remember it next month.', text: 'Spaced-repetition flashcards from the lessons you completed, scheduled for when you are about to forget.', image: 'landing/flashcards.webp', alt: 'A flashcard review session' },
    { id: 'exam', tab: 'Mock exams', path: 'claude / #/exam/CCAR-F/quick', title: 'Practise under exam conditions.', text: 'Timed mock exams that mirror the real format, plus quick drills, per-domain practice and a review of what you missed.', image: 'landing/exam.webp', alt: 'A mock exam question with four options' },
    { id: 'certs', tab: 'Certifications', path: 'claude / #/cert/CCAR-F', title: 'See how ready you are.', text: 'Readiness per certification and per exam domain, from the lessons you finished and the questions you answered.', image: 'landing/certs.webp', alt: 'Certification readiness by exam domain' },
  ];
  var features = [
    ['◎', 'Structured paths', 'Tracks, modules and lessons in a deliberate order, each topic taught exactly once.'],
    ['✓', 'Quizzes in every lesson', 'Check your understanding as you go, with an explanation for every answer.'],
    ['↻', 'Spaced repetition', 'Flashcards that come back on the day you need them, not before.'],
    ['⏱', 'Timed mock exams', 'Full-length and quick exams weighted like the real ones.'],
    ['✎', 'Highlights & notes', 'Mark passages, add notes, and find them all again in one place.'],
    ['⌕', 'Instant search', 'Search every lesson, concept and highlight with ⌘K.'],
    ['☁', 'Synced progress', 'Pick up on another computer or your phone exactly where you stopped.'],
    ['⇣', 'Works offline', 'Download a course and keep studying without a connection.'],
  ];
  var DURATION = 7000;

  var MIN_PASSWORD = 10;
  function field(name, label, type, autocomplete, hint) {
    return '<label>' + label + '<input name="' + name + '" type="' + type + '" autocomplete="' + autocomplete + '"'
      + (name === 'name' ? '' : ' required') + (type === 'password' ? ' minlength="' + (autocomplete === 'current-password' ? 1 : MIN_PASSWORD) + '" maxlength="256"' : '')
      + (name === 'username' ? ' autocapitalize="none" spellcheck="false" maxlength="32"' : '') + (name === 'name' ? ' maxlength="80"' : '') + '>'
      + (hint ? '<small>' + hint + '</small>' : '') + '</label>';
  }
  /** The sign-in card. mode: 'signin' or 'signup' (the only mode while the instance has no account yet). */
  function authCard(s, mode, error) {
    var errorHtml = error ? '<div class="auth-error" role="alert">' + esc(error) + '</div>' : '';
    if (s && s.auth === false) {
      return '<div class="auth-card"><div class="auth-brand">' + BRAND + '</div><h2>Local preview</h2><p>Sign-in is disabled on this development server.</p>'
        + '<a class="btn-primary" href="' + esc(NEXT || '/') + '">Open Bootcamp</a></div>';
    }
    var first = !!(s && s.firstAccount);
    var signup = first || mode === 'signup';
    var title = first ? 'Set up Bootcamp' : signup ? 'Create your account' : 'Welcome back';
    var intro = first ? 'No account exists yet. Create the first one: you will use it to study, and you can add people later.'
      : signup ? 'Pick a username and a password. Every course is open to you.' : 'Sign in to pick up where you left off.';
    return '<div class="auth-card"><div class="auth-brand">' + BRAND + '</div><h2>' + title + '</h2><p>' + intro + '</p>' + errorHtml
      + '<form class="auth-form" data-auth-form="' + (signup ? 'signup' : 'signin') + '" novalidate>'
      + field('username', 'Username', 'text', 'username', signup ? 'Lowercase letters, digits, dot, dash or underscore.' : '')
      + (signup ? field('name', 'Your name (optional)', 'text', 'name', '') : '')
      + field('password', 'Password', 'password', signup ? 'new-password' : 'current-password', signup ? 'At least ' + MIN_PASSWORD + ' characters.' : '')
      + '<button class="btn-primary" type="submit">' + (signup ? 'Create account' : 'Sign in') + '</button></form>'
      + (first ? '' : s && s.signup
        ? '<div class="auth-new"><span>' + (signup ? 'Already have an account?' : 'New here?') + '</span><button type="button" class="btn-secondary auth-switch" data-auth-mode="' + (signup ? 'signin' : 'signup') + '">' + (signup ? 'Sign in' : 'Create an account') + '</button></div>'
        : '<div class="auth-new"><small>No account yet? Ask whoever runs this Bootcamp to create one for you.</small></div>')
      + '</div>';
  }

  /** Signs in or creates the account, then goes to the course the person came for (or reloads the home page). */
  function submitAuth(form, s, rerender) {
    var mode = form.getAttribute('data-auth-form');
    var data = { username: form.username.value.trim().toLowerCase(), password: form.password.value, next: NEXT || '/' };
    var nameField = form.elements.namedItem('name'); // (form.name would be the form's own name attribute)
    if (nameField) data.name = nameField.value.trim();
    var btn = form.querySelector('button[type=submit]'); btn.disabled = true;
    postJson(mode === 'signup' ? '/api/auth/signup' : '/api/auth/login', data).then(function (r) {
      if (r.ok) { location.replace(r.body.next || '/'); return; }
      rerender(mode, r.body.message || 'Something went wrong. Please try again.', data.username);
    });
  }

  var stage = '<div class="lp-stage" aria-hidden="true">'
    + '<div class="lp-window"><div class="lp-window-head"><span class="lp-dot"></span>Lesson 14 · Hooks and automation<span class="lp-time">18 min</span></div>'
    + '<div class="lp-lines"><i style="width:92%"></i><i style="width:84%"></i><i class="lp-mark" style="width:71%"></i><i style="width:88%"></i><i style="width:46%"></i></div>'
    + '<div class="lp-quiz"><b>Quick check</b><div class="lp-opt">A matcher on the tool name</div><div class="lp-opt lp-opt-right">An exit code of 2 blocks the call<span>✓</span></div><div class="lp-opt">A setting in the system prompt</div></div></div>'
    + '<div class="lp-chip lp-chip-one"><small>Flashcards due</small><strong>12 today</strong></div>'
    + '<div class="lp-chip lp-chip-two"><small>Exam readiness</small><strong><span class="lp-ring"></span>78%</strong></div>'
    + '</div>';

  function courseCards(courses, progress) {
    return courses.map(function (c) {
      var p = progress && progress[c.id];
      var done = p ? Math.min(p.completed, c.lessons) : 0;
      var pct = c.lessons ? Math.round(done / c.lessons * 100) : 0;
      var cta = progress ? (done ? 'Continue' : 'Start the course') : 'Sign in to start';
      var href = progress ? '/' + c.id + '/' : signInUrlFor(c.id);
      return '<article class="course" style="--c:' + esc(/^#[0-9a-f]{3,8}$/i.test(c.color) ? c.color : '#f2a65a') + '">'
        + '<div class="course-head"><span class="course-mark" aria-hidden="true">' + esc(c.mark) + '</span><div><h3>' + esc(c.name) + '</h3>'
        + '<div class="course-tags">' + c.topics.map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('') + '</div></div></div>'
        + '<p>' + esc(c.summary) + '</p>'
        + '<dl class="course-stats"><div><dt>Lessons</dt><dd>' + c.lessons + '</dd></div><div><dt>Hours</dt><dd>' + c.hours + '</dd></div><div><dt>Flashcards</dt><dd>' + c.flashcards + '</dd></div><div><dt>Exam questions</dt><dd>' + c.examQuestions + '</dd></div></dl>'
        + (progress ? '<div class="course-progress"><div class="bar"><span style="width:' + pct + '%"></span></div><span>' + done + ' of ' + c.lessons + ' lessons · ' + pct + '%' + (p && p.lastStudied ? ' · last studied ' + esc(ago(p.lastStudied)) : '') + '</span></div>' : '')
        + '<a class="btn-primary course-cta" href="' + esc(href) + '">' + cta + ' →</a></article>';
    }).join('') + '<article class="course course-soon"><h3>More courses are on the way</h3><p>New subjects arrive as their own courses. Your progress in each one is kept separately, all under one account.</p></article>';
  }
  function signInUrlFor(id) { return '/?' + new URLSearchParams({ next: '/' + id + '/' }) + '#signin'; }
  function ago(ts) {
    var d = Math.floor((Date.now() - ts) / 864e5);
    return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 30 ? d + ' days ago' : new Date(ts).toLocaleDateString();
  }

  function landing(s, courses) {
    var total = courses.reduce(function (a, c) { return a + c.lessons; }, 0);
    return '<div class="landing">'
      + '<header class="lp-nav"><span class="lp-brand">' + BRAND + '</span>'
      + '<nav aria-label="Product"><button type="button" data-lp-scroll="courses">Courses</button><button type="button" data-lp-scroll="inside">Inside a course</button><button type="button" data-lp-scroll="how">How it works</button><button type="button" data-lp-scroll="data">Your data</button></nav>'
      + '<button type="button" class="lp-nav-cta" data-lp-scroll="signin">Sign in</button></header>'
      + '<main>'
      + '<section class="lp-hero"><div class="lp-hero-copy"><p class="lp-eyebrow">In-depth courses, built to stick</p>'
      + '<h1>Learn it properly. <em>Prove it.</em></h1>'
      + '<p class="lp-lead">Courses that go all the way: long-form lessons, a quiz in every one, flashcards that come back when you need them, and mock exams that feel like the real thing. ' + (total ? total + ' lessons and counting.' : '') + '</p>'
      + '<button type="button" class="lp-more" data-lp-scroll="courses">See the courses <span aria-hidden="true">↓</span></button></div>'
      + '<div class="lp-signin" id="signin" data-auth-slot>' + authCard(s, 'signin') + '</div>' + stage + '</section>'
      + '<section class="lp-section" id="courses"><p class="lp-eyebrow">Courses</p><h2>Pick a subject. <em>Go deep.</em></h2><div class="courses">' + courseCards(courses, null) + '</div></section>'
      + '<section class="lp-section" id="inside"><p class="lp-eyebrow">Inside a course</p><h2>Everything you need to master it, <em>in one place.</em></h2>'
      + '<div class="lp-tour"><div class="lp-tabs" role="tablist" aria-label="Inside a course">'
      + slides.map(function (sl, i) { return '<button type="button" role="tab" id="lp-tab-' + sl.id + '" aria-controls="lp-panel" aria-selected="' + (i === 0) + '" tabindex="' + (i ? -1 : 0) + '" data-slide="' + i + '"><span class="lp-tab-bar" aria-hidden="true"><i></i></span><span class="lp-tab-name">' + sl.tab + '</span><span class="lp-tab-text"><strong>' + sl.title + '</strong>' + sl.text + '</span></button>'; }).join('')
      + '</div><div class="lp-frame" id="lp-panel" role="tabpanel" aria-labelledby="lp-tab-dashboard"><div class="lp-frame-bar"><span aria-hidden="true"><i></i><i></i><i></i></span><span class="lp-address">bootcamp / <span data-lp-path>' + slides[0].path + '</span></span></div>'
      + '<div class="lp-shots">' + slides.map(function (sl, i) { return '<img src="' + sl.image + '" alt="' + sl.alt + '" width="1440" height="925" loading="' + (i ? 'lazy' : 'eager') + '" decoding="async" class="' + (i ? '' : 'active') + '">'; }).join('') + '</div></div></div></section>'
      + '<section class="lp-section" aria-label="Features"><div class="lp-grid">' + features.map(function (f) { return '<article><span aria-hidden="true">' + f[0] + '</span><h3>' + f[1] + '</h3><p>' + f[2] + '</p></article>'; }).join('') + '</div></section>'
      + '<section class="lp-section lp-split" id="how"><div><p class="lp-eyebrow">How it works</p><h2>From sign-in to <em>certified.</em></h2><ol class="lp-steps">'
      + '<li><strong>Sign in</strong><span>Create your account, or use the one you were given. Every course is open to you.</span></li>'
      + '<li><strong>Study at your pace</strong><span>Read a lesson, answer its quiz, mark it complete. Flashcards from finished lessons join your daily review.</span></li>'
      + '<li><strong>Test yourself</strong><span>Take timed mock exams, review what you missed, and watch your readiness climb.</span></li>'
      + '</ol></div><figure class="lp-phone"><img src="landing/phone.webp" alt="A lesson on a phone" width="295" height="640" loading="lazy" decoding="async"><figcaption>Made for your phone, too.</figcaption></figure></section>'
      + '<section class="lp-section" id="data"><p class="lp-eyebrow">Your data</p><h2>Your progress <em>stays yours.</em></h2><div class="lp-promises">'
      + '<article><h3>Kept with Bootcamp</h3><p>Progress, highlights and notes are stored on the server that runs Bootcamp, one private copy per course, and on your own devices.</p></article>'
      + '<article><h3>Private to you</h3><p>Nobody else can see what you studied, highlighted or answered. Your account is only used to know it’s you.</p></article>'
      + '<article><h3>Take it or delete it</h3><p>Export a course’s progress to a file whenever you like, or delete the stored copy from the course settings.</p></article>'
      + '</div></section>'
      + '<section class="lp-final"><h2>Your next lesson <em>starts here.</em></h2><button type="button" class="btn-primary" data-lp-scroll="signin">Get started</button></section>'
      + '</main></div>';
  }

  function wireTour(el) {
    var tabs = [].slice.call(el.querySelectorAll('[data-slide]'));
    var shots = [].slice.call(el.querySelectorAll('.lp-shots img'));
    var tour = el.querySelector('.lp-tour'), panel = el.querySelector('#lp-panel');
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var index = 0, elapsed = 0, last = 0, paused = false, visible = false, frame = 0;
    function show(next) {
      index = (next + tabs.length) % tabs.length; elapsed = 0;
      tour.style.setProperty('--progress', '0');
      tabs.forEach(function (t, i) { t.setAttribute('aria-selected', String(i === index)); t.tabIndex = i === index ? 0 : -1; });
      shots.forEach(function (s, i) { s.classList.toggle('active', i === index); });
      panel.setAttribute('aria-labelledby', tabs[index].id);
      el.querySelector('[data-lp-path]').textContent = slides[index].path;
    }
    function tick(time) { // the tour only advances while it is on screen and nobody is pointing at it
      if (!el.isConnected) return;
      if (last) elapsed += time - last;
      last = time;
      tour.style.setProperty('--progress', String(Math.min(1, elapsed / DURATION)));
      if (elapsed >= DURATION) show(index + 1);
      frame = requestAnimationFrame(tick);
    }
    function update() { cancelAnimationFrame(frame); last = 0; if (visible && !paused && !reduced) frame = requestAnimationFrame(tick); }
    tabs.forEach(function (t, i) { t.addEventListener('click', function () { show(i); }); });
    el.querySelector('.lp-tabs').addEventListener('keydown', function (e) {
      var step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return; e.preventDefault(); show(index + step); tabs[index].focus();
    });
    ['mouseenter', 'focusin'].forEach(function (ev) { tour.addEventListener(ev, function () { paused = true; update(); }); });
    ['mouseleave', 'focusout'].forEach(function (ev) { tour.addEventListener(ev, function () { paused = false; update(); }); });
    if (window.IntersectionObserver) new IntersectionObserver(function (entries) { visible = entries[0].isIntersecting; update(); }, { threshold: 0.3 }).observe(tour);
  }

  function wireScroll(el) {
    el.addEventListener('click', function (e) {
      var t = e.target.closest('[data-lp-scroll]');
      if (!t) return;
      var smooth = !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      var target = el.querySelector('#' + t.dataset.lpScroll);
      if (target) target.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
    });
  }

  // ------------------------------------------------------------------ signed in: your courses
  function catalog(user, courses, progress, local) {
    var name = (user.name || user.username || '').split(' ')[0];
    var started = courses.filter(function (c) { return progress[c.id] && progress[c.id].lastStudied; })
      .sort(function (a, b) { return progress[b.id].lastStudied - progress[a.id].lastStudied; })[0];
    var label = user.name || user.username || 'Signed in';
    return '<div class="landing home">'
      + '<header class="lp-nav"><span class="lp-brand">' + BRAND + '</span>'
      + '<div class="who"><span class="avatar" aria-hidden="true">' + esc((label.trim()[0] || '?').toUpperCase()) + '</span><span class="who-text"><b>' + esc(label) + '</b><small>' + esc(user.username || '') + '</small></span>'
      + (local ? '' : '<button type="button" class="lp-nav-link" id="password-toggle" aria-expanded="false" aria-controls="account-panel">Change password</button>')
      + (local ? '' : '<button type="button" class="lp-nav-cta" id="signout">Sign out</button>') + '</div></header>'
      + '<main><section class="home-hero"><p class="lp-eyebrow">Your courses</p><h1>' + (name ? 'Welcome back, ' + esc(name) + '.' : 'Welcome back.') + '</h1>'
      + '<p class="lp-lead">' + (started ? 'Pick up ' + esc(started.name) + ' where you left off, or start something new.' : 'Choose a course to begin. Your progress is saved to your account as you go.') + '</p>'
      + (started ? '<a class="btn-primary" href="/' + esc(started.id) + '/">Continue ' + esc(started.name) + ' →</a>' : '')
      + (local ? '' : '<div class="account-panel" id="account-panel" hidden><h2>Change password</h2><form class="auth-form" id="password-form" novalidate>'
        + '<input type="text" name="username" autocomplete="username" value="' + esc(user.username) + '" hidden>'
        + field('current', 'Current password', 'password', 'current-password', '')
        + field('password', 'New password', 'password', 'new-password', 'At least ' + MIN_PASSWORD + ' characters. Your other devices will be signed out.')
        + '<div data-password-msg></div><button class="btn-primary" type="submit">Change password</button></form></div>')
      + '</section>'
      + '<section class="lp-section"><div class="courses">' + courseCards(courses, progress) + '</div></section></main>'
      + '</div>';
  }

  function signOut() {
    var btn = document.getElementById('signout'); if (btn) btn.disabled = true;
    fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }).then(function (r) { return r.json(); }).catch(function () { return {}; })
      .then(function (r) {
        var done = function () { location.href = '/'; };
        if (!window.caches) return done();
        caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); }).then(done, done); // no offline copy after sign-out
      });
  }

  function wirePassword(el) {
    var toggle = el.querySelector('#password-toggle'), panel = el.querySelector('#account-panel'), form = el.querySelector('#password-form');
    if (!toggle) return;
    toggle.addEventListener('click', function () {
      panel.hidden = !panel.hidden; toggle.setAttribute('aria-expanded', String(!panel.hidden));
      if (!panel.hidden) { panel.scrollIntoView({ block: 'nearest' }); form.current.focus(); }
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var msg = form.querySelector('[data-password-msg]'), btn = form.querySelector('button[type=submit]');
      btn.disabled = true; msg.innerHTML = '';
      postJson('/api/account/password', { current: form.current.value, password: form.password.value }).then(function (r) {
        btn.disabled = false;
        if (r.ok) { form.reset(); msg.innerHTML = '<p class="auth-ok" role="status">Your password has been changed.</p>'; return; }
        msg.innerHTML = '<div class="auth-error" role="alert">' + esc(r.body.message || 'Something went wrong. Please try again.') + '</div>';
      });
    });
  }

  function wireAuth(el, s) {
    var slot = el.querySelector('[data-auth-slot]');
    function render(mode, error, username) {
      slot.innerHTML = authCard(s, mode, error);
      var form = slot.querySelector('[data-auth-form]');
      if (form && username) form.username.value = username;
      if (form && error) (username ? form.password : form.username).focus();
    }
    slot.addEventListener('click', function (e) {
      var t = e.target.closest('[data-auth-mode]');
      if (t) { render(t.getAttribute('data-auth-mode')); slot.querySelector('[data-auth-form]').username.focus(); }
    });
    slot.addEventListener('submit', function (e) {
      var form = e.target.closest('[data-auth-form]');
      if (!form) return;
      e.preventDefault();
      if (!form.username.value.trim() || !form.password.value) { render(form.getAttribute('data-auth-form'), 'Enter your username and password.', form.username.value.trim()); return; }
      submitAuth(form, s, render);
    });
  }

  Promise.all([getJson('/api/session'), getJson('/courses.json')]).then(function (r) {
    var s = r[0] || { user: null, signup: false, auth: true };
    var courses = (r[1] && r[1].courses) || [];
    if (s.user && NEXT) { location.replace(NEXT); return; }
    if (s.user) {
      return getJson('/api/progress').then(function (p) {
        root.innerHTML = catalog(s.user, courses, (p && p.courses) || {}, s.auth === false);
        root.removeAttribute('aria-busy');
        document.title = 'Your courses · Bootcamp';
        var out = document.getElementById('signout');
        if (out) out.addEventListener('click', signOut);
        wirePassword(root.querySelector('.landing'));
      });
    }
    root.innerHTML = landing(s, courses);
    root.removeAttribute('aria-busy');
    var el = root.querySelector('.landing');
    wireScroll(el); wireTour(el); wireAuth(el, s);
    if (NEXT || location.hash === '#signin') {
      var card = el.querySelector('#signin');
      if (card) requestAnimationFrame(function () { card.scrollIntoView({ block: 'start' }); });
    }
  });
})();
