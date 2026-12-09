/**
 * LNG Nominations Tracker - page behaviour.
 *
 * Presentation only. The server (/api/lng-nominations) fetches the Entropic
 * data and computes every figure: first and latest cycle, revisions, day/day
 * changes, terminal and fleet totals. This file draws what it is given and
 * handles display choices: which gas day counts as latest, which terminal is
 * shown, and the display unit.
 *
 * Data is only pulled from Entropic when the user presses Refresh. The last
 * response is kept in this browser (localStorage, per signed-in user) and is
 * shown again when the page is opened, labelled with when it was fetched.
 *
 * Quantities arrive in Dth. Showing them in MDth or Bcf/d is a display
 * conversion done here so that switching units does not refetch.
 */
(function () {
    'use strict';

    const $ = id => document.getElementById(id);
    const PAGE_PATH = window.location.pathname;

    // ---------- Display preferences (not data) kept between visits ----------
    const prefs = {
        get(key, fallback) {
            try { const v = localStorage.getItem('lngnom.' + key); return v == null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
        },
        set(key, value) {
            try { localStorage.setItem('lngnom.' + key, JSON.stringify(value)); } catch (e) { /* unavailable - fine */ }
        }
    };

    // ---------- The last fetched data, kept in this browser ----------
    // Keyed by the signed-in user so one person's data is never shown to another
    // who signs in on the same browser.
    const CACHE_KEY = 'lngnom.cache.' + (document.querySelector('.lngnom').dataset.user || '').toLowerCase();
    function saveData(body) {
        try { localStorage.setItem(CACHE_KEY, JSON.stringify(body)); return true; }
        catch (e) { try { localStorage.removeItem(CACHE_KEY); } catch (e2) { /* ignore */ } return false; }
    }
    function savedData() {
        try {
            const d = JSON.parse(localStorage.getItem(CACHE_KEY));
            return d && d.success && Array.isArray(d.gas_days) && d.gas_days.length && d.summary && d.meters ? d : null;
        } catch (e) { return null; }
    }
    function ageText(iso) {
        const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
        if (!isFinite(mins) || mins < 1) return 'just now';
        if (mins < 60) return mins + ' minute' + (mins === 1 ? '' : 's') + ' ago';
        const hours = Math.round(mins / 60);
        if (hours < 48) return hours + ' hour' + (hours === 1 ? '' : 's') + ' ago';
        const days = Math.round(hours / 24);
        return days + ' days ago';
    }

    const state = {
        data: null,            // last successful API response
        latestOverride: 'auto',
        currentDay: null,
        autoDay: null,
        shownDays: [],
        chartTerminal: 'All',
        feedTerminal: 'All',
        feedDay: null,
        feedView: 'cycles',
        chart: null,
        chartData: null,       // what the trend chart is currently showing, for Copy Chart Data
        meterByLd: new Map()
    };

    // ---------- System log (bottom drawer, as on the other tools) ----------
    function log(msg, level) {
        const box = $('logContent');
        if (box) {
            const line = document.createElement('div');
            line.className = 'lngnom-log-line' + (level ? ' ' + level : '');
            const t = document.createElement('span');
            t.className = 'lngnom-log-time';
            t.textContent = '[' + new Date().toLocaleTimeString() + ']';
            line.appendChild(t);
            line.appendChild(document.createTextNode(msg));
            box.appendChild(line);
            box.scrollTop = box.scrollHeight;
        }
        const last = $('lastLogMsg');
        if (last) last.textContent = msg;
    }
    function setSystemStatus(s) {
        const dot = $('statusDot'), label = $('statusLabel');
        if (!dot || !label) return;
        dot.className = 'lngnom-log-dot' + (s === 'working' ? ' working' : s === 'error' ? ' error' : '');
        label.textContent = s === 'working' ? 'Working' : s === 'error' ? 'Attention Needed' : 'Ready';
    }
    function toggleLogDrawer() {
        const open = $('logDrawer').classList.toggle('open');
        $('logArrow').classList.toggle('open', open);
        $('logToggle').setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) { const box = $('logContent'); box.scrollTop = box.scrollHeight; }
    }

    // ---------- Formatting ----------
    const fmtInt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
    const fmt1 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const fmt2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const fmtSignedInt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0, signDisplay: 'exceptZero' });
    const fmtSigned1 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' });
    const fmtSigned2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' });
    const fmtPct = new Intl.NumberFormat('en-US', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' });

    function utcDate(iso) { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); }
    const fmtDay = iso => utcDate(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    const fmtDayLong = iso => utcDate(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
    const fmtPosted = iso => iso ? new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago' }) : '';

    // ---------- Display unit ----------
    const UNITS = {
        bcfd: { label: 'Bcf/d', plain: fmt2, signed: fmtSigned2 },
        mdth: { label: 'MDth', plain: fmt1, signed: fmtSigned1 },
        dth: { label: 'Dth', plain: fmtInt, signed: fmtSignedInt }
    };
    function unit() { return UNITS[$('unit').value] ? $('unit').value : 'bcfd'; }
    function unitLabel() { return UNITS[unit()].label; }
    function heat() {
        const v = parseFloat(($('heat').value || '').replace(',', '.'));
        if (isFinite(v) && v > 0) return v;
        return state.data ? state.data.heat_content_default : 1.037;
    }
    /** Convert a Dth quantity to the display unit. */
    function vol(dth) {
        if (dth == null) return null;
        const u = unit();
        if (u === 'bcfd') return dth / (heat() * 1e6);
        if (u === 'mdth') return dth / 1000;
        return dth;
    }
    function fmtVol(dth, signed) {
        if (dth == null || !isFinite(dth)) return '';
        const f = UNITS[unit()];
        return (signed ? f.signed : f.plain).format(vol(dth));
    }
    function fmtRatio(r) { return r == null || !isFinite(r) ? '' : fmtPct.format(r); }
    function signClass(v) { return v == null || !isFinite(v) || Math.abs(v) < 1e-9 ? 'dim' : (v < 0 ? 'neg' : 'pos'); }

    // ---------- Small DOM helpers ----------
    function cell(tr, text, cls, tag) {
        const td = document.createElement(tag || 'td');
        if (cls) td.className = cls;
        td.textContent = text == null ? '' : text;
        tr.appendChild(td);
        return td;
    }
    function headerRow(table, cols) {
        const thead = document.createElement('thead');
        const tr = document.createElement('tr');
        for (const c of cols) cell(tr, c.label, c.n ? 'n' : '', 'th');
        thead.appendChild(tr);
        table.appendChild(thead);
    }
    function fillSelect(sel, options, value) {
        sel.textContent = '';
        for (const [v, label] of options) {
            const o = document.createElement('option');
            o.value = v; o.textContent = label;
            if (v === value) o.selected = true;
            sel.appendChild(o);
        }
    }
    function setStatus(text, warn, link) {
        const s = $('status');
        s.textContent = text;
        s.className = 'lngnom-status' + (warn ? ' warn' : '');
        if (link) {
            s.appendChild(document.createTextNode(' '));
            const a = document.createElement('a');
            a.href = link.href; a.textContent = link.text;
            s.appendChild(a);
        }
    }
    function emptyRow(table, text, span) {
        const tb = document.createElement('tbody');
        const tr = document.createElement('tr');
        cell(tr, text, 'empty').colSpan = span || 1;
        tb.appendChild(tr);
        table.appendChild(tb);
    }

    /** The server's row for a terminal (or the fleet) on a gas day, or null. */
    function summaryRow(day, name) {
        const d = state.data.summary[day];
        return d ? (d[name] || null) : null;
    }

    // ---------- Load ----------
    async function load(refresh) {
        const btn = $('refresh');
        btn.disabled = true;
        setStatus('Loading nominations from Entropic…');
        if (!state.data) renderEmpty('Loading nominations from Entropic…');
        const lookback = $('lookback').value;
        setSystemStatus('working');
        log('=== LNG nominations fetch started ===');
        log('Lookback ' + lookback + ' gas days, ' + (refresh ? 'fresh pull from Entropic' : 'server cache allowed (up to 2 minutes old)'));
        log('Requesting every posted cycle for the feedgas meters from the server…');
        const started = performance.now();
        try {
            const res = await fetch('/api/lng-nominations?lookback=' + encodeURIComponent(lookback) + (refresh ? '&refresh=1' : ''),
                { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
            let body = null;
            try { body = await res.json(); } catch (e) { /* not JSON */ }

            if (body && body.auth_required) {
                log('Session expired. Redirecting to login…', 'error');
                setSystemStatus('error');
                window.location.href = '/auth';
                return;
            }
            if (body && body.entropic_required) {
                setStatus(body.error, true, { href: '/connections?next=' + encodeURIComponent(PAGE_PATH), text: 'Open Connections' });
                log('✗ ' + body.error, 'error');
                setSystemStatus('error');
                return;
            }
            if (!res.ok || !body || !body.success) {
                const msg = (body && body.error) || ('The server returned an error (HTTP ' + res.status + ').');
                setStatus(msg, true);
                log('✗ ' + msg, 'error');
                setSystemStatus('error');
                return;
            }

            state.data = body;
            state.meterByLd = new Map(body.meters.map(m => [m.ld, m]));
            logFetch(body, (performance.now() - started) / 1000);
            if (!body.gas_days.length) {
                renderEmpty('No postings came back for this lookback.');
                setStatus('No postings for gas days ' + body.start_gas_day + ' to ' + body.end_gas_day + '.', true);
                log('⚠ No postings came back for this lookback.', 'warn');
                setSystemStatus('error');
                return;
            }
            render();
            logSummary();
            if (!saveData(body)) log('⚠ Could not save this data in the browser; it will not be shown next time the page opens.', 'warn');
            log('=== Fetch complete ===');
            setSystemStatus('ready');
            setStatus('Updated ' + fmtPosted(body.fetched_at) + ' CT. ' + fmtInt.format(body.postings) + ' postings across ' +
                body.meters.length + ' meters, gas days ' + fmtDay(body.start_gas_day) + ' to ' + fmtDay(body.end_gas_day) + '.');
        } catch (e) {
            const msg = 'Could not load nominations: ' + (e && e.message ? e.message : e);
            setStatus(msg, true);
            log('✗ ' + msg, 'error');
            setSystemStatus('error');
        } finally {
            btn.disabled = false;
        }
    }

    /** Write what the server downloaded, meter by meter, to the log. */
    function logFetch(D, browserSeconds) {
        log('Gas days ' + D.start_gas_day + ' to ' + D.end_gas_day + ' (today in Central time: ' + D.today + ')');
        const items = D.fetch_log || [];
        items.forEach((f, i) => {
            const m = state.meterByLd.get(f.ld);
            const name = m ? m.terminal + ' · ' + m.pipe + ' · ' + m.meter : 'meter ' + f.ld;
            const how = f.cached ? 'from server cache' : f.seconds.toFixed(1) + 's';
            const n = '[' + (i + 1) + '/' + items.length + '] ';
            if (f.rows) log(n + '✓ ' + name + ': ' + fmtInt.format(f.rows) + ' postings (' + how + ')');
            else log(n + '⚠ ' + name + ': no postings in this range (' + how + ')', 'warn');
        });
        const cached = items.filter(f => f.cached).length;
        log('--- Fetch summary ---');
        log(fmtInt.format(D.postings) + ' postings across ' + items.filter(f => f.rows).length + ' of ' + items.length + ' meters; ' +
            D.gas_days.length + ' gas days with data');
        log('Server took ' + D.fetch_seconds.toFixed(1) + 's' +
            (cached === items.length && items.length ? ' (all meters from cache)' : cached ? ' (' + cached + ' meters from cache)' : ' (4 meters at a time)') +
            '; ' + browserSeconds.toFixed(1) + 's in total');
    }

    /** One line on where the latest gas day stands. */
    function logSummary() {
        const D = state.data, r = summaryRow(state.currentDay, D.fleet_key);
        if (!r) return;
        log('Latest gas day ' + fmtDay(state.currentDay) + ': fleet ' + fmtVol(r.latest) + ' ' + unitLabel() + ', ' +
            r.meters + ' of ' + r.meters_expected + ' meters reporting, last post ' + fmtPosted(r.last_posted) + ' CT');
    }

    // ---------- Render everything ----------
    function render() {
        const D = state.data;
        if (!D || !D.gas_days.length) return;
        const days = D.gas_days;
        // The data runs through tomorrow so tomorrow's Timely cycle shows up in the
        // feed once it posts, but the current gas day is today in Central time
        // (the server's `today`) unless the user picks another.
        const auto = days.filter(d => d <= D.today).pop() || days[0];
        if (state.latestOverride !== 'auto' && !days.includes(state.latestOverride)) state.latestOverride = 'auto';
        state.autoDay = auto;
        state.currentDay = state.latestOverride === 'auto' ? auto : state.latestOverride;
        state.shownDays = days.filter(d => d <= state.currentDay);
        if (!state.feedDay || !days.includes(state.feedDay)) state.feedDay = state.currentDay;

        $('heatField').style.display = unit() === 'bcfd' ? '' : 'none';
        renderControls();
        renderDash();
        renderDecomp();
        renderHeat();
        renderChart();
        renderFeed();
        renderFoot();
    }

    function renderEmpty(text) {
        for (const id of ['dashTable', 'heatTable', 'feedTable']) $(id).textContent = '';
        $('decompGrid').textContent = '';
        $('dashDays').textContent = '';
        $('feedCount').textContent = '';
        $('chartNote').textContent = '';
        if (state.chart) state.chart.clear();
        emptyRow($('dashTable'), text, 1);
    }

    function renderControls() {
        const D = state.data, days = D.gas_days.slice().reverse(), auto = state.autoDay;
        fillSelect($('latestDay'),
            [['auto', 'Auto (today, Central time): ' + fmtDay(auto)]].concat(
                days.map(d => [d, fmtDayLong(d) + (d > auto ? ' (tomorrow)' : d === auto ? ' (today)' : '')])),
            state.latestOverride);

        const terminals = D.terminals.map(t => [t, t]);
        fillSelect($('chartTerminal'), [['All', 'All terminals (fleet)']].concat(terminals), state.chartTerminal);
        fillSelect($('feedTerminal'), [['All', 'All terminals']].concat(terminals), state.feedTerminal);

        const cur = state.currentDay, shown = state.shownDays;
        const tag = d => d > auto ? ' (tomorrow, first cycle only)' : d > cur ? ' (after latest)' : d === cur ? ' (latest)' : d === shown[shown.length - 2] ? ' (prior)' : '';
        fillSelect($('feedDay'), days.map(d => [d, fmtDayLong(d) + tag(d)]), state.feedDay);
    }

    // ---------- Daily tracker table ----------
    function renderDash() {
        const D = state.data, days = state.shownDays;
        const latestDay = days[days.length - 1];
        const priorDay = days.length > 1 ? days[days.length - 2] : null;
        const manual = state.latestOverride !== 'auto' ? ' (manual pick)' : '';
        $('dashDays').textContent = 'Latest gas day ' + fmtDayLong(latestDay) + manual + ' · prior ' + (priorDay ? fmtDayLong(priorDay) : 'none in range');

        const u = unitLabel();
        const table = $('dashTable');
        table.textContent = '';
        headerRow(table, [
            { label: 'Terminal' }, { label: 'Latest (' + u + ')', n: 1 }, { label: 'Prior day (' + u + ')', n: 1 },
            { label: 'D/D chg (' + u + ')', n: 1 }, { label: 'D/D %', n: 1 }, { label: 'First cycle (' + u + ')', n: 1 },
            { label: 'Revision (' + u + ')', n: 1 }, { label: 'Revision %', n: 1 }, { label: 'Meters', n: 1 }, { label: 'Last post (CT)' }
        ]);
        const tbody = document.createElement('tbody');
        const addRow = (name, total) => {
            const r = summaryRow(latestDay, name);
            const tr = document.createElement('tr');
            if (total) tr.className = 'total';
            cell(tr, name);
            if (!r) {
                for (let i = 0; i < 9; i++) cell(tr, i === 0 ? 'no post yet' : '', 'n dim');
                tbody.appendChild(tr);
                return;
            }
            cell(tr, fmtVol(r.latest), 'n');
            cell(tr, fmtVol(r.prior_latest), 'n');
            cell(tr, fmtVol(r.dd, true), 'n ' + signClass(r.dd));
            cell(tr, fmtRatio(r.dd_pct), 'n ' + signClass(r.dd));
            cell(tr, fmtVol(r.first), 'n');
            cell(tr, fmtVol(r.revision, true), 'n ' + signClass(r.revision));
            cell(tr, fmtRatio(r.revision_pct), 'n ' + signClass(r.revision));
            cell(tr, r.meters + ' / ' + r.meters_expected, 'n dim');
            cell(tr, fmtPosted(r.last_posted), 'dim');
            tbody.appendChild(tr);
        };
        for (const t of D.terminals) addRow(t, false);
        addRow(D.fleet_key, true);
        table.appendChild(tbody);
    }

    // ---------- Decomposition of the fleet's day/day change ----------
    function renderDecomp() {
        const D = state.data, days = state.shownDays, grid = $('decompGrid');
        grid.textContent = '';
        const block = (title, day) => {
            const r = summaryRow(day, D.fleet_key);
            if (!r) return;
            const box = document.createElement('div');
            const h = document.createElement('div');
            h.className = 'lngnom-decomp-head';
            h.textContent = title + ' (' + fmtDay(day) + '), ' + unitLabel();
            box.appendChild(h);
            const t = document.createElement('table');
            const tb = document.createElement('tbody');
            const row = (label, val, signed, rule) => {
                const tr = document.createElement('tr');
                if (rule) tr.className = 'rule';
                cell(tr, label);
                cell(tr, fmtVol(val, signed), 'n ' + (signed ? signClass(val) : ''));
                tb.appendChild(tr);
            };
            row((r.prior_day ? fmtDay(r.prior_day) : 'Day-before') + ' latest (a)', r.prior_latest, false);
            row(fmtDay(day) + ' first cycle (b)', r.first, false);
            row(fmtDay(day) + ' latest (c)', r.latest, false);
            row('First-cycle signal (b − a)', r.first_cycle_signal, true, true);
            row('Intraday revisions (c − b)', r.revision, true);
            row('Total D/D change (c − a)', r.dd, true);
            const tr = document.createElement('tr');
            cell(tr, 'Revisions vs first cycle');
            cell(tr, fmtRatio(r.revision_pct), 'n ' + signClass(r.revision));
            tb.appendChild(tr);
            t.appendChild(tb);
            box.appendChild(t);
            grid.appendChild(box);
        };
        if (days.length >= 1) block('Today', days[days.length - 1]);
        if (days.length >= 2) block('Prior day', days[days.length - 2]);
    }

    // ---------- Revision heatmap ----------
    function mixColor(c1, c2, t) {
        const parse = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
        const a = parse(c1), b = parse(c2);
        const r = a.map((v, i) => Math.round(v + (b[i] - v) * t));
        return 'rgb(' + r[0] + ',' + r[1] + ',' + r[2] + ')';
    }
    function cssVar(name) { return getComputedStyle(document.querySelector('.lngnom')).getPropertyValue(name).trim(); }

    function renderHeat() {
        const D = state.data, days = state.shownDays.slice(-7), table = $('heatTable');
        table.textContent = '';
        const lo = cssVar('--lngnom-div-lo'), mid = cssVar('--lngnom-div-mid'), hi = cssVar('--lngnom-div-hi');
        const thead = document.createElement('thead');
        const hr = document.createElement('tr');
        cell(hr, 'Terminal', '', 'th');
        for (const d of days) cell(hr, fmtDay(d), 'day', 'th');
        thead.appendChild(hr);
        table.appendChild(thead);

        const SATURATE_AT = 0.10;   // a 10% revision gets the full colour
        const tb = document.createElement('tbody');
        for (const name of D.terminals.concat([D.fleet_key])) {
            const tr = document.createElement('tr');
            if (name === D.fleet_key) tr.className = 'total';
            cell(tr, name);
            for (const d of days) {
                const r = summaryRow(d, name);
                if (!r || r.revision_pct == null) {
                    cell(tr, '—', 'cell blank').title = name + ', ' + fmtDay(d) + ': no post';
                    continue;
                }
                const t = Math.max(-1, Math.min(1, r.revision_pct / SATURATE_AT));
                const td = cell(tr, fmtPct.format(r.revision_pct), 'cell');
                td.style.background = t < 0 ? mixColor(mid, lo, -t * 0.85) : mixColor(mid, hi, t * 0.85);
                td.style.color = Math.abs(t) > 0.55 ? '#ffffff' : '#1f2937';
                td.title = name + ', ' + fmtDay(d) + ': first ' + fmtVol(r.first) + ' → latest ' + fmtVol(r.latest) + ' ' + unitLabel() + ' (' + fmtVol(r.revision, true) + ')';
            }
            tb.appendChild(tr);
        }
        table.appendChild(tb);
    }

    // ---------- Trend chart ----------
    function renderChart() {
        const D = state.data, days = state.shownDays;
        const term = state.chartTerminal;
        const name = term === 'All' ? D.fleet_key : term;
        $('chartTitle').textContent = (term === 'All' ? 'Fleet' : term) + ' feedgas nominations by gas day, ' + unitLabel();

        const rows = days.map(d => summaryRow(d, name));
        const first = rows.map(r => r ? vol(r.first) : null);
        const latest = rows.map(r => r ? vol(r.latest) : null);
        const u = unit(), f = UNITS[u];
        const cLatest = cssVar('--lngnom-latest'), cFirst = cssVar('--lngnom-first');

        if (!state.chart) {
            state.chart = echarts.init($('chart'));
            window.addEventListener('resize', () => state.chart && state.chart.resize());
        }
        if (!rows.some(Boolean)) {
            state.chart.clear();
            state.chartData = null;
            $('chartNote').textContent = 'No postings for this terminal in the lookback.';
            return;
        }
        const lastIdx = days.length - 1;
        const axisFmt = v => u === 'bcfd' ? fmt2.format(v).replace(/\.?0+$/, '') : (Math.abs(v) >= 10000 ? fmtInt.format(v / 1000) + 'K' : fmtInt.format(v));

        const option = {
            animation: false,
            color: [cLatest, cFirst],
            grid: { left: 64, right: 24, top: 36, bottom: 36 },
            legend: { top: 0, left: 0, itemWidth: 18, itemHeight: 3, icon: 'rect', textStyle: { color: '#4b5563' } },
            tooltip: {
                trigger: 'axis',
                formatter: params => {
                    const i = params[0].dataIndex, r = rows[i];
                    const esc = s => String(s).replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));
                    let html = '<b>' + esc(fmtDayLong(days[i])) + (i === lastIdx ? ' (still posting)' : '') + '</b>';
                    if (!r) return html + '<br>No post';
                    html += '<br>' + params.map(p => p.marker + esc(p.seriesName) + ': <b>' + (p.value == null ? '—' : esc(f.plain.format(p.value) + ' ' + f.label)) + '</b>').join('<br>');
                    html += '<br>Revision: <b>' + esc(fmtVol(r.revision, true)) + (r.revision_pct == null ? '' : ' (' + esc(fmtPct.format(r.revision_pct)) + ')') + '</b>';
                    return html;
                }
            },
            xAxis: {
                type: 'category', data: days.map(fmtDay), boundaryGap: false,
                axisLine: { lineStyle: { color: '#9ca3af' } }, axisTick: { show: false }, axisLabel: { color: '#6b7280', hideOverlap: true }
            },
            yAxis: {
                type: 'value', scale: true,
                axisLabel: { color: '#6b7280', formatter: axisFmt }, splitLine: { lineStyle: { color: '#e5e7eb' } }
            },
            series: [
                {
                    name: 'Latest cycle', type: 'line', data: latest, symbol: 'circle', symbolSize: 5, showSymbol: false,
                    lineStyle: { width: 2 }, areaStyle: { opacity: 0.10 }, z: 3,
                    markPoint: latest[lastIdx] == null ? undefined : {
                        symbol: 'circle', symbolSize: 9, itemStyle: { color: cLatest, borderColor: '#fff', borderWidth: 2 },
                        data: [{ coord: [lastIdx, latest[lastIdx]] }],
                        label: { show: true, position: 'left', distance: 8, color: '#4b5563', fontWeight: 500, formatter: () => f.plain.format(latest[lastIdx]) }
                    }
                },
                {
                    name: 'First cycle (Timely)', type: 'line', data: first, symbol: 'circle', symbolSize: 5, showSymbol: false,
                    lineStyle: { width: 2 }, z: 2,
                    markPoint: first[lastIdx] == null ? undefined : {
                        symbol: 'circle', symbolSize: 9, itemStyle: { color: cFirst, borderColor: '#fff', borderWidth: 2 },
                        data: [{ coord: [lastIdx, first[lastIdx]] }], label: { show: false }
                    }
                }
            ]
        };
        state.chart.setOption(option, true);
        state.chartData = {
            name: term === 'All' ? 'Fleet' : term, unit: u, unitLabel: f.label,
            days: days.slice(), latest: latest, first: first
        };
        $('chartNote').textContent = days.length + ' gas days. The last point is the latest gas day\'s provisional read.';
    }

    // ---------- Copy to clipboard (tab-separated, pastes into a spreadsheet) ----------
    function copyToClipboard(text) {
        if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
        // Older browsers, or a page not served over https/localhost
        return new Promise((resolve, reject) => {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.cssText = 'position:fixed;left:-10000px;top:0;';
            document.body.appendChild(ta);
            ta.select();
            try { document.execCommand('copy') ? resolve() : reject(new Error('copy command was refused')); }
            catch (e) { reject(e); }
            finally { ta.remove(); }
        });
    }
    function copyLines(lines, what) {
        if (lines.length < 2) { alert('Nothing to copy.'); return; }
        copyToClipboard(lines.join('\n'))
            .then(() => { log(what + ' copied to clipboard (' + (lines.length - 1) + ' rows).'); alert('Copied ' + what.toLowerCase() + '.'); })
            .catch(err => { log('Copy failed: ' + err.message, 'error'); alert('Unable to copy ' + what.toLowerCase() + '.'); });
    }

    /** The daily tracker table as shown, header row included. */
    function copyTable() {
        const lines = [];
        for (const row of $('dashTable').rows) {
            if (row.querySelector('td.empty')) continue;
            lines.push([...row.cells].map(c => c.textContent.trim()).join('\t'));
        }
        copyLines(lines, 'Table data');
    }

    /** The two series in the trend chart, one row per gas day, in the display unit. */
    function copyChartData() {
        const c = state.chartData;
        if (!c) { alert('No chart data to copy.'); return; }
        const digits = { bcfd: 3, mdth: 1, dth: 0 }[c.unit];
        const num = v => v == null ? '' : v.toFixed(digits);
        const lines = [['Gas day', c.name + ' latest cycle (' + c.unitLabel + ')', c.name + ' first cycle (' + c.unitLabel + ')'].join('\t')];
        c.days.forEach((d, i) => lines.push([d, num(c.latest[i]), num(c.first[i])].join('\t')));
        copyLines(lines, 'Chart data');
    }

    // ---------- Intraday feed ----------
    function renderFeed() {
        const D = state.data, table = $('feedTable');
        table.textContent = '';
        const term = state.feedTerminal, day = state.feedDay;
        const inTerm = ld => { const m = state.meterByLd.get(ld); return m && (term === 'All' || m.terminal === term); };

        if (state.feedView === 'meters') {
            const rows = D.meter_daily.filter(r => r.gas_day === day && inTerm(r.ld));
            const missing = D.meters.filter(m => (term === 'All' || m.terminal === term) && !rows.some(r => r.ld === m.ld));
            $('feedCount').textContent = rows.length + ' meters posted, ' + missing.length + ' not yet';
            headerRow(table, [{ label: 'Terminal' }, { label: 'Pipeline' }, { label: 'Meter' }, { label: 'First (Dth)', n: 1 }, { label: 'First cycle' },
                { label: 'Latest (Dth)', n: 1 }, { label: 'Latest cycle' }, { label: 'Revision (Dth)', n: 1 }, { label: 'Posts', n: 1 }, { label: 'Last post (CT)' }]);
            const tb = document.createElement('tbody');
            for (const r of rows) {
                const tr = document.createElement('tr');
                cell(tr, r.terminal); cell(tr, r.pipe); cell(tr, r.meter, 'meter');
                cell(tr, fmtInt.format(r.first_qty), 'n'); cell(tr, r.first_cycle, 'cycle');
                cell(tr, fmtInt.format(r.latest_qty), 'n'); cell(tr, r.latest_cycle, 'cycle');
                cell(tr, fmtSignedInt.format(r.revision), 'n ' + signClass(r.revision));
                cell(tr, String(r.posts), 'n dim'); cell(tr, fmtPosted(r.latest_posted), 'dim');
                tb.appendChild(tr);
            }
            for (const m of missing) {
                const tr = document.createElement('tr');
                cell(tr, m.terminal, 'dim'); cell(tr, m.pipe, 'dim'); cell(tr, m.meter, 'meter dim');
                cell(tr, 'no post yet for this gas day', 'dim').colSpan = 7;
                tb.appendChild(tr);
            }
            table.appendChild(tb);
            return;
        }

        const rows = D.cycle_detail.filter(r => r.gas_day === day && inTerm(r.ld));
        $('feedCount').textContent = fmtInt.format(rows.length) + ' postings for gas day ' + fmtDay(day);
        headerRow(table, [{ label: 'Posted (CT)' }, { label: 'Terminal' }, { label: 'Pipeline' }, { label: 'Meter' }, { label: 'Cycle' },
            { label: 'Qty (Dth)', n: 1 }, { label: 'Δ vs prior post (Dth)', n: 1 }]);
        if (!rows.length) { emptyRow(table, 'No postings.', 7); return; }
        const tb = document.createElement('tbody');
        for (const r of rows) {
            const m = state.meterByLd.get(r.ld);
            const tr = document.createElement('tr');
            cell(tr, fmtPosted(r.posted)); cell(tr, m.terminal); cell(tr, m.pipe); cell(tr, m.meter, 'meter'); cell(tr, r.cycle, 'cycle');
            cell(tr, fmtInt.format(r.qty), 'n');
            cell(tr, r.change == null ? '' : fmtSignedInt.format(r.change), 'n ' + (r.change == null ? 'dim' : signClass(r.change)));
            tb.appendChild(tr);
        }
        table.appendChild(tb);
    }

    function renderFoot() {
        let text = 'Source: Entropic Analytics, scheduled quantities by cycle. Quantities are Dth (MMBtu); the cycle tables stay in Dth.';
        if (unit() === 'bcfd') text += ' Bcf/d here is Dth divided by a heat content of ' + heat() + ' Dth per Mcf, times 1,000,000; the heat content is an assumption, not Entropic data.';
        else if (unit() === 'mdth') text += ' MDth is thousand Dth.';
        $('foot').textContent = text;
    }

    // ---------- Wire up ----------
    function init() {
        const lb = String(prefs.get('lookback', ''));
        if ([...$('lookback').options].some(o => o.value === lb)) $('lookback').value = lb;
        const u = prefs.get('unit', null);
        if (u && UNITS[u]) $('unit').value = u;
        const h = prefs.get('heat', null);
        if (h) $('heat').value = String(h);
        $('heatField').style.display = unit() === 'bcfd' ? '' : 'none';

        document.body.classList.add('lngnom-page');
        $('logToggle').addEventListener('click', toggleLogDrawer);
        $('copyTableBtn').addEventListener('click', copyTable);
        $('copyChartData').addEventListener('click', copyChartData);
        log('System initialized.');

        $('refresh').addEventListener('click', () => load(true));
        $('lookback').addEventListener('change', () => {
            prefs.set('lookback', parseInt($('lookback').value, 10));
            setStatus('Lookback set to ' + $('lookback').value + ' gas days. Press Refresh to apply it.');
            log('Lookback set to ' + $('lookback').value + ' gas days. Press Refresh to apply it.');
        });
        $('unit').addEventListener('change', () => {
            prefs.set('unit', unit());
            log('Display unit: ' + unitLabel() + (unit() === 'bcfd' ? ' at ' + heat() + ' Dth per Mcf' : '') + ' (no refetch)');
            render();
        });
        $('heat').addEventListener('change', () => {
            prefs.set('heat', heat());
            log('Heat content set to ' + heat() + ' Dth per Mcf (no refetch)');
            render();
        });
        $('latestDay').addEventListener('change', e => {
            state.latestOverride = e.target.value; state.feedDay = null;
            render();
            if (state.data) { log('Latest gas day: ' + (e.target.value === 'auto' ? 'auto' : 'manual pick') + ' (no refetch)'); logSummary(); }
        });
        $('chartTerminal').addEventListener('change', e => { state.chartTerminal = e.target.value; renderChart(); });
        $('feedTerminal').addEventListener('change', e => { state.feedTerminal = e.target.value; renderFeed(); });
        $('feedDay').addEventListener('change', e => { state.feedDay = e.target.value; renderFeed(); });
        $('feedView').addEventListener('change', e => { state.feedView = e.target.value; renderFeed(); });

        // Opening the page does not call Entropic. It shows the data last
        // fetched in this browser, if any; only Refresh pulls new data.
        showSaved();
    }

    function showSaved() {
        const saved = savedData();
        if (!saved) {
            renderEmpty('No data yet. Press Refresh to pull nominations from Entropic.');
            setStatus('Press Refresh to pull the latest cycles.');
            log('No saved data in this browser. Press Refresh to pull nominations from Entropic.');
            return;
        }
        state.data = saved;
        state.meterByLd = new Map(saved.meters.map(m => [m.ld, m]));
        if ([...$('lookback').options].some(o => o.value === String(saved.lookback))) $('lookback').value = String(saved.lookback);
        render();
        const when = fmtPosted(saved.fetched_at) + ' CT (' + ageText(saved.fetched_at) + ')';
        setStatus('Showing data fetched ' + when + '. Press Refresh for the latest cycles.');
        log('Showing saved data fetched ' + when + ': ' + fmtInt.format(saved.postings) + ' postings, gas days ' +
            saved.start_gas_day + ' to ' + saved.end_gas_day + '. Nothing was requested from Entropic.');
        logSummary();
        log('Press Refresh for the latest cycles.');
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
