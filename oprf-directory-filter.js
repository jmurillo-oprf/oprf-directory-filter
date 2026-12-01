/*!
 * OPRF Chamber directory filter, v1.5
 * A stopgap until ChamberHive adds combined filters to the directory page.
 *
 * Two modes, set on the script tag:
 * - Panel (default): a search box and category, business district and
 *   business identity dropdowns over live results from /directory. Every
 *   filter narrows the list, and the page address updates so any filtered
 *   view can be shared as a link. Used on Find a Business.
 * - Bar (data-mode="bar"): the same search and dropdowns in one row. Search
 *   sends visitors to Find a Business with their filters applied. Used on
 *   the homepage.
 *
 * Install: in ChamberHive, add an "External script" section containing
 *   <script src="https://jmurillo-oprf.github.io/oprf-directory-filter/oprf-directory-filter.js"></script>
 * For the bar, add data-mode="bar" to that script tag.
 *
 * Maintenance:
 * - IDENTITIES and SOCIAL: each "param" must match the field's directory link
 *   (Settings > Chamber profile > Organization custom fields > the field >
 *   Directory links). Delete the Diversely-Owned line when that tag retires.
 * - DISTRICTS: slugs from the Business district field's directory links.
 * - GROUPS: the category groups the bar offers. The panel loads every
 *   category on its own from the directory's "All categories" list.
 */
