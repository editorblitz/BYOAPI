"""
Entropic Analytics API client.

Knows how to talk HTTP to Entropic and nothing about sessions or Flask: every
function takes the API token as an argument. The session-aware wrapper that
tools should call is `entropic_request()` in auth.py.

API reference: ENTROPIC_API.md in the repo root.
"""

import os
from urllib.parse import urlsplit

import requests

ENTROPIC_API_BASE = os.environ.get('ENTROPIC_API_BASE', 'https://entropicanalytics.com/v0').rstrip('/')

# Safety stop for cursor paging: with the default page size this is far more
# rows than any tool should pull in one go.
MAX_PAGES = 200
DEFAULT_PAGE_SIZE = 1000
TIMEOUT_SECONDS = 30


class EntropicError(Exception):
    """An Entropic API call failed. `status` is the HTTP status, or None if no answer came back."""

    def __init__(self, message, status=None):
        super().__init__(message)
        self.status = status


class EntropicAuthError(EntropicError):
    """Entropic did not accept the token (HTTP 401, or 403 saying the token is invalid)."""


class EntropicPermissionError(EntropicError):
    """
    The token is not allowed to use this route (HTTP 403).
    Keys differ in what they can reach, so this does not mean the token is bad.
    """


def _headers(token: str) -> dict:
    return {'Authorization': f'Token {token}', 'Accept': 'application/json'}


def _url(path: str) -> str:
    return f"{ENTROPIC_API_BASE}/{path.lstrip('/')}"


def _same_host_as_base(url: str) -> bool:
    """True if `url` points at the Entropic host over https. Guards the token when following `next` links."""
    base, target = urlsplit(ENTROPIC_API_BASE), urlsplit(url)
    return target.scheme == base.scheme and target.netloc == base.netloc


def _is_bad_token(response) -> bool:
    """
    Tell a bad token from a route the key may not use. Entropic answers 403 for
    both on its data routes (observed 2026-12-09), with the reason in `detail`:
    "Invalid token." or "Authentication credentials were not provided." for the
    former, a permission message for the latter.
    """
    try:
        detail = str(response.json().get('detail', '')).lower()
    except (ValueError, AttributeError):
        return False
    return 'invalid token' in detail or 'credentials were not provided' in detail


def _get(token: str, url: str, params: dict = None):
    """GET one URL and return parsed JSON, raising EntropicError subclasses on failure."""
    try:
        response = requests.get(url, headers=_headers(token), params=params, timeout=TIMEOUT_SECONDS)
    except requests.RequestException as e:
        # Deliberately not echoing the exception text: it can include the request URL
        raise EntropicError(f"Could not reach Entropic ({type(e).__name__})")

    route = urlsplit(response.url).path
    if response.status_code == 401 or (response.status_code == 403 and _is_bad_token(response)):
        raise EntropicAuthError("Entropic did not accept the API token", status=response.status_code)
    if response.status_code == 403:
        raise EntropicPermissionError(f"This Entropic token does not have access to {route}", status=403)
    if not response.ok:
        raise EntropicError(f"Entropic returned HTTP {response.status_code} for {route}", status=response.status_code)

    try:
        return response.json()
    except ValueError:
        raise EntropicError(f"Entropic returned a non-JSON response for {route}", status=response.status_code)


def get(token: str, path: str, params: dict = None):
    """GET a single Entropic route (one page, or an unpaged list) and return the parsed JSON."""
    return _get(token, _url(path), params)


def get_all(token: str, path: str, params: dict = None, max_pages: int = MAX_PAGES) -> list:
    """
    GET every row of a paged Entropic list route.

    Entropic pages by cursor: each page carries `results` and a `next` URL,
    which is followed until it is null. Returns the combined `results`.
    """
    params = dict(params or {})
    params.setdefault('limit', DEFAULT_PAGE_SIZE)

    rows = []
    url, query = _url(path), params
    for _ in range(max_pages):
        page = _get(token, url, query)
        if isinstance(page, list):          # an unpaged route
            return page
        rows.extend(page.get('results') or [])
        url, query = page.get('next'), None  # `next` already carries the query string
        if not url:
            return rows
        if not _same_host_as_base(url):
            raise EntropicError("Entropic returned a paging link to an unexpected address")
    raise EntropicError(f"Entropic result for {path} exceeded {max_pages} pages; narrow the request")


def check_token(token: str) -> str:
    """
    Test a token with one small request.

    Returns 'ok', 'rejected' (Entropic answered and refused it) or
    'unreachable' (no usable answer, so nothing is known about the token).
    The cycles lookup is used because every key can read it.
    """
    try:
        get(token, 'pipelines/cycles/', {'limit': 1})
    except (EntropicAuthError, EntropicPermissionError):
        return 'rejected'
    except EntropicError:
        return 'unreachable'
    return 'ok'
