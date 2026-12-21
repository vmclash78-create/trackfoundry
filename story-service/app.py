import json
import os
import re
from datetime import timezone
from pathlib import Path
from typing import Any

import instaloader
from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="TrackFoundry Instagram Story Extractor", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET", "OPTIONS"],
    allow_headers=["X-API-Key", "Accept"],
)

COOKIE_PATH = os.getenv("INSTAGRAM_COOKIES_PATH", "/etc/secrets/instagram-cookies.json")
API_KEY = os.getenv("STORY_API_KEY", "")
USERNAME_RE = re.compile(r"^[A-Za-z0-9._]{1,30}$")


def _cookie_records(payload: Any) -> list[dict[str, Any]]:
    if isinstance(payload, list):
        return [x for x in payload if isinstance(x, dict)]
    if isinstance(payload, dict):
        for key in ("cookies", "data"):
            if isinstance(payload.get(key), list):
                return [x for x in payload[key] if isinstance(x, dict)]
        # Also accept a flat { "sessionid": "...", "csrftoken": "..." } export.
        return [{"name": k, "value": v, "domain": ".instagram.com"} for k, v in payload.items() if isinstance(v, str)]
    return []


def _load_instagram() -> instaloader.Instaloader:
    path = Path(COOKIE_PATH)
    if not path.is_file():
        raise HTTPException(503, "O arquivo de sessão do Instagram não foi configurado no serviço de Stories.")
    try:
        records = _cookie_records(json.loads(path.read_text(encoding="utf-8")))
    except Exception as exc:
        raise HTTPException(503, "O arquivo de cookies do Instagram não é um JSON válido.") from exc

    loader = instaloader.Instaloader(
        quiet=True,
        download_pictures=False,
        download_videos=False,
        download_video_thumbnails=False,
        save_metadata=False,
        compress_json=False,
    )
    for cookie in records:
        name = cookie.get("name")
        value = cookie.get("value")
        if not isinstance(name, str) or not isinstance(value, str) or not value:
            continue
        domain = cookie.get("domain") if isinstance(cookie.get("domain"), str) else ".instagram.com"
        if "instagram.com" not in domain:
            continue
        cookie_path = cookie.get("path") if isinstance(cookie.get("path"), str) else "/"
        loader.context._session.cookies.set(name, value, domain=domain, path=cookie_path)

    if not any(c.name == "sessionid" for c in loader.context._session.cookies):
        raise HTTPException(503, "O arquivo de cookies não contém sessionid. Exporte uma sessão válida do Instagram.")
    try:
        logged_in_user = loader.context.test_login()
        if not logged_in_user:
            raise HTTPException(503, "A sessão do Instagram expirou ou não foi reconhecida. Atualize o cookies.json.")
        loader.context.username = logged_in_user
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(503, "Não foi possível validar a sessão do Instagram. Atualize o cookies.json.") from exc
    return loader


@app.get("/health")
def health() -> dict[str, Any]:
    return {"ok": True, "service": "trackfoundry-instagram-stories", "cookie_file_present": Path(COOKIE_PATH).is_file()}


@app.get("/v1/resolve-share")
def resolve_share(
    url: str = Query(min_length=1, max_length=2000),
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
) -> dict[str, Any]:
    if not API_KEY or x_api_key != API_KEY:
        raise HTTPException(401, "Chave de acesso inválida.")
    from urllib.parse import urlparse
    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.hostname not in {"instagram.com", "www.instagram.com"} or not re.fullmatch(r"/share/[\w-]+/?", parsed.path):
        raise HTTPException(400, "Link compartilhado do Instagram inválido.")

    loader = _load_instagram()
    try:
        response = loader.context._session.get(
            url,
            allow_redirects=True,
            timeout=15,
            headers={"Accept": "text/html,application/xhtml+xml", "User-Agent": "Mozilla/5.0"},
        )
        candidates = [response.url]
        html = response.text[:2_000_000]
        for tag in re.findall(r"<(?:link|meta)\b[^>]*>", html, flags=re.IGNORECASE):
            attrs = {
                key.lower(): value
                for key, value in re.findall(r"""([a-zA-Z_:]+)\s*=\s*["']([^"']+)["']""", tag)
            }
            if attrs.get("rel", "").lower() == "canonical" or attrs.get("property", "").lower() == "og:url" or attrs.get("name", "").lower() == "twitter:url":
                candidate = attrs.get("href") or attrs.get("content")
                if candidate:
                    candidates.append(candidate.replace("&amp;", "&"))
        for candidate in candidates:
            final = urlparse(candidate)
            if final.scheme == "https" and final.hostname in {"instagram.com", "www.instagram.com"} and not final.path.startswith("/share/"):
                return {"ok": True, "url": candidate}
        raise HTTPException(422, "O Instagram não revelou o destino desse compartilhamento.")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(502, "Não foi possível resolver o compartilhamento com a sessão atual do Instagram.") from exc


@app.get("/v1/stories/{username}")
def get_stories(
    username: str,
    story_id: str | None = Query(default=None, min_length=1, max_length=40),
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
) -> dict[str, Any]:
    if not API_KEY or x_api_key != API_KEY:
        raise HTTPException(401, "Chave de acesso inválida.")
    if not USERNAME_RE.fullmatch(username):
        raise HTTPException(400, "Nome de usuário do Instagram inválido.")
    if story_id and not story_id.isdigit():
        raise HTTPException(400, "ID de Story inválido.")

    loader = _load_instagram()
    try:
        profile = instaloader.Profile.from_username(loader.context, username)
        stories = loader.get_stories(userids=[profile.userid])
        items: list[dict[str, Any]] = []
        for story in stories:
            for item in story.get_items():
                media_id = str(item.mediaid)
                if story_id and media_id != story_id:
                    continue
                is_video = bool(item.is_video and item.video_url)
                media_url = str(item.video_url if is_video else item.url)
                if not media_url.startswith("https://"):
                    continue
                created = item.date_utc.replace(tzinfo=timezone.utc).isoformat()
                items.append({
                    "id": media_id,
                    "type": "video" if is_video else "photo",
                    "url": media_url,
                    "filename": f"instagram_story_{username}_{media_id}.{'mp4' if is_video else 'jpg'}",
                    "created_at": created,
                })
        if story_id and not items:
            raise HTTPException(404, "Esse Story não está mais disponível ou não pertence a esse perfil.")
        if not items:
            raise HTTPException(404, "Nenhum Story ativo foi encontrado nesse perfil público.")
        return {"ok": True, "username": username, "items": items}
    except HTTPException:
        raise
    except instaloader.exceptions.PrivateProfileNotFollowedException as exc:
        raise HTTPException(403, "O perfil é privado ou não está acessível pela sessão conectada.") from exc
    except instaloader.exceptions.ProfileNotExistsException as exc:
        raise HTTPException(404, "Perfil do Instagram não encontrado.") from exc
    except instaloader.exceptions.LoginRequiredException as exc:
        raise HTTPException(503, "O Instagram exige uma sessão válida para consultar Stories. Atualize os cookies.") from exc
    except instaloader.exceptions.TooManyRequestsException as exc:
        raise HTTPException(429, "O Instagram limitou temporariamente as consultas. Aguarde e tente novamente.") from exc
    except Exception as exc:
        raise HTTPException(502, "O Instagram não permitiu consultar os Stories agora. Tente novamente mais tarde.") from exc
