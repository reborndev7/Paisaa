import logging
import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(dotenv_path=Path(__file__).parent.parent / '.env')

logging.getLogger('yfinance').setLevel(logging.CRITICAL)

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded
from starlette.middleware.base import BaseHTTPMiddleware

from routers import investments, ai, analytics


# ── Internal-token gate ────────────────────────────────────────────────────
# The Python backend is meant to be reached only by the BFF, never by the
# public internet directly. When INTERNAL_API_TOKEN is set, every request
# (other than /health) must carry the matching X-Internal-Token header.
INTERNAL_TOKEN = os.getenv('INTERNAL_API_TOKEN', '').strip()

if not INTERNAL_TOKEN:
    import warnings
    warnings.warn(
        '\n\n⚠️  INTERNAL_API_TOKEN is not set. The Python backend will accept requests '
        'from ANY caller that can reach its port. Set this in production.\n',
        stacklevel=1,
    )


class InternalTokenMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        # Always allow the health probe — Railway etc. ping it without auth.
        if request.url.path in ('/health', '/'):
            return await call_next(request)
        if INTERNAL_TOKEN:
            provided = request.headers.get('x-internal-token', '')
            if provided != INTERNAL_TOKEN:
                # NOTE: must return a Response here, not raise HTTPException.
                # Exceptions raised inside BaseHTTPMiddleware are not caught by
                # FastAPI's exception handlers and crash the ASGI app instead.
                return JSONResponse(
                    status_code=401,
                    content={'detail': 'Invalid internal token'},
                )
        return await call_next(request)


limiter = Limiter(key_func=get_remote_address)
app = FastAPI(docs_url=None, redoc_url=None)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# CORS — restrict to the BFF's origin. Comma-separated env list, defaults to
# localhost:3001 so dev works out of the box.
_origins = [o.strip() for o in os.getenv('BFF_ORIGINS', 'http://localhost:3001,http://127.0.0.1:3001').split(',') if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins,
    allow_methods=['GET', 'POST'],
    allow_headers=['Content-Type', 'X-Internal-Token'],
)
app.add_middleware(InternalTokenMiddleware)

app.include_router(investments.router)
app.include_router(ai.router)
app.include_router(analytics.router)


@app.get('/health')
async def health():
    return {'ok': True}