(function () {
  'use strict';

  // The site uses Turbo, which swaps pages without reloading the window and
  // runs this script again on every visit. So the guard below belongs to the
  // script tag, not the window: a window-wide guard left an empty box on the
  // second visit to a page.
  var script = document.currentScript || findScript();
  if (script) {
    if (script.oprfStarted) { return; }
    script.oprfStarted = true;
    // A copy from a page Turbo already swapped out: the live copy runs too.
    if (!document.documentElement.contains(script)) { return; }
  }
  var MODE = script && script.getAttribute('data-mode') === 'bar' ? 'bar' : 'panel';

  var DIRECTORY_PATH = '/directory';
  var RESULTS_PATH = '/find-a-business';
  var DISTRICT_PARAM = 'business-district';

  var SOCIAL = { param: 'social-impact', label: 'Social impact businesses and nonprofits' };
  var SOCIAL_OPTION = '*social-impact';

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

  var GROUPS = [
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

  var TEXT = MODE === 'bar'
    ? { cat: 'Category', dist: 'Business district', id: 'Business identity' }
    : { cat: 'Any category', dist: 'Any district', id: 'Any identity' };

  var P = MODE === 'bar' ? 'oprf-bar' : 'oprf-df';
  var categoryNames = {};
  var districtNames = {};
  var identityNames = {};
  DISTRICTS.forEach(function (d) { districtNames[d[0]] = d[1]; });
  IDENTITIES.forEach(function (f) { identityNames[f.param] = f.label; });

  var state = MODE === 'bar' ? emptyState() : readStateFromUrl();
  var els = {};
  var controller = null;
  var debounceTimer = null;
  var shown = 0;
  var total = null;
  var nextPage = 2;
  var lastUrl = DIRECTORY_PATH;
  var categoriesFilled = false;
  var categoriesRequested = false;

  var mount = createMount();
  injectStyles();
  if (MODE === 'bar') {
    buildBar();
    fillCategories(fallbackGroups());
  } else {
    buildPanel();
    refresh();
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

  function createMount() {
    var node = document.createElement('div');
    node.className = P;
    var parent;
    if (window.OPRF_DF_MOUNT && window.OPRF_DF_MOUNT.appendChild) {
      parent = window.OPRF_DF_MOUNT;
      clearOld(parent);
      parent.appendChild(node);
    } else if (script && script.parentNode && document.body && document.body.contains(script)) {
      parent = script.parentNode;
      clearOld(parent);
      parent.insertBefore(node, script);
    } else {
      parent = document.querySelector('main') || document.body;
      clearOld(parent);
      parent.appendChild(node);
    }
    return node;
  }

  // When visitors come back to a page, Turbo shows its saved copy, which
  // still holds the old panel or bar but none of its behavior. Remove it.
  function clearOld(parent) {
    var old = parent.querySelectorAll('.' + P);
    for (var i = 0; i < old.length; i++) {
      if (old[i].parentNode === parent) { parent.removeChild(old[i]); }
    }
  }

  function emptyState() {
    return { q: '', category: '', district: '', identity: '', social: false };
  }

  function readStateFromUrl() {
    var params = new URLSearchParams(window.location.search);
    var s = emptyState();
    s.q = (params.get('q') || '').trim();
    s.category = params.get('category') || '';
    s.district = params.get(DISTRICT_PARAM) || '';
    s.social = params.get(SOCIAL.param) === 'yes';
    for (var i = 0; i < IDENTITIES.length; i++) {
      if (params.get(IDENTITIES[i].param) === 'yes') {
        s.identity = IDENTITIES[i].param;
        break;
      }
    }
    return s;
  }

  function buildParams(page) {
    var params = new URLSearchParams();
    if (state.q) { params.set('q', state.q); }
    if (state.category) { params.set('category', state.category); }
    if (state.district) { params.set(DISTRICT_PARAM, state.district); }
    if (state.identity) { params.set(state.identity, 'yes'); }
    if (state.social) { params.set(SOCIAL.param, 'yes'); }
    if (page && page > 1) { params.set('page', String(page)); }
    return params;
  }

  function withQuery(path, page) {
    var query = buildParams(page).toString();
    return path + (query ? '?' + query : '');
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

  function categoryValue() {
    if (state.category) { return state.category; }
    return state.social ? SOCIAL_OPTION : '';
  }

  function buildSearch(placeholder) {
    var q = document.createElement('input');
    q.type = 'search';
    q.id = P + '-q';
    q.name = 'q';
    q.placeholder = placeholder;
    q.autocomplete = 'off';
    q.value = state.q;
    els.q = q;
    return q;
  }

  function buildSelects() {
    var cat = document.createElement('select');
    cat.id = P + '-category';
    cat.appendChild(option('', TEXT.cat));
    cat.appendChild(option(SOCIAL_OPTION, SOCIAL.label));
    cat.addEventListener('change', function () {
      if (cat.value === SOCIAL_OPTION) {
        state.category = '';
        state.social = true;
      } else {
        state.category = cat.value;
        state.social = false;
      }
      changed();
    });
    els.cat = cat;

    var dist = document.createElement('select');
    dist.id = P + '-district';
    dist.appendChild(option('', TEXT.dist));
    DISTRICTS.forEach(function (d) { dist.appendChild(option(d[0], d[1])); });
    if (state.district && !districtNames[state.district]) {
      districtNames[state.district] = prettify(state.district);
      dist.appendChild(option(state.district, districtNames[state.district]));
    }
    dist.addEventListener('change', function () {
      state.district = dist.value;
      changed();
    });
    els.dist = dist;

    var id = document.createElement('select');
    id.id = P + '-identity';
    id.appendChild(option('', TEXT.id));
    IDENTITIES.forEach(function (f) { id.appendChild(option(f.param, f.label)); });
    id.addEventListener('change', function () {
      state.identity = id.value;
      changed();
    });
    els.id = id;

    syncControls();
    return [
      { label: 'Category', control: cat },
      { label: 'Business district', control: dist },
      { label: 'Business identity', control: id }
    ];
  }

  function field(className, labelClass, labelText, control) {
    var wrap = el('div', className);
    var label = el('label', labelClass, labelText);
    label.htmlFor = control.id;
    wrap.appendChild(label);
    wrap.appendChild(control);
    return wrap;
  }

  function buildPanel() {
    var q = buildSearch('Search by name, product, or service');
    q.className = 'site-input';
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
    var search = field('oprf-df__search', 'oprf-sr', 'Search the directory', q);

    var filters = el('div', 'oprf-df__filters');
    buildSelects().forEach(function (f) {
      f.control.className = 'site-input';
      filters.appendChild(field('oprf-df__field', 'oprf-df__label', f.label, f.control));
    });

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
    mount.appendChild(filters);
    mount.appendChild(els.chips);
    mount.appendChild(els.status);
    mount.appendChild(els.error);
    mount.appendChild(els.empty);
    mount.appendChild(els.grid);
    mount.appendChild(els.more);
  }

  function buildBar() {
    var host = mount.closest ? mount.closest('.site-page-section') : null;
    if (host) { host.classList.add('oprf-bar-host'); }

    var inner = el('div', 'oprf-bar__in');
    var title = el('h2', 'oprf-bar__title', 'Find a business');
    title.id = 'oprf-bar-title';

    var form = el('form', 'oprf-bar__form');
    form.setAttribute('role', 'search');
    form.setAttribute('aria-labelledby', title.id);
    form.action = RESULTS_PATH;
    form.method = 'get';

    var q = buildSearch('Business, product, or service');
    var searchWrap = field('oprf-bar__q', 'oprf-sr', 'Search the directory', q);
    var icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('class', 'oprf-bar__icon');
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = '<circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/>' +
      '<path d="M15.5 15.5 20 20" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';
    searchWrap.appendChild(icon);
    form.appendChild(searchWrap);

    buildSelects().forEach(function (f) {
      form.appendChild(field('oprf-bar__field', 'oprf-sr', f.label, f.control));
    });

    var button = el('button', 'oprf-bar__btn', 'Search');
    button.type = 'submit';
    form.appendChild(button);

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      state.q = q.value.trim();
      var url = withQuery(RESULTS_PATH, 1);
      if (window.Turbo && typeof window.Turbo.visit === 'function') {
        window.Turbo.visit(url);
      } else {
        window.location.href = url;
      }
    });

    inner.appendChild(title);
    inner.appendChild(form);
    mount.appendChild(inner);
  }

  function changed() {
    if (MODE === 'panel') { schedule(0); }
  }

  function syncControls() {
    if (els.q) { els.q.value = state.q; }
    if (els.cat) { els.cat.value = categoryValue(); }
    if (els.dist) { els.dist.value = state.district; }
    if (els.id) { els.id.value = state.identity; }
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
    var url = withQuery(DIRECTORY_PATH, page);
    lastUrl = withQuery(DIRECTORY_PATH, 1);
    var unfiltered = url === DIRECTORY_PATH;
    fetch(url, { credentials: 'same-origin', signal: controller ? controller.signal : undefined })
      .then(function (response) {
        if (!response.ok) { throw new Error('HTTP ' + response.status); }
        return response.text();
      })
      .then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        if (!categoriesFilled) {
          // The rebuilt directory lists only the categories in the current
          // results, so a filtered page would leave most categories out.
          if (unfiltered) {
            var groups = parseCategories(doc);
            fillCategories(groups.length ? groups : fallbackGroups());
          } else {
            loadAllCategories();
          }
        }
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
        if (!categoriesFilled) { fillCategories(fallbackGroups()); }
        showError();
      });
  }

  function loadAllCategories() {
    if (categoriesRequested) { return; }
    categoriesRequested = true;
    fetch(DIRECTORY_PATH, { credentials: 'same-origin' })
      .then(function (response) {
        if (!response.ok) { throw new Error('HTTP ' + response.status); }
        return response.text();
      })
      .then(function (html) {
        if (categoriesFilled) { return; }
        var groups = parseCategories(new DOMParser().parseFromString(html, 'text/html'));
        fillCategories(groups.length ? groups : fallbackGroups());
      })
      .catch(function () {
        if (!categoriesFilled) { fillCategories(fallbackGroups()); }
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
      chips.push({ label: '“' + state.q + '”', clear: function () { state.q = ''; } });
    }
    if (state.category) {
      chips.push({ label: categoryNames[state.category] || prettify(state.category),
        clear: function () { state.category = ''; } });
    }
    if (state.social) {
      chips.push({ label: SOCIAL.label, clear: function () { state.social = false; } });
    }
    if (state.district) {
      chips.push({ label: districtNames[state.district] || prettify(state.district),
        clear: function () { state.district = ''; } });
    }
    if (state.identity) {
      chips.push({ label: identityNames[state.identity] || prettify(state.identity),
        clear: function () { state.identity = ''; } });
    }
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
        syncControls();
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
    state = emptyState();
    syncControls();
    schedule(0);
  }

  function syncUrl() {
    if (!window.history || !window.history.replaceState) { return; }
    var query = buildParams(1).toString();
    // Keep the existing history state: Turbo stores what it needs for the
    // Back button there.
    window.history.replaceState(window.history.state, '', window.location.pathname + (query ? '?' + query : '') + window.location.hash);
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

  function fallbackGroups() {
    return GROUPS.map(function (g) { return { slug: g[0], name: g[1], subs: [] }; });
  }

  function parseCategories(doc) {
    var groups = [];
    var found = {};
    function add(slug, name, fromPage) {
      if (!name) { return; }
      if (!found[name]) {
        found[name] = { slug: slug, name: name, subs: [], fromPage: false };
        groups.push(found[name]);
      }
      if (fromPage) { found[name].fromPage = true; }
    }
    var label = null;
    var divs = doc.getElementsByTagName('div');
    for (var i = 0; i < divs.length; i++) {
      if (divs[i].children.length === 0 && divs[i].textContent.trim() === 'Groups') {
        label = divs[i];
        break;
      }
    }
    if (label && label.nextElementSibling) {
      var links = label.nextElementSibling.querySelectorAll('a[href*="category="]');
      for (var j = 0; j < links.length; j++) {
        var slug = slugOf(links[j]);
        if (slug) { add(slug, (links[j].getAttribute('title') || links[j].textContent).trim(), true); }
      }
    }
    // The directory ChamberHive rebuilt in Nov 2026 marks each group link
    // with site-category-link--group instead of listing groups under a label.
    var groupLinks = doc.querySelectorAll('a.site-category-link--group');
    for (var g = 0; g < groupLinks.length; g++) {
      var groupSlug = slugOf(groupLinks[g]);
      if (groupSlug) { add(groupSlug, (groupLinks[g].getAttribute('title') || groupLinks[g].textContent).trim(), true); }
    }
    GROUPS.forEach(function (g) { add(g[0], g[1], false); });
    var other = { slug: '', name: 'Other', subs: [] };
    var items = doc.querySelectorAll('a[data-directory-category-filter-target="item"]');
    for (var k = 0; k < items.length; k++) {
      var itemSlug = slugOf(items[k]);
      var itemName = (items[k].getAttribute('title') || '').trim();
      if (!itemSlug || !itemName) { continue; }
      var span = items[k].querySelector('.site-muted');
      var groupName = span ? span.textContent.replace(/^[\s·]+/, '').trim() : groupFromFilterText(items[k], groups);
      (found[groupName] || other).subs.push({ slug: itemSlug, name: itemName });
    }
    groups = groups.filter(function (g) { return g.fromPage || g.subs.length || g.slug === state.category; });
    if (!items.length) { return []; }
    groups.sort(byName);
    groups.forEach(function (g) { g.subs.sort(byName); });
    if (other.subs.length) {
      other.subs.sort(byName);
      groups.push(other);
    }
    return groups;
  }

  // In the rebuilt directory, a category's search text is its own name
  // followed by its group's name ("arts classes arts & culture"). The
  // longest group name that ends the text is the category's group.
  function groupFromFilterText(item, groups) {
    var text = (item.getAttribute('data-directory-category-filter-text-value') || '').toLowerCase().trim();
    var best = '';
    for (var i = 0; i < groups.length; i++) {
      var name = groups[i].name.toLowerCase();
      if (text.length > name.length && text.slice(-name.length) === name &&
          text.charAt(text.length - name.length - 1) === ' ' && name.length > best.length) {
        best = groups[i].name;
      }
    }
    return best;
  }

  function fillCategories(groups) {
    categoriesFilled = true;
    var frag = document.createDocumentFragment();
    groups.forEach(function (g) {
      if (g.slug) { categoryNames[g.slug] = g.name; }
      if (!g.subs.length) {
        if (g.slug) { frag.appendChild(option(g.slug, g.name)); }
        return;
      }
      var og = document.createElement('optgroup');
      og.label = g.name;
      if (g.slug) { og.appendChild(option(g.slug, 'All of ' + g.name)); }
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
    els.cat.value = categoryValue();
    if (els.chips) { renderChips(); }
  }

  function injectStyles() {
    var id = P + '-styles';
    if (document.getElementById(id)) { return; }
    var chevron = 'url("data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 12 8%22%3E' +
      '%3Cpath d=%22M1 1.5l5 5 5-5%22 fill=%22none%22 stroke=%22%231f1d1b%22 stroke-width=%221.8%22/%3E%3C/svg%3E")';
    var shared = [
      '.oprf-sr{position:absolute!important;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}'
    ];
    var panel = [
      '.oprf-df{max-width:1220px;margin:0 auto;padding:0;color:var(--color-text,#1f1d1b);font-family:var(--of-sans,inherit)}',
      '.oprf-df__search input{width:100%}',
      '.oprf-df__filters{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px 20px;margin:20px 0 0}',
      '.oprf-df__field{min-width:0}',
      '.oprf-df__label{display:block;margin:0 0 8px;color:var(--color-accent,#8f2d25);font:800 12px/1.2 var(--of-sans,inherit);letter-spacing:.16em;text-transform:uppercase}',
      '.oprf-df__field select{width:100%;margin:0}',
      '.oprf-df__chips{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:20px 0 0}',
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
      '.oprf-df [hidden]{display:none!important}',
      '@media (max-width:640px){.oprf-df__filters{grid-template-columns:minmax(0,1fr)}}'
    ];
    var bar = [
      '.oprf-bar-host .site-card{padding:0!important;border:0!important;border-radius:0!important;background:none!important;box-shadow:none!important;overflow:visible!important}',
      '.oprf-bar{width:100vw;margin:-40px 0 0 calc(50% - 50vw);background:var(--of-red,#ad392f);color:#fff;font-family:var(--of-sans,inherit)}',
      '@media (min-width:640px){.oprf-bar{margin-top:-48px}}',
      '.oprf-bar__in{max-width:1220px;margin:0 auto;padding:30px 24px}',
      '.oprf-bar .oprf-bar__title{margin:0 0 16px;padding:0;color:#fff;font:650 26px/1.1 var(--of-serif,Georgia,serif);letter-spacing:-.01em}',
      '.oprf-bar__form{display:grid;grid-template-columns:minmax(0,2fr) repeat(3,minmax(0,1fr)) auto;gap:10px;margin:0}',
      '.oprf-bar__q,.oprf-bar__field{position:relative;min-width:0;margin:0}',
      '.oprf-bar__icon{position:absolute;left:14px;top:50%;width:22px;height:22px;margin-top:-11px;color:var(--of-green,#ad392f);pointer-events:none}',
      '.oprf-bar input,.oprf-bar select{display:block;width:100%;min-height:54px;margin:0;border:0;border-radius:0;background-color:#fff;color:var(--of-ink,#1f1d1b);font:16px var(--of-sans,inherit);box-shadow:none}',
      '.oprf-bar input{padding:0 16px 0 46px;font-size:17px}',
      '.oprf-bar select{-webkit-appearance:none;appearance:none;padding:0 38px 0 16px;background-image:' + chevron + ';background-repeat:no-repeat;background-position:right 16px center;background-size:12px 8px;text-overflow:ellipsis;cursor:pointer}',
      '.oprf-bar input:focus,.oprf-bar select:focus,.oprf-bar__btn:focus-visible{outline:3px solid var(--of-gold,#e8b04b);outline-offset:0}',
      '.oprf-bar__btn{min-height:54px;padding:0 26px;border:0;border-radius:0;background:var(--of-night,#8f2d25);color:#fff;font:800 16px var(--of-sans,inherit);cursor:pointer}',
      '.oprf-bar__btn:hover{background:var(--of-green,#1f1d1b)}',
      '@media (max-width:1000px){.oprf-bar__form{grid-template-columns:repeat(3,minmax(0,1fr)) auto}.oprf-bar__q{grid-column:1/-1}}',
      '@media (max-width:640px){.oprf-bar__in{padding:26px 24px 28px}.oprf-bar__form{grid-template-columns:minmax(0,1fr)}.oprf-bar__q{grid-column:auto}}'
    ];
    var style = document.createElement('style');
    style.id = id;
    style.textContent = shared.concat(MODE === 'bar' ? bar : panel).join('\n');
    document.head.appendChild(style);
  }
})();
