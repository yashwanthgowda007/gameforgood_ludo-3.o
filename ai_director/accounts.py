import hashlib
import hmac
import json
import secrets
import sqlite3
import time
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from .db import connect, log_event, now
from .schemas import Color, EventType

router = APIRouter(prefix="/api")
bearer = HTTPBearer(auto_error=False)
ROUNDS = 600_000
Avatar = Literal["default", "fox", "panda", "bear", "rabbit"]
Dice = Literal["classic", "dice_wood", "dice_crystal", "dice_neon", "dice_gold"]
Room = Literal["classic_game_room", "royal_heritage_lounge", "neon_gaming_studio", "cozy_cafe_room"]
Name = Annotated[str, Field(min_length=1, max_length=12, pattern=r"^[\p{L}\p{N}_. -]+$")]
ShortText = Annotated[str, Field(min_length=1, max_length=180)]
Password = Annotated[str, StringConstraints(strip_whitespace=False, min_length=1, max_length=128)]
Seat = Annotated[int, Field(ge=0, le=3)]
PROFILE = """id,username,email,display_name,is_guest,avatar_id,dice_skin,room_skin,
             coins,xp,level,wins,matches_played,created_at,last_login_at"""


class Payload(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Credentials(Payload):
    display_name: Name
    username: Name | None = None
    email: Annotated[str, Field(max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")]
    password: Password
    avatar_id: Avatar = "default"


class Login(Payload):
    identifier: str = Field(min_length=1, max_length=254)
    password: Password


class Guest(Payload):
    display_name: Name | None = None
    avatar_id: Avatar = "default"


class ProfilePatch(Payload):
    display_name: Name | None = None
    avatar_id: Avatar | None = None
    dice_skin: Dice | None = None
    room_skin: Room | None = None


class Placement(Payload):
    seat: Seat
    name: str = Field(min_length=1, max_length=25)
    rank: Annotated[int, Field(ge=1, le=4)] | None


class Completion(Payload):
    id: UUID
    mode: Literal["Classic", "Quick", "2v2"]
    ai_director_enabled: bool
    room_skin: Room
    winner_seat: Seat
    own_seat: Seat
    duration_seconds: int = Field(ge=0, le=31_536_000)
    rankings: list[Placement] = Field(min_length=2, max_length=4)


class FallbackEvent(Payload):
    match_id: UUID
    turn_number: int = Field(ge=0, le=1_000_000)
    event_type: EventType
    target_player: Color | None = None
    headline: ShortText
    ai_reasoning: ShortText
    inference_ms: Literal[0] = 0


def hash_password(password):
    if not 8 <= len(password) <= 128:
        raise HTTPException(422, "Use a password of 8–128 characters")
    salt = secrets.token_bytes(16)
    value = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, ROUNDS)
    return f"{ROUNDS}${salt.hex()}${value.hex()}"


def verify_password(password, stored):
    if len(password) > 128:
        return False
    count, salt, expected = (stored or f"{ROUNDS}${'00' * 16}${'00' * 32}").split("$")
    actual = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), int(count))
    return hmac.compare_digest(actual, bytes.fromhex(expected)) and stored is not None


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def public_profile(db, user):
    result = dict(db.execute(f"SELECT {PROFILE} FROM users WHERE id=?", (user,)).fetchone())
    result["is_guest"] = bool(result["is_guest"])
    return result


def session(db, user):
    token = secrets.token_urlsafe(32)
    db.execute("DELETE FROM sessions WHERE expires <= ?", (int(time.time()),))
    db.execute("INSERT INTO sessions VALUES (?,?,?)", (digest(token), user, int(time.time()) + 30 * 86400))
    return {"profile": public_profile(db, user), "token": token}


def authenticated(request: Request, credentials: HTTPAuthorizationCredentials | None = Depends(bearer)):
    if not credentials or len(credentials.credentials) > 128:
        raise HTTPException(401, "Sign in to continue")
    token = digest(credentials.credentials)
    with connect(request.app.state.db_path) as db:
        row = db.execute("SELECT user_id FROM sessions WHERE token_hash=? AND expires>?",
                         (token, int(time.time()))).fetchone()
    if not row:
        raise HTTPException(401, "Session expired. Sign in again.")
    return row["user_id"], token


def own_profile(user_id, auth):
    if str(user_id) != auth[0]:
        raise HTTPException(403, "This profile belongs to another user")
    return auth[0]


@router.post("/auth/register", status_code=201)
def register(data: Credentials, request: Request):
    user, stamp = str(uuid4()), now()
    password = hash_password(data.password)
    with connect(request.app.state.db_path) as db:
        try:
            db.execute("""INSERT INTO users
                (id,username,email,password_hash,display_name,avatar_id,created_at,last_login_at)
                VALUES (?,?,?,?,?,?,?,?)""",
                       (user, data.username or data.display_name, data.email.lower(), password,
                        data.display_name, data.avatar_id, stamp, stamp))
        except sqlite3.IntegrityError:
            raise HTTPException(409, "Email or username is already in use") from None
        return session(db, user)


@router.post("/auth/login")
def login(data: Login, request: Request):
    with connect(request.app.state.db_path) as db:
        column = "email" if "@" in data.identifier else "username"
        row = db.execute(f"SELECT id,password_hash FROM users WHERE {column}=?", (data.identifier,)).fetchone()
        if not verify_password(data.password, row["password_hash"] if row else None):
            raise HTTPException(401, "Email, username or password is incorrect")
        user = row["id"]
        db.execute("UPDATE users SET last_login_at=? WHERE id=?", (now(), user))
        return session(db, user)


