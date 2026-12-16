"""
Forward Spreads data routes.

The spread between two forward locations (Location 1 minus Location 2), two ways:

- curve:       the spread across contract months, as a snapshot on one or more
               trade dates (one line per trade date)
- by_contract: the spread for one contract month as it changes over trade dates

Fixed prices are used throughout. A spread of fixed prices equals the spread of
basis prices, since both locations' basis is quoted against the same Henry Hub
contract, so there is no price-type choice.

All of the data work is here; the page script only draws what this returns.
"""

from datetime import datetime, timedelta
from flask import Blueprint, render_template, request, jsonify
from auth import require_api_creds, require_api_creds_json, ngi_request
from data_routes.forward_prices import format_contract_month, format_trade_date_label
from data_routes.forward_spread_dashboard import fetch_historical_forward_data

forward_spreads_bp = Blueprint('forward_spreads', __name__)

# One color per trade date in curve mode (same palette as Forward Prices)
PALETTE = ['#2563eb', '#dc2626', '#16a34a', '#d97706', '#9333ea', '#0891b2', '#be123c']
SPREAD_COLOR = '#2563eb'
MAX_TRADE_DATES = len(PALETTE)
MAX_CONTRACTS = 6

# Locations offered first in the pickers, in this order, when the feed has them
FAVORITES = ['SLAHH', 'WTXWAHA', 'ETXHSHIP', 'ETXKATY', 'MCWCCITY', 'NEAALGCG',
             'RMTCHEY', 'CALSCG', 'CDNNOVA']

# Region for a location, by NGI point-code prefix. First match wins, so the
# more specific prefixes come first. Same grouping as the Forward Prices tool.
REGION_PREFIXES = [
    ('STX', 'South Texas'),
    ('ETXTGT', 'North Louisiana'),
    ('ETX', 'East Texas'),
    ('WTX', 'West Texas'),
    ('MCWNIAGR', 'Northeast / Appalachia'),
    ('MCW', 'Midwest / Midcontinent'),
    ('MWE', 'Midwest / Midcontinent'),
    ('MCT', 'Midwest / Midcontinent'),
    ('NLA', 'North Louisiana'),
    ('SLAFGTZ3', 'Southeast'),
    ('SLA', 'South Louisiana'),
    ('NEACOVE', 'Southeast'),
    ('NEATRANZ5', 'Southeast'),
    ('NEATZ5', 'Southeast'),
    ('NEA', 'Northeast / Appalachia'),
    ('ALA', 'Southeast'),
    ('FLA', 'Southeast'),
    ('SE', 'Southeast'),
    ('RMT', 'Rocky Mountains'),
    ('ARN', 'Arizona/Nevada'),
    ('CAL', 'California'),
    ('CDN', 'Canada'),
]

REGION_ORDER = [
    'South Texas', 'East Texas', 'West Texas', 'Midwest / Midcontinent',
    'North Louisiana', 'South Louisiana', 'Southeast', 'Northeast / Appalachia',
    'Rocky Mountains', 'Arizona/Nevada', 'California', 'Canada', 'Other',
]


@forward_spreads_bp.route('/forward-spreads')
@require_api_creds
def forward_spreads_page():
    """Render the Forward Spreads page."""
    return render_template('forward_spreads.html')


@forward_spreads_bp.route('/api/forward-spreads/setup')
@require_api_creds_json
def api_forward_spreads_setup():
    """
    What the page needs to fill its pickers, from the latest forward curve:
    locations grouped by region, the latest trade date, and the contract months
    currently quoted.
    """
    try:
        data = fetch_curve(None)
        feed = data.get('data') or {}
        if not feed:
            raise ValueError('The NGI forward datafeed returned no locations.')

        return jsonify({
            'success': True,
            'regions': group_locations(feed),
            'latest_trade_date': latest_trade_date(data),
            'contracts': [
                {'value': c, 'label': format_contract_month(c)}
                for c in quoted_contracts(feed)
            ],
            'max_trade_dates': MAX_TRADE_DATES,
        })
    except Exception as exc:
        return jsonify({'success': False, 'error': str(exc)}), 500


