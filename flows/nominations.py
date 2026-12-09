"""
Nomination cycle logic: from every posted cycle to first-versus-latest tables.

Pure functions, no network. Input rows are as returned by
flows.client.get_flows_by_cycle; quantities are Dth throughout.

Definitions:
    latest cycle - the most recently posted cycle for a meter and gas day
    first cycle  - the Timely cycle where a meter posts standard cycles and has
                   one for that day; otherwise the earliest post of the gas day
    revision     - latest minus first, for the same gas day
    D/D change   - latest minus the previous gas day's latest
"""

from datetime import datetime, timezone

TIMELY_CYCLE = 1          # Entropic cycle id of the NAESB Timely cycle
FLEET = 'Fleet total'

_EARLIEST = datetime.min.replace(tzinfo=timezone.utc)


def _posted_time(iso):
    """Parse a posted_at timestamp for ordering. Posts without one sort first."""
    if not iso:
        return _EARLIEST
    try:
        t = datetime.fromisoformat(iso.replace('Z', '+00:00'))
    except ValueError:
        return _EARLIEST
    return t if t.tzinfo else t.replace(tzinfo=timezone.utc)


def _ratio(change, base):
    """change / base as a fraction, or None when the base is zero or missing."""
    if change is None or not base:
        return None
    return change / base


def _cycle_name(cycle_names, cycle_id):
    info = cycle_names.get(cycle_id)
    if isinstance(info, dict):
        return info.get('name') or str(cycle_id)
    return info or str(cycle_id)


def build_model(rows, meters, terminals, cycle_names):
    """
    Build the nominations tables.

    Args:
        rows: posted cycles, each {ld, gas_day, cycle, posted_at, qty}
        meters: catalog entries, each {ld, pipe, meter, terminal, cycle_type}
        terminals: terminal names in display order
        cycle_names: {cycle id: name} or {cycle id: {'name': ...}}

    Returns a dict:
        gas_days      - every gas day with at least one post, ascending
        summary       - {gas_day: {name: row}} for each terminal that has posted
                        that day, plus FLEET. A row holds first, latest, revision,
                        revision_pct, meters (reporting), meters_expected,
                        last_posted, and against the previous gas day in gas_days:
                        prior_day, prior_latest, dd, dd_pct (None where that
                        terminal had no post on the prior day). The FLEET row adds
                        first_cycle_signal (first minus prior latest).
        meter_daily   - one row per meter and gas day, in catalog order
        cycle_detail  - every post, newest first, with its change from the same
                        meter's previous post for that gas day

    Terminal and fleet figures sum only the meters that have posted for the day.
    """
    meter_by_ld = {m['ld']: m for m in meters}
    meter_order = {m['ld']: i for i, m in enumerate(meters)}
    expected = {t: sum(1 for m in meters if m['terminal'] == t) for t in terminals}

    # Group posts by meter and gas day
    groups = {}
    for r in rows:
        if r['ld'] not in meter_by_ld or r.get('qty') is None:
            continue
        groups.setdefault((r['ld'], r['gas_day']), []).append(r)

    meter_daily, cycle_detail = [], []
    for (ld, gas_day), posts in groups.items():
        posts.sort(key=lambda r: (_posted_time(r.get('posted_at')), r['cycle']))
        m = meter_by_ld[ld]
        timely = next((r for r in posts if r['cycle'] == TIMELY_CYCLE), None)
        first = timely if (m['cycle_type'] == 'standard' and timely) else posts[0]
        latest = posts[-1]
        meter_daily.append({
            'ld': ld, 'pipe': m['pipe'], 'meter': m['meter'], 'terminal': m['terminal'],
            'cycle_type': m['cycle_type'], 'gas_day': gas_day,
            'first_qty': first['qty'], 'first_cycle': _cycle_name(cycle_names, first['cycle']),
            'first_posted': first.get('posted_at'),
            'latest_qty': latest['qty'], 'latest_cycle': _cycle_name(cycle_names, latest['cycle']),
            'latest_posted': latest.get('posted_at'),
            'revision': latest['qty'] - first['qty'],
            'posts': len(posts),
        })
        previous = None
        for r in posts:
            cycle_detail.append({
                'ld': ld, 'pipe': m['pipe'], 'meter': m['meter'], 'terminal': m['terminal'],
                'gas_day': gas_day, 'cycle': _cycle_name(cycle_names, r['cycle']),
                'posted': r.get('posted_at'), 'qty': r['qty'],
                'change': None if previous is None else r['qty'] - previous,
            })
            previous = r['qty']

    meter_daily.sort(key=lambda d: (d['gas_day'], meter_order[d['ld']]))
    cycle_detail.sort(key=lambda d: _posted_time(d['posted']), reverse=True)

    # Roll meters up to terminals, and terminals up to the fleet, per gas day
    totals = {}
    for d in meter_daily:
        day = totals.setdefault(d['gas_day'], {})
        for name in (d['terminal'], FLEET):
            agg = day.setdefault(name, {'first': 0, 'latest': 0, 'meters': 0, 'last_posted': None})
            agg['first'] += d['first_qty']
            agg['latest'] += d['latest_qty']
            agg['meters'] += 1
            if d['latest_posted'] and (agg['last_posted'] is None or
                                       _posted_time(d['latest_posted']) > _posted_time(agg['last_posted'])):
                agg['last_posted'] = d['latest_posted']

    gas_days = sorted(totals)
    summary = {}
    for i, gas_day in enumerate(gas_days):
        prior_day = gas_days[i - 1] if i > 0 else None
        summary[gas_day] = {}
        for name in list(terminals) + [FLEET]:
            agg = totals[gas_day].get(name)
            if not agg:
                continue
            prior = totals[prior_day].get(name) if prior_day else None
            revision = agg['latest'] - agg['first']
            dd = agg['latest'] - prior['latest'] if prior else None
            row = {
                'first': agg['first'], 'latest': agg['latest'],
                'revision': revision, 'revision_pct': _ratio(revision, agg['first']),
                'meters': agg['meters'],
                'meters_expected': len(meters) if name == FLEET else expected[name],
                'last_posted': agg['last_posted'],
                'prior_day': prior_day,
                'prior_latest': prior['latest'] if prior else None,
                'dd': dd, 'dd_pct': _ratio(dd, prior['latest']) if prior else None,
            }
            if name == FLEET:
                row['first_cycle_signal'] = agg['first'] - prior['latest'] if prior else None
            summary[gas_day][name] = row

    return {
        'gas_days': gas_days,
        'summary': summary,
        'meter_daily': meter_daily,
        'cycle_detail': cycle_detail,
    }