@router.post("/auth/guest", status_code=201)
def guest(request: Request, data: Guest = Guest()):
    user, stamp = str(uuid4()), now()
    name = data.display_name or f"Guest_{1000 + secrets.randbelow(9000)}"
    with connect(request.app.state.db_path) as db:
        db.execute("""INSERT INTO users (id,display_name,is_guest,avatar_id,created_at,last_login_at)
                      VALUES (?,?,1,?,?,?)""", (user, name, data.avatar_id, stamp, stamp))
        return session(db, user)


@router.post("/auth/upgrade-guest")
def upgrade(data: Credentials, request: Request, auth=Depends(authenticated)):
    user, token = auth
    password = hash_password(data.password)
    with connect(request.app.state.db_path) as db:
        try:
            changed = db.execute("""UPDATE users SET username=?,email=?,password_hash=?,display_name=?,
                avatar_id=?,is_guest=0,last_login_at=? WHERE id=? AND is_guest=1""",
                                 (data.username or data.display_name, data.email.lower(), password,
                                  data.display_name, data.avatar_id, now(), user)).rowcount
        except sqlite3.IntegrityError:
            raise HTTPException(409, "Email or username is already in use") from None
        if not changed:
            raise HTTPException(409, "This profile is already registered")
        db.execute("DELETE FROM sessions WHERE token_hash=?", (token,))
        return session(db, user)


@router.post("/auth/logout", status_code=204)
def logout(request: Request, auth=Depends(authenticated)):
    with connect(request.app.state.db_path) as db:
        db.execute("DELETE FROM sessions WHERE token_hash=?", (auth[1],))


@router.get("/profile/{user_id}")
def get_profile(user_id: UUID, request: Request, auth=Depends(authenticated)):
    with connect(request.app.state.db_path) as db:
        return public_profile(db, own_profile(user_id, auth))


@router.patch("/profile/{user_id}")
def patch_profile(user_id: UUID, data: ProfilePatch, request: Request, auth=Depends(authenticated)):
    user = own_profile(user_id, auth)
    with connect(request.app.state.db_path) as db:
        for key, value in data.model_dump(exclude_none=True).items():
            db.execute(f"UPDATE users SET {key}=? WHERE id=?", (value, user))
        return public_profile(db, user)


@router.post("/matches/complete")
def complete_match(data: Completion, request: Request, auth=Depends(authenticated)):
    user, match_id = auth[0], str(data.id)
    seats = {row.seat: row for row in data.rankings}
    winner = seats.get(data.winner_seat)
    own = seats.get(data.own_seat)
    if len(seats) != len(data.rankings) or not own or not winner or winner.rank != 1:
        raise HTTPException(422, "Match placements must include the winner and your seat")
    won = own.rank == 1 if data.mode == "2v2" else data.own_seat == winner.seat
    if data.mode != "2v2" and sum(row.rank == 1 for row in data.rankings) != 1:
        raise HTTPException(422, "This mode has one winner")
    with connect(request.app.state.db_path) as db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("""INSERT OR IGNORE INTO matches VALUES (?,?,?,?,?,?,?,?,?,?)""",
                   (match_id, data.mode, data.ai_director_enabled, data.room_skin, None, winner.name,
                    len(seats), data.duration_seconds, json.dumps([r.model_dump() for r in data.rankings]), now()))
        previous = db.execute("SELECT mode,rankings_json FROM matches WHERE id=?", (match_id,)).fetchone()
        accepted = {r["seat"]: r["rank"] for r in json.loads(previous["rankings_json"])}
        if previous["mode"] != data.mode or accepted != {r.seat: r.rank for r in data.rankings}:
            raise HTTPException(409, "This match ID already has a different result")
        added = db.execute("INSERT OR IGNORE INTO match_rewards VALUES (?,?,?)", (match_id, user, own.seat)).rowcount
        if added:
            if own.seat == winner.seat:
                db.execute("UPDATE matches SET winner_user_id=? WHERE id=?", (user, match_id))
            xp = 100 if won else 30
            db.execute("""UPDATE users SET matches_played=matches_played+1,wins=wins+?,
                       coins=coins+?,xp=xp+?,level=1+(xp+?)/250 WHERE id=?""",
                       (int(won), 100 if won else 30, xp, xp, user))
        return {"profile": public_profile(db, user), "applied": bool(added)}


@router.get("/leaderboard")
def leaderboard(request: Request):
    with connect(request.app.state.db_path) as db:
        return [dict(row) for row in db.execute("""
            SELECT id,display_name,avatar_id,wins,xp,level,coins,matches_played FROM users
            ORDER BY wins DESC,xp DESC,id LIMIT 20
        """)]


@router.get("/analytics/openvino")
def analytics(request: Request):
    with connect(request.app.state.db_path) as db:
        row = db.execute("SELECT COUNT(*) AS total_events, AVG(inference_ms) AS average_inference_ms FROM ai_events_log").fetchone()
        devices = db.execute("SELECT intel_device, COUNT(*) AS n FROM ai_events_log GROUP BY intel_device")
        return {**dict(row), "average_inference_ms": round(row["average_inference_ms"] or 0, 2),
                "device_usage": {device: n for device, n in devices}}


@router.post("/analytics/openvino/fallback", status_code=204)
def fallback(data: FallbackEvent, request: Request):
    log_event(request.app.state.db_path, str(data.match_id), data.turn_number, data, "FALLBACK")