@forward_spreads_bp.route('/api/forward-spreads')
@require_api_creds_json
def api_forward_spreads():
    """
    Spread between two forward locations.

    Query params (both modes): mode, location1, location2
    - mode=curve:       trade_dates[] (one or more), months_forward (number or 'all')
    - mode=by_contract: contract (YYYY-MM-01), start_date, end_date. The chart
                        generator may send several as contracts[] instead
    """
    mode = request.args.get('mode', 'curve').lower()
    location1 = request.args.get('location1')
    location2 = request.args.get('location2')

    try:
        if not location1 or not location2:
            raise ValueError('Two locations are required.')
        if location1 == location2:
            raise ValueError('Pick two different locations; the spread of a location with itself is zero.')

        if mode == 'curve':
            trade_dates = request.args.getlist('trade_dates[]') or request.args.getlist('trade_dates')
            if not trade_dates:
                raise ValueError('At least one trade date is required.')
            if len(trade_dates) > MAX_TRADE_DATES:
                raise ValueError(f'Pick at most {MAX_TRADE_DATES} trade dates.')
            payload = build_curve_view(
                location1, location2, trade_dates,
                parse_months_forward(request.args.get('months_forward', '24')))

        elif mode == 'by_contract':
            contracts = request.args.getlist('contracts[]') or request.args.getlist('contracts')
            contract = request.args.get('contract')
            start_date = request.args.get('start_date')
            end_date = request.args.get('end_date')
            if not contract and not contracts:
                raise ValueError('A contract month is required.')
            if len(contracts) > MAX_CONTRACTS:
                raise ValueError(f'Pick at most {MAX_CONTRACTS} contract months.')
            if not start_date or not end_date:
                raise ValueError('A start date and an end date are required.')
            if start_date > end_date:
                start_date, end_date = end_date, start_date
            if len(contracts) > 1:
                payload = build_multi_contract_view(location1, location2, contracts, start_date, end_date)
            else:
                payload = build_by_contract_view(
                    location1, location2, contracts[0] if contracts else contract, start_date, end_date)

        else:
            return jsonify({'error': f'Unknown mode: {mode}'}), 400

        return jsonify(payload)

    except ValueError as err:
        return jsonify({'error': str(err)}), 400
    except Exception as exc:
        return jsonify({'error': str(exc)}), 500


# ============================================================================
# Fetching
# ============================================================================

def fetch_curve(trade_date):
    """
    The forward curve for every location on one trade date (latest if None).

    Returns the NGI response: {"meta": {"trade_date", "issue_date"},
    "data": {code: {"Location", "Contracts", "Fixed Prices", "Basis Prices"}}}
    """
    params = {'trade_date': trade_date} if trade_date else {}
    return ngi_request('forwardDatafeed.json', params=params)


def latest_trade_date(data):
    """Trade date of a curve response. The issue date is the day after it."""
    meta = data.get('meta') or {}
    if meta.get('trade_date'):
        return meta['trade_date']
    if meta.get('issue_date'):
        issued = datetime.strptime(meta['issue_date'], '%Y-%m-%d')
        return (issued - timedelta(days=1)).strftime('%Y-%m-%d')
    return None


# ============================================================================
# Setup helpers
# ============================================================================

def region_for_code(code):
    for prefix, region in REGION_PREFIXES:
        if code.startswith(prefix):
            return region
    return 'Other'


def group_locations(feed):
    """
    Locations in the feed as an ordered list of
    {'region': ..., 'locations': [{'code', 'name'}, ...]}, Favorites first.
    """
    names = {code: (loc.get('Location') or code) for code, loc in feed.items()}

    groups = {}
    for code, name in names.items():
        groups.setdefault(region_for_code(code), []).append({'code': code, 'name': name})
    for locations in groups.values():
        locations.sort(key=lambda loc: loc['name'])

    regions = []
    favorites = [{'code': c, 'name': names[c]} for c in FAVORITES if c in names]
    if favorites:
        regions.append({'region': 'Favorites', 'locations': favorites})
    ordered = [r for r in REGION_ORDER if r in groups] + sorted(r for r in groups if r not in REGION_ORDER)
    regions.extend({'region': r, 'locations': groups[r]} for r in ordered)
    return regions


def quoted_contracts(feed):
    """Contract months in the feed, sorted. Henry Hub's list if it is there, else every location's."""
    henry = (feed.get('SLAHH') or {}).get('Contracts')
    if henry:
        return sorted(henry)
    contracts = set()
    for loc in feed.values():
        contracts.update(loc.get('Contracts') or [])
    return sorted(contracts)


def parse_months_forward(raw):
    """'24' -> 24, 'all' -> None (no limit)."""
    if raw is None or str(raw).lower() == 'all':
        return None
    try:
        months = int(raw)
    except (TypeError, ValueError):
        raise ValueError('months_forward must be a number or "all".')
    if months < 1:
        raise ValueError('months_forward must be at least 1.')
    return months


# ============================================================================
# Views
# ============================================================================

