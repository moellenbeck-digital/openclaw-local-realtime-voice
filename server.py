"""Loopback-only test harness. No Gateway credentials or agent access."""

import asyncio
import json
from pathlib import Path

from aiohttp import WSMsgType, web

from engine import STYLES, VOICES, Engine, Session, speech_service

WEB = Path(__file__).resolve().parent / "web"
HOST = "127.0.0.1"
PORT = 18791
ENGINE = web.AppKey("engine", Engine)


async def lifetime(app):
    async with speech_service() as uri:
        engine = Engine(uri)
        app[ENGINE] = engine
        try:
            yield
        finally:
            if engine.readers:
                await asyncio.gather(*engine.readers, return_exceptions=True)
            engine.close()


async def stream(request):
    if request.headers.get("Origin") != f"http://{HOST}:{PORT}":
        raise web.HTTPForbidden()
    ws = web.WebSocketResponse(max_msg_size=4096, heartbeat=20)
    await ws.prepare(request)
    session = Session(request.app[ENGINE], ws.send_json, ws.send_bytes)
    try:
        async for message in ws:
            if message.type == WSMsgType.BINARY:
                await session.input(message.data)
            elif message.type == WSMsgType.TEXT:
                body = json.loads(message.data)
                if not isinstance(body, dict):
                    raise ValueError
                action = body.get("action")
                if action == "stop":
                    await session.reset()
                    await ws.send_json({"event": "clear"})
                elif (
                    action == "set"
                    and body.get("voice") in VOICES
                    and body.get("style") in STYLES
                ):
                    session.voice, session.style = body["voice"], body["style"]
                elif (
                    action == "say"
                    and isinstance(body.get("text"), str)
                    and 0 < len(body["text"].strip()) <= 500
                ):
                    await session.start(text=body["text"].strip())
                else:
                    raise ValueError
            else:
                break
    except ValueError:
        await ws.close(code=1008, message=b"Invalid input")
    finally:
        await session.stop()
    return ws


async def asset(request):
    return web.FileResponse(
        WEB / (request.path[1:] or "index.html"),
        headers={
            "Cache-Control": "no-store",
            "Content-Security-Policy": f"default-src 'self'; connect-src ws://{HOST}:{PORT}; frame-ancestors 'none'",
        },
    )


@web.middleware
async def loopback(request, handler):
    if request.host != f"{HOST}:{PORT}":
        raise web.HTTPForbidden()
    return await handler(request)


def make_app():
    app = web.Application(middlewares=[loopback])
    app.cleanup_ctx.append(lifetime)
    app.router.add_get("/stream", stream)
    for path in ["/", "/app.js", "/mic.js", "/style.css", "/wave.svg"]:
        app.router.add_get(path, asset)
    return app


if __name__ == "__main__":
    web.run_app(make_app(), host=HOST, port=PORT, access_log=None, shutdown_timeout=2)
