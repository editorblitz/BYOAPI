"""
Pipeline flow data from Entropic Analytics.

The shared layer every flow tool builds on:
    client.py       - one function per Entropic endpoint, with caching and concurrency
    catalog.py      - named groups of meters
    units.py        - unit handling and conversion
    nominations.py  - cycle logic: first cycle, latest cycle, revisions

Nothing here knows about Flask. Functions that fetch take a `fetch` callable,
which a route gets from auth.entropic_fetcher(); that keeps the token out of
this package and lets the fetching run in worker threads.
"""