def line_series(name, data, color, width=2):
    return {
        'name': name,
        'type': 'line',
        'data': data,
        'color': color,
        'itemStyle': {'color': color},
        'lineStyle': {'width': width, 'color': color},
        'symbol': 'none',
        'showSymbol': False,
    }


def spread_stats(values):
    """Latest, average, low and high of a list of spreads (None entries ignored)."""
    present = [v for v in values if v is not None]
    if not present:
        return None
    return {
        'latest': present[-1],
        'average': sum(present) / len(present),
        'low': min(present),
        'high': max(present),
        'count': len(present),
    }


def curve_for_date(location1, location2, trade_date, months_forward):
    """
    One trade date's curves for both locations and their spread.

    Returns None if either location has no curve that day, else
    {'requested', 'trade_date', 'name1', 'name2', 'prices1', 'prices2', 'spreads'}, the last
    three being dicts of contract -> value over the contracts both locations
    quote, limited to the first `months_forward` contracts of Location 1's curve.
    """
    data = fetch_curve(trade_date)
    feed = data.get('data') or {}
    loc1 = feed.get(location1) or {}
    loc2 = feed.get(location2) or {}
    if not loc1 or not loc2:
        return None

    contracts1 = loc1.get('Contracts') or []
    if months_forward:
        contracts1 = contracts1[:months_forward]
    lookup1 = dict(zip(loc1.get('Contracts') or [], loc1.get('Fixed Prices') or []))
    lookup2 = dict(zip(loc2.get('Contracts') or [], loc2.get('Fixed Prices') or []))

    prices1, prices2, spreads = {}, {}, {}
    for contract in contracts1:
        p1, p2 = lookup1.get(contract), lookup2.get(contract)
        if p1 is None or p2 is None:
            continue
        prices1[contract] = p1
        prices2[contract] = p2
        spreads[contract] = round(p1 - p2, 4)

    if not spreads:
        return None

    return {
        'requested': trade_date,
        'trade_date': latest_trade_date(data) or trade_date,
        'name1': loc1.get('Location', location1),
        'name2': loc2.get('Location', location2),
        'prices1': prices1,
        'prices2': prices2,
        'spreads': spreads,
    }


def build_curve_view(location1, location2, trade_dates, months_forward):
    """
    Spread across contract months, one line per trade date.

    X-axis is contract month. Trade dates are drawn newest first. A date NGI has
    no curve for is skipped and reported in metadata.warning.
    """
    curves = []
    failed = []
    seen = set()

    for requested in sorted(set(trade_dates), reverse=True):
        try:
            curve = curve_for_date(location1, location2, requested, months_forward)
        except Exception:
            curve = None
        if curve is None:
            failed.append(requested)
            continue
        if curve['trade_date'] in seen:
            # Two requested dates resolved to the same trade date
            continue
        seen.add(curve['trade_date'])
        curves.append(curve)

    if not curves:
        raise ValueError(
            'No forward curve with both locations is available for '
            + ', '.join(sorted(failed)) + '. Forward prices are published on business days.')

    curves.sort(key=lambda c: c['trade_date'], reverse=True)
    name1, name2 = curves[0]['name1'], curves[0]['name2']

    contracts = sorted(set().union(*(c['spreads'].keys() for c in curves)))
    labels = [format_trade_date_label(c['trade_date']) for c in curves]

    series = [
        line_series(labels[i], [c['spreads'].get(k) for k in contracts],
                    PALETTE[i % len(PALETTE)], width=3 if i == 0 else 2)
        for i, c in enumerate(curves)
    ]

    if len(curves) == 1:
        # One snapshot: show both legs next to the spread
        only = curves[0]
        table_columns = ['Contract Month', name1, name2, 'Spread']
        table_rows = [
            [format_contract_month(k), only['prices1'].get(k), only['prices2'].get(k), only['spreads'].get(k)]
            for k in contracts
        ]
    else:
        table_columns = ['Contract Month'] + [f'{label} Spread' for label in labels]
        table_rows = [
            [format_contract_month(k)] + [c['spreads'].get(k) for c in curves]
            for k in contracts
        ]

    metadata = {
        'mode': 'curve',
        'location1_name': name1,
        'location2_name': name2,
        'trade_dates': [c['trade_date'] for c in curves],
        # The date the user asked for, per series (the chart generator matches
        # its per-date color and line style on this)
        'requested_dates': [c['requested'] for c in curves],
        'trade_date_labels': labels,
        'months_forward': months_forward,
        'stats': spread_stats([curves[0]['spreads'].get(k) for k in contracts]),
        'stats_label': labels[0],
    }
    if failed:
        metadata['warning'] = (
            f"No curve for {len(failed)} date(s): {', '.join(sorted(failed))}. "
            'Forward prices are published on business days.')

    return {
        'dates': [format_contract_month(k) for k in contracts],
        'series': series,
        'table_columns': table_columns,
        'table_rows': table_rows,
        'metadata': metadata,
    }


