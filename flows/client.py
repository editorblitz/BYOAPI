"""
Entropic flow endpoints as plain functions.

Every function takes `fetch` first: the callable from auth.entropic_fetcher(),
`fetch(path, params=None, all_pages=False)`. It is bound to one user's token
and is safe to call from worker threads. `fetch.cache_key` identifies that
user without revealing the token.

Results are cached in memory for a short time, per user, because Entropic
accounts do not all have access to the same data. The cache lives in the
server process: it is lost on restart and is not shared between processes.
"""

import threading
import time
from concurrent.futures import ThreadPoolExecutor

# Seconds a cached result stays fresh
FLOW_TTL = 120            # nominations move through the day
LOOKUP_TTL = 6 * 60 * 60  # cycle names and other reference tables rarely change

# Parallel requests per multi-meter pull
MAX_WORKERS = 4

_CACHE_MAX_ENTRIES = 512
_cache = {}
_cache_lock = threading.Lock()


def _cached(fetch, key, ttl, produce, fresh=False, info=None):
    """
    Return produce() for this user and key, reusing a result newer than ttl unless fresh is set.
    If `info` (a dict) is given, info['cached'] is set to whether the cache answered.
    """
    full_key = (getattr(fetch, 'cache_key', None), key)
    now = time.time()
    if info is not None:
        info['cached'] = False
    if not fresh and full_key[0] is not None:
        with _cache_lock:
            hit = _cache.get(full_key)
            if hit and hit[0] > now:
                if info is not None:
                    info['cached'] = True
                return hit[1]
    value = produce()
    if full_key[0] is not None:
        with _cache_lock:
            if len(_cache) >= _CACHE_MAX_ENTRIES:
                for k in [k for k, (expires, _) in _cache.items() if expires <= now]:
                    del _cache[k]
                while len(_cache) >= _CACHE_MAX_ENTRIES:
                    del _cache[min(_cache, key=lambda k: _cache[k][0])]
            _cache[full_key] = (now + ttl, value)
    return value


def clear_cache():
    """Drop every cached result (used by tests)."""
    with _cache_lock:
        _cache.clear()


def get_cycles(fetch, fresh=False) -> dict:
    """
    Nomination cycles as {id: {'name': str, 'is_standard': bool}}.
    Five are the standard NAESB cycles; the rest are pipeline-specific.
    """
    def produce():
        rows = fetch('pipelines/cycles/', {'limit': 1000}, all_pages=True)
        return {r['id']: {'name': r['name'], 'is_standard': bool(r.get('is_standard'))} for r in rows}
    return _cached(fetch, ('cycles',), LOOKUP_TTL, produce, fresh)


def get_flows_by_cycle(fetch, location_direction: int, start_gas_day: str, end_gas_day: str,
                       fresh=False, info=None) -> list:
    """
    Every posted cycle for one meter over a gas-day range (dates as YYYY-MM-DD, inclusive).
    `info`, if given, is a dict that receives 'cached': whether the cache answered.

    Returns rows trimmed to the fields tools use:
        ld, gas_day, cycle (id), posted_at (ISO string or None), qty (Dth or None),
        operating_capacity, design_capacity, original_unit
    """
    def produce():
        rows = fetch('flows-by-cycle/', {
            'location_direction': location_direction,
            'start_gas_day': start_gas_day,
            'end_gas_day': end_gas_day,
            'limit': 1000,
        }, all_pages=True)
        return [{
            'ld': location_direction,
            'gas_day': r['gas_day'],
            'cycle': r['cycle'],
            'posted_at': r.get('posted_at'),
            'qty': r.get('total_scheduled_quantity'),
            'operating_capacity': r.get('operating_capacity'),
            'design_capacity': r.get('design_capacity'),
            'original_unit': r.get('original_unit'),
        } for r in rows]
    key = ('flows-by-cycle', location_direction, start_gas_day, end_gas_day)
    return _cached(fetch, key, FLOW_TTL, produce, fresh, info)


def get_flows_by_cycle_many(fetch, location_directions, start_gas_day: str, end_gas_day: str,
                            fresh=False, stats=None) -> list:
    """
    get_flows_by_cycle for several meters at once, fetched in parallel.
    Returns one combined list. If any meter fails, the error is raised.

    `stats`, if given, is a list that receives one dict per meter, in the order
    asked for: {'ld', 'rows', 'seconds', 'cached'}. Tools show this to the user
    as a record of what was downloaded.
    """
    lds = list(location_directions)
    if not lds:
        return []

    def one(ld):
        info = {}
        started = time.time()
        rows = get_flows_by_cycle(fetch, ld, start_gas_day, end_gas_day, fresh, info)
        return rows, {'ld': ld, 'rows': len(rows), 'seconds': round(time.time() - started, 2),
                      'cached': info.get('cached', False)}

    with ThreadPoolExecutor(max_workers=min(MAX_WORKERS, len(lds))) as pool:
        results = list(pool.map(one, lds))
    if stats is not None:
        stats.extend(meter_stats for _, meter_stats in results)
    return [row for rows, _ in results for row in rows]
