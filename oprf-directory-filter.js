/*!
 * OPRF Chamber directory filter panel, v1.1
 * A stopgap until ChamberHive adds combined filters to the directory page.
 *
 * Shows a search box, category, business district and business identity
 * filters, and live results pulled from https://www.oprfchamber.org/directory.
 * Every filter a visitor picks narrows the list. The page address updates as
 * they filter, so any filtered view can be shared as a link.
 *
 * Install: in ChamberHive, open Website > Pages > Find a Business and add an
 * "External script" section containing:
 *   <script src="https://jmurillo-oprf.github.io/oprf-directory-filter/oprf-directory-filter.js"></script>
 *
 * Maintenance:
 * - IDENTITIES and EXTRAS: each "param" must match the field's directory link
 *   (Settings > Chamber profile > Organization custom fields > the field >
 *   Directory links). Delete the Diversely-Owned line when that tag retires.
 * - DISTRICTS: slugs from the Business district field's directory links.
 * - Categories load on their own from the directory's "All categories" list.
 */
(function () {
  'use strict';

  if (window.__oprfDirectoryFilter) {
    return;
  }
  window.__oprfDirectoryFilter = true;

  var DIRECTORY_PATH = '/directory';
  var DISTRICT_PARAM = 'business-district';

  var IDENTITIES = [
    { param: 'black-owned-or-led', label: 'Black-Owned or Led' },
    { param: 'latino-hispanic-owned-or-led', label: 'Latino / Hispanic-Owned or Led' },
    { param: 'asian-pacific-islander-owned-or-led', label: 'Asian / Pacific Islander-Owned or Led' },
    { param: 'middle-eastern-north-african-owned-or-led', label: 'Middle Eastern / North African-Owned or Led' },
    { param: 'indigenous-owned-or-led', label: 'Indigenous-Owned or Led' },
    { param: 'lgbtq-owned-or-led', label: 'LGBTQ+-Owned or Led' },
    { param: 'disabled-owned-or-led', label: 'Disabled-Owned or Led' },
    { param: 'women-owned', label: 'Women-Owned or Led' },
    { param: 'veteran-owned', label: 'Veteran-Owned or Led' },
    { param: 'diversely-owned', label: 'Diversely-Owned' }
  ];

  var EXTRAS = [
    { param: 'social-impact', label: 'Social impact businesses and nonprofits' }
  ];

  var DISTRICTS = [
    ['downtown-oak-park', 'Downtown Oak Park'],
    ['hemingway-district', 'Hemingway District'],
    ['pleasant-district', 'Pleasant District'],
    ['oak-park-arts-district', 'Oak Park Arts District'],
    ['southtown', 'Southtown'],
    ['madison-street-oak-park', 'Madison Street (Oak Park)'],
    ['roosevelt-road', 'Roosevelt Road'],
    ['north-avenue', 'North Avenue'],
    ['lake-austin', 'Lake-Austin'],
    ['chicago-austin', 'Chicago-Austin'],
    ['chicago-harlem', 'Chicago-Harlem'],
    ['garfield-harlem', 'Garfield-Harlem'],
    ['elsewhere-in-oak-park', 'Elsewhere in Oak Park'],
    ['lake-street-village-center', 'Lake Street (Village Center)'],
    ['madison-street-river-forest', 'Madison Street (River Forest)'],
    ['elsewhere-in-river-forest', 'Elsewhere in River Forest'],
    ['other-towns', 'Other towns'],
    ['online-only', 'Online only']
  ];

  var FALLBACK_GROUPS = [
    ['arts-culture', 'Arts & Culture'],
    ['auto-transportation', 'Auto & Transportation'],
    ['beauty-personal-care', 'Beauty & Personal Care'],
    ['community-social-services', 'Community & Social Services'],
    ['education-childcare', 'Education & Childcare'],
    ['events-hospitality', 'Events & Hospitality'],
    ['finance-insurance', 'Finance & Insurance'],
    ['food-drink', 'Food & Drink'],
    ['government-public-services', 'Government & Public Services'],
    ['health-wellness', 'Health & Wellness'],
    ['home-trades', 'Home & Trades'],
    ['media-publishing', 'Media & Publishing'],
    ['pets', 'Pets'],
    ['professional-services', 'Professional Services'],
    ['real-estate', 'Real Estate'],
    ['shopping', 'Shopping']
  ];

  var FLAGS = IDENTITIES.concat(EXTRAS);
  var categoryNames = {};
  var districtNames = {};
  DISTRICTS.forEach(function (d) { districtNames[d[0]] = d[1]; });

  var state = readStateFromUrl();
  var els = { boxes: {} };
  var controller = null;
  var debounceTimer = null;
  var shown = 0;
  var total = null;
  var nextPage = 2;
  var lastUrl = DIRECTORY_PATH;

  var mount = createMount();
  injectStyles();
  buildUi();
  loadCategories().then(fillCategories, function () {
    fillCategories(FALLBACK_GROUPS.map(function (g) {
      return { slug: g[0], name: g[1], subs: [] };
    }));
  });
  refresh();

  function createMount() {
    var node = document.createElement('div');
    node.className = 'oprf-df';
    var script = document.currentScript || findScript();
    if (window.OPRF_DF_MOUNT && window.OPRF_DF_MOUNT.appendChild) {
      window.OPRF_DF_MOUNT.appendChild(node);
    } else if (script && script.parentNode && document.body && document.body.contains(script)) {
      script.parentNode.insertBefore(node, script);
    } else {
      (document.querySelector('main') || document.body).appendChild(node);
    }
    return node;
  }

  function findScript() {
    var all = document.getElementsByTagName('script');
    for (var i = all.length - 1; i >= 0; i--) {
      if ((all[i].src || '').indexOf('oprf-directory-filter') !== -1) {
        return all[i];
      }
    }
    return null;
  }

  function readStateFromUrl() {
    var params = new URLSearchParams(window.location.search);
    var s = {
      q: (params.get('q') || '').trim(),
      category: params.get('category') || '',
      district: params.get(DISTRICT_PARAM) || '',
      flags: {}
    };
    FLAGS.forEach(function (f) {
      if (params.get(f.param) === 'yes') {
        s.flags[f.param] = true;
      }
    });
    return s;
  }

  function buildParams(page) {
    var params = new URLSearchParams();
    if (state.q) { params.set('q', state.q); }
    if (state.category) { params.set('category', state.category); }
    if (state.district) { params.set(DISTRICT_PARAM, state.district); }
    FLAGS.forEach(function (f) {
      if (state.flags[f.param]) { params.set(f.param, 'yes'); }
    });
    if (page && page > 1) { params.set('page', String(page)); }
    return params;
  }

  function directoryUrl(page) {
    var query = buildParams(page).toString();
    return DIRECTORY_PATH + (query ? '?' + query : '');
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) { node.className = className; }
    if (text) { node.textContent = text; }
    return node;
  }

  function option(value, text) {
    var o = document.createElement('option');
    o.value = value;
    o.textContent = text;
    return o;
  }

  function buildUi() {
    var search = el('div', 'oprf-df__search');
    var searchLabel = el('label', 'oprf-df__sr', 'Search the directory');
    searchLabel.htmlFor = 'oprf-df-q';
    var q = document.createElement('input');
    q.type = 'search';
    q.id = 'oprf-df-q';
    q.className = 'site-input';
    q.placeholder = 'Search by name, product, or service';
    q.autocomplete = 'off';
    q.value = state.q;
    q.addEventListener('input', function () {
      state.q = q.value.trim();
      schedule(450);
    });
    q.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        state.q = q.value.trim();
        schedule(0);
      }
    });
    search.appendChild(searchLabel);
    search.appendChild(q);
    els.q = q;

    var panel = el('div', 'oprf-df__panel');

    var left = el('div', 'oprf-df__col');
    var catLabel = el('label', 'oprf-df__label', 'Category');
    catLabel.htmlFor = 'oprf-df-cat';
    var cat = document.createElement('select');
    cat.id = 'oprf-df-cat';
    cat.className = 'site-input';
    cat.appendChild(option('', 'Any category'));
    cat.addEventListener('change', function () {
      state.category = cat.value;
      schedule(0);
    });
    els.cat = cat;

    var distLabel = el('label', 'oprf-df__label', 'Business district');
    distLabel.htmlFor = 'oprf-df-district';
    var dist = document.createElement('select');
    dist.id = 'oprf-df-district';
    dist.className = 'site-input';
    dist.appendChild(option('', 'Any district'));
    DISTRICTS.forEach(function (d) { dist.appendChild(option(d[0], d[1])); });
    if (state.district && !districtNames[state.district]) {
      districtNames[state.district] = prettify(state.district);
      dist.appendChild(option(state.district, districtNames[state.district]));
    }
    dist.value = state.district;
    dist.addEventListener('change', function () {
      state.district = dist.value;
      schedule(0);
    });
    els.dist = dist;

    left.appendChild(catLabel);
    left.appendChild(cat);
    left.appendChild(distLabel);
    left.appendChild(dist);
    EXTRAS.forEach(function (f) { left.appendChild(checkbox(f)); });

    var right = el('fieldset', 'oprf-df__col');
    right.appendChild(el('legend', 'oprf-df__label', 'Business identity'));
    var checks = el('div', 'oprf-df__checks');
    IDENTITIES.forEach(function (f) { checks.appendChild(checkbox(f)); });
    right.appendChild(checks);
    right.appendChild(el('p', 'oprf-df__hint',
      'Members choose their own tags. Pick more than one to narrow the list further.'));

    panel.appendChild(left);
    panel.appendChild(right);

    els.chips = el('div', 'oprf-df__chips');
    els.status = el('p', 'oprf-df__status');
    els.status.setAttribute('aria-live', 'polite');
    els.grid = el('div', 'oprf-df__grid');

    els.empty = el('div', 'oprf-df__empty');
    els.empty.appendChild(el('p', '', 'No businesses match these filters yet. Try removing one.'));
    var clearEmpty = el('button', 'site-btn site-btn-secondary', 'Clear all filters');
    clearEmpty.type = 'button';
    clearEmpty.addEventListener('click', clearAll);
    els.empty.appendChild(clearEmpty);
    els.empty.hidden = true;

    els.more = el('button', 'site-btn site-btn-secondary oprf-df__more', 'Show more businesses');
    els.more.type = 'button';
    els.more.hidden = true;
    els.more.addEventListener('click', function () {
      els.more.disabled = true;
      load(nextPage, false);
    });

    els.error = el('p', 'oprf-df__error');
    els.error.hidden = true;

    mount.appendChild(search);
    mount.appendChild(panel);
    mount.appendChild(els.chips);
    mount.appendChild(els.status);
    mount.appendChild(els.error);
    mount.appendChild(els.empty);
    mount.appendChild(els.grid);
    mount.appendChild(els.more);
  }

  function checkbox(f) {
    var label = el('label', 'oprf-df__check');
    var input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = !!state.flags[f.param];
    input.addEventListener('change', function () {
      state.flags[f.param] = input.checked;
      schedule(0);
    });
    els.boxes[f.param] = input;
    label.appendChild(input);
    label.appendChild(el('span', '', f.label));
    return label;
  }

  function schedule(delay) {
    window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(refresh, delay);
  }

  function refresh() {
    syncUrl();
    renderChips();
    shown = 0;
    total = null;
    nextPage = 2;
    els.grid.setAttribute('aria-busy', 'true');
    els.status.textContent = 'Loading businesses…';
    els.error.hidden = true;
    load(1, true);
  }

  function load(page, replace) {
    if (controller) { controller.abort(); }
    controller = ('AbortController' in window) ? new AbortController() : null;
    var url = directoryUrl(page);
    lastUrl = directoryUrl(1);
    fetch(url, { credentials: 'same-origin', signal: controller ? controller.signal : undefined })
      .then(function (response) {
        if (!response.ok) { throw new Error('HTTP ' + response.status); }
        return response.text();
      })
      .then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var tiles = doc.querySelectorAll('a.site-tile');
        var text = ((doc.body && doc.body.textContent) || '').replace(/\s+/g, ' ');
        var match = text.match(/Showing\s+[\d,]+\s*[-–]\s*[\d,]+\s+of\s+([\d,]+)/);
        if (match) {
          total = parseInt(match[1].replace(/,/g, ''), 10);
        } else if (!tiles.length && page === 1) {
          total = 0;
        }
        if (replace) { els.grid.textContent = ''; }
        for (var i = 0; i < tiles.length; i++) {
          els.grid.appendChild(document.importNode(tiles[i], true));
        }
        shown += tiles.length;
        nextPage = page + 1;
        render(tiles.length);
      })
      .catch(function (err) {
        if (err && err.name === 'AbortError') { return; }
        showError();
      });
  }

  function render(added) {
    els.grid.removeAttribute('aria-busy');
    els.more.disabled = false;
    if (total === 0) {
      els.status.textContent = '0 businesses';
      els.empty.hidden = false;
      els.grid.textContent = '';
      els.more.hidden = true;
      return;
    }
    els.empty.hidden = true;
    if (total === null) {
      els.status.textContent = 'Showing ' + shown + (shown === 1 ? ' business' : ' businesses');
      els.more.hidden = added === 0;
    } else {
      els.status.textContent = total === 1 ? '1 business' : total.toLocaleString() + ' businesses';
      els.more.hidden = shown >= total || added === 0;
    }
  }

  function showError() {
    els.grid.removeAttribute('aria-busy');
    els.more.disabled = false;
    els.status.textContent = '';
    els.error.textContent = '';
    els.error.appendChild(document.createTextNode('Results didn’t load. '));
    var link = el('a', '', 'Open them in the directory');
    link.href = lastUrl;
    els.error.appendChild(link);
    els.error.hidden = false;
  }

  function renderChips() {
    els.chips.textContent = '';
    var chips = [];
    if (state.q) {
      chips.push({ label: '“' + state.q + '”', clear: function () { state.q = ''; els.q.value = ''; } });
    }
    if (state.category) {
      chips.push({ label: categoryNames[state.category] || prettify(state.category),
        clear: function () { state.category = ''; els.cat.value = ''; } });
    }
    if (state.district) {
      chips.push({ label: districtNames[state.district] || prettify(state.district),
        clear: function () { state.district = ''; els.dist.value = ''; } });
    }
    FLAGS.forEach(function (f) {
      if (state.flags[f.param]) {
        chips.push({ label: f.label, clear: function () {
          state.flags[f.param] = false;
          els.boxes[f.param].checked = false;
        } });
      }
    });
    chips.forEach(function (c) {
      var b = el('button', 'site-pill site-accent-badge oprf-df__chip');
      b.type = 'button';
      b.setAttribute('aria-label', 'Remove ' + c.label);
      b.appendChild(el('span', '', c.label));
      var x = el('span', 'oprf-df__x', '×');
      x.setAttribute('aria-hidden', 'true');
      b.appendChild(x);
      b.addEventListener('click', function () {
        c.clear();
        schedule(0);
      });
      els.chips.appendChild(b);
    });
    if (chips.length > 1) {
      var all = el('button', 'oprf-df__clear', 'Clear all');
      all.type = 'button';
      all.addEventListener('click', clearAll);
      els.chips.appendChild(all);
    }
    els.chips.hidden = chips.length === 0;
  }

  function clearAll() {
    state.q = '';
    state.category = '';
    state.district = '';
    state.flags = {};
    els.q.value = '';
    els.cat.value = '';
    els.dist.value = '';
    FLAGS.forEach(function (f) { els.boxes[f.param].checked = false; });
    schedule(0);
  }

  function syncUrl() {
    if (!window.history || !window.history.replaceState) { return; }
    var query = buildParams(1).toString();
    window.history.replaceState(null, '', window.location.pathname + (query ? '?' + query : '') + window.location.hash);
  }

  function prettify(slug) {
    return String(slug).replace(/-/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }

  function slugOf(a) {
    var match = (a.getAttribute('href') || '').match(/[?&]category=([^&#]+)/);
    return match ? decodeURIComponent(match[1]) : '';
  }

  function byName(a, b) {
    return a.name.localeCompare(b.name);
  }

  function loadCategories() {
    return fetch(DIRECTORY_PATH, { credentials: 'same-origin' })
      .then(function (response) {
        if (!response.ok) { throw new Error('HTTP ' + response.status); }
        return response.text();
      })
      .then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var groups = [];
        var groupsByName = {};
        var divs = doc.getElementsByTagName('div');
        var groupsLabel = null;
        for (var i = 0; i < divs.length; i++) {
          if (divs[i].children.length === 0 && divs[i].textContent.trim() === 'Groups') {
            groupsLabel = divs[i];
            break;
          }
        }
        if (groupsLabel && groupsLabel.nextElementSibling) {
          var groupLinks = groupsLabel.nextElementSibling.querySelectorAll('a[href*="category="]');
          for (var j = 0; j < groupLinks.length; j++) {
            var name = (groupLinks[j].getAttribute('title') || groupLinks[j].textContent).trim();
            var group = { slug: slugOf(groupLinks[j]), name: name, subs: [] };
            if (group.slug) {
              groups.push(group);
              groupsByName[name] = group;
            }
          }
        }
        var other = { slug: '', name: 'Other', subs: [] };
        var items = doc.querySelectorAll('a[data-directory-category-filter-target="item"]');
        for (var k = 0; k < items.length; k++) {
          var slug = slugOf(items[k]);
          var subName = (items[k].getAttribute('title') || '').trim();
          if (!slug || !subName) { continue; }
          var groupSpan = items[k].querySelector('.site-muted');
          var groupName = groupSpan ? groupSpan.textContent.replace(/^[\s·]+/, '').trim() : '';
          (groupsByName[groupName] || other).subs.push({ slug: slug, name: subName });
        }
        if (!groups.length && !other.subs.length) { throw new Error('No categories found'); }
        groups.sort(byName);
        groups.forEach(function (g) { g.subs.sort(byName); });
        if (other.subs.length) {
          other.subs.sort(byName);
          groups.push(other);
        }
        return groups;
      });
  }

  function fillCategories(groups) {
    var frag = document.createDocumentFragment();
    groups.forEach(function (g) {
      var og = document.createElement('optgroup');
      og.label = g.name;
      if (g.slug) {
        og.appendChild(option(g.slug, 'All of ' + g.name));
        categoryNames[g.slug] = g.name;
      }
      g.subs.forEach(function (s) {
        og.appendChild(option(s.slug, s.name));
        categoryNames[s.slug] = s.name;
      });
      frag.appendChild(og);
    });
    els.cat.appendChild(frag);
    if (state.category && !categoryNames[state.category]) {
      categoryNames[state.category] = prettify(state.category);
      els.cat.appendChild(option(state.category, categoryNames[state.category]));
    }
    els.cat.value = state.category;
    renderChips();
  }

  function injectStyles() {
    if (document.getElementById('oprf-df-styles')) { return; }
    var css = [
      '.oprf-df{max-width:1220px;margin:0 auto;padding:0;color:var(--color-text,#1f1d1b);font-family:var(--of-sans,inherit)}',
      '.oprf-df__search{margin:0 0 16px}',
      '.oprf-df__search input{width:100%}',
      '.oprf-df__panel{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr);gap:28px 48px;padding:28px 32px;background:var(--color-surface,#fff);border:1px solid var(--color-border,#e6cdb5)}',
      '.oprf-df__col{min-width:0;margin:0;padding:0;border:0}',
      '.oprf-df__label{display:block;margin:0 0 10px;padding:0;font-family:var(--of-serif,Georgia,serif);font-size:19px;font-weight:600;line-height:1.2;color:var(--color-text,#1f1d1b)}',
      '.oprf-df__col select{width:100%;margin:0 0 24px}',
      '.oprf-df__checks{columns:2;column-gap:28px}',
      '.oprf-df__check{display:flex;align-items:flex-start;gap:10px;padding:7px 0;font-size:15px;line-height:1.4;cursor:pointer;break-inside:avoid}',
      '.oprf-df__check input{flex:none;width:17px;height:17px;margin:2px 0 0;accent-color:var(--color-accent,#8f2d25)}',
      '.oprf-df__hint{margin:12px 0 0;font-size:14px;line-height:1.5;color:var(--color-muted,#67625d)}',
      '.oprf-df__chips{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:18px 0 0}',
      '.oprf-df__chip{display:inline-flex;align-items:center;gap:8px;font:inherit;cursor:pointer}',
      '.oprf-df__x{font-size:17px;line-height:1}',
      '.oprf-df__clear{padding:4px 6px;border:0;background:none;font:inherit;font-size:14px;color:var(--color-accent,#8f2d25);text-decoration:underline;cursor:pointer}',
      '.oprf-df__status{margin:24px 0 12px;font-size:15px;color:var(--color-muted,#67625d)}',
      '.oprf-df__error{margin:24px 0 12px;font-size:15px}',
      '.oprf-df__grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(280px,100%),1fr));gap:12px}',
      '.oprf-df__grid[aria-busy="true"]{opacity:.55}',
      '.oprf-df__empty{padding:32px 24px;text-align:center;background:var(--color-surface,#fff);border:1px solid var(--color-border,#e6cdb5)}',
      '.oprf-df__empty p{margin:0 0 16px}',
      '.oprf-df__more{display:block;margin:24px auto 0}',
      '.oprf-df__sr{position:absolute!important;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}',
      '.oprf-df [hidden]{display:none!important}',
      '@media (max-width:860px){.oprf-df__panel{grid-template-columns:1fr;gap:8px;padding:24px}}',
      '@media (max-width:560px){.oprf-df__panel{padding:0;border:0;background:none}.oprf-df__checks{columns:1}}'
    ].join('\n');
    var style = document.createElement('style');
    style.id = 'oprf-df-styles';
    style.textContent = css;
    document.head.appendChild(style);
  }
})();