def build_by_contract_view(location1, location2, contract, start_date, end_date):
    """
    Spread for one contract month over a range of trade dates.

    X-axis is trade date; one line, the spread. The table carries both legs.
    """
    hist1 = fetch_historical_forward_data(location1, contract, start_date, end_date)
    hist2 = fetch_historical_forward_data(location2, contract, start_date, end_date)
    contract_label = format_contract_month(contract)

    missing = [h['location_name'] for h in (hist1, hist2) if not h['dates']]
    if missing:
        raise ValueError(
            f"No {contract_label} forward prices for {' or '.join(missing)} between "
            f'{start_date} and {end_date}. The contract may not have been quoted in that range.')

    prices1 = dict(zip(hist1['dates'], hist1['prices']))
    prices2 = dict(zip(hist2['dates'], hist2['prices']))
    dates = sorted(d for d in set(prices1) & set(prices2)
                   if prices1[d] is not None and prices2[d] is not None)
    if not dates:
        raise ValueError(
            f'The two locations have no trade dates in common for {contract_label} '
            f'between {start_date} and {end_date}.')

    spreads = [round(prices1[d] - prices2[d], 4) for d in dates]
    name1, name2 = hist1['location_name'], hist2['location_name']

    return {
        'dates': [format_trade_date_label(d) for d in dates],
        'iso_dates': dates,
        'series': [line_series(f'{name1} - {name2}', spreads, SPREAD_COLOR, width=3)],
        'table_columns': ['Trade Date', name1, name2, 'Spread'],
        'table_rows': [[d, prices1[d], prices2[d], spreads[i]] for i, d in enumerate(dates)],
        'metadata': {
            'mode': 'by_contract',
            'location1_name': name1,
            'location2_name': name2,
            'contract_month': contract_label,
            'contracts': [contract],
            'contract_months': [contract_label],
            'start_date': dates[0],
            'end_date': dates[-1],
            'stats': spread_stats(spreads),
            'stats_label': f'{len(dates)} trade dates',
        },
    }


def build_multi_contract_view(location1, location2, contracts, start_date, end_date):
    """
    Spread for several contract months over a range of trade dates.

    X-axis is trade date; one line per contract month, in the order asked for.
    A contract with no prices in the range is left out and named in
    metadata.warning. Trade dates are the union across contracts, so a line
    has a gap (None) on a date its contract was not quoted.
    """
    seen, wanted = set(), []
    for contract in contracts:
        if contract not in seen:
            seen.add(contract)
            wanted.append(contract)

    views, skipped = [], []
    for contract in wanted:
        try:
            views.append(build_by_contract_view(location1, location2, contract, start_date, end_date))
        except ValueError:
            skipped.append(format_contract_month(contract))
    if not views:
        raise ValueError(
            f'No forward prices for those contract months between {start_date} and {end_date}.')

    dates = sorted(set().union(*(v['iso_dates'] for v in views)))
    series, labels, kept, columns = [], [], [], ['Trade Date']
    for i, view in enumerate(views):
        by_date = dict(zip(view['iso_dates'], view['series'][0]['data']))
        label = view['metadata']['contract_month']
        labels.append(label)
        kept.append(view['metadata']['contracts'][0])
        columns.append(f'{label} Spread')
        series.append(line_series(label, [by_date.get(d) for d in dates], PALETTE[i % len(PALETTE)]))

    first = views[0]['metadata']
    metadata = {
        'mode': 'by_contract',
        'location1_name': first['location1_name'],
        'location2_name': first['location2_name'],
        'contract_month': ', '.join(labels),
        'contracts': kept,
        'contract_months': labels,
        'start_date': dates[0],
        'end_date': dates[-1],
        'stats': first['stats'],
        'stats_label': f"{labels[0]}, {first['stats_label']}",
    }
    if skipped:
        metadata['warning'] = 'No prices in this range for ' + ', '.join(skipped) + '.'

    return {
        'dates': [format_trade_date_label(d) for d in dates],
        'iso_dates': dates,
        'series': series,
        'table_columns': columns,
        'table_rows': [[d] + [s['data'][i] for s in series] for i, d in enumerate(dates)],
        'metadata': metadata,
    }
