"""
LNG Nominations Tracker data routes.
First-cycle and latest-cycle scheduled quantities at the feedgas meters behind
US LNG export terminals, from Entropic Analytics.
"""

import time
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from flask import Blueprint, render_template, request, jsonify

from auth import require_entropic_page, require_entropic_json, entropic_fetcher
from providers.entropic import EntropicError, EntropicAuthError, EntropicPermissionError
from flows import client, nominations, units
from flows.catalog import LNG_FEEDGAS_METERS, LNG_TERMINALS

lng_nominations_bp = Blueprint('lng_nominations', __name__)

LOOKBACK_CHOICES = (7, 14, 30, 60)
DEFAULT_LOOKBACK = 30

# Gas days are reckoned in Central time. Windows has no system time zone
# database, so this relies on the tzdata package (in requirements.txt).
GAS_DAY_TZ = ZoneInfo('America/Chicago')


@lng_nominations_bp.route('/lng-nominations')
@require_entropic_page
def lng_nominations_page():
    """Render the LNG Nominations Tracker page."""
    return render_template(
        'lng_nominations.html',
        lookback_choices=LOOKBACK_CHOICES,
        default_lookback=DEFAULT_LOOKBACK,
        default_heat_content=units.DEFAULT_HEAT_CONTENT,
    )


@lng_nominations_bp.route('/api/lng-nominations')
@require_entropic_json
def api_lng_nominations():
    """
    Nominations by cycle for the LNG feedgas meters.

    Query params:
        lookback: gas days back from today (7, 14, 30 or 60; default 30)
        refresh:  '1' to bypass the short server-side cache

    Quantities in the response are Dth. The range runs through tomorrow so
    tomorrow's Timely cycle is included once it posts.
    """
    try:
        lookback = int(request.args.get('lookback', DEFAULT_LOOKBACK))
    except ValueError:
        lookback = None
    if lookback not in LOOKBACK_CHOICES:
        return jsonify({'success': False, 'error': f'lookback must be one of {list(LOOKBACK_CHOICES)}'}), 400
    fresh = request.args.get('refresh') == '1'

    today = datetime.now(GAS_DAY_TZ).date()
    start = (today - timedelta(days=lookback)).isoformat()
    end = (today + timedelta(days=1)).isoformat()

    started = time.time()
    fetch_log = []   # one entry per meter: what was downloaded, for the page's log
    try:
        fetch = entropic_fetcher()
        cycles = client.get_cycles(fetch)
        rows = client.get_flows_by_cycle_many(
            fetch, [m['ld'] for m in LNG_FEEDGAS_METERS], start, end, fresh=fresh, stats=fetch_log)
    except EntropicAuthError:
        return jsonify({
            'success': False,
            'error': 'Entropic did not accept your token. Reconnect it on the Connections page.',
            'entropic_required': True,
        }), 401
    except EntropicPermissionError as e:
        return jsonify({'success': False, 'error': str(e)}), 403
    except EntropicError as e:
        return jsonify({'success': False, 'error': str(e)}), 502

    model = nominations.build_model(rows, LNG_FEEDGAS_METERS, LNG_TERMINALS, cycles)

    # The page labels posts from the meter list, so the long detail table
    # does not need to repeat the names on every row
    cycle_detail = [{
        'ld': d['ld'], 'gas_day': d['gas_day'], 'cycle': d['cycle'],
        'posted': d['posted'], 'qty': d['qty'], 'change': d['change'],
    } for d in model['cycle_detail']]

    return jsonify({
        'success': True,
        'unit': units.BASE_UNIT,
        'heat_content_default': units.DEFAULT_HEAT_CONTENT,
        'today': today.isoformat(),
        'start_gas_day': start,
        'end_gas_day': end,
        'lookback': lookback,
        'fetched_at': datetime.now(timezone.utc).isoformat(),
        'fetch_seconds': round(time.time() - started, 2),
        'fetch_log': fetch_log,
        'fleet_key': nominations.FLEET,
        'terminals': LNG_TERMINALS,
        'meters': LNG_FEEDGAS_METERS,
        'gas_days': model['gas_days'],
        'summary': model['summary'],
        'meter_daily': model['meter_daily'],
        'cycle_detail': cycle_detail,
        'postings': len(cycle_detail),
    })
