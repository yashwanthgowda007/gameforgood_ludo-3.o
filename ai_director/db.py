"""SQLite storage shared by the local game API and OpenVINO analytics."""
import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def database_path():
    return Path(os.getenv("LUDO_DATABASE", str(Path(__file__).resolve().parent.parent / "ludo3.db")))


@contextmanager
def connect(path):
    db = sqlite3.connect(path, timeout=5)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    try:
        with db:
            yield db
    finally:
        db.close()


def initialize(path):
    with connect(path) as db:
        db.execute("PRAGMA journal_mode = WAL")
        db.executescript("""
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                username TEXT UNIQUE COLLATE NOCASE,
                email TEXT UNIQUE COLLATE NOCASE,
                password_hash TEXT,
                display_name TEXT NOT NULL,
                is_guest INTEGER NOT NULL DEFAULT 0,
                avatar_id TEXT NOT NULL DEFAULT 'default',
                dice_skin TEXT NOT NULL DEFAULT 'classic',
                room_skin TEXT NOT NULL DEFAULT 'classic_game_room',
                coins INTEGER NOT NULL DEFAULT 500,
                xp INTEGER NOT NULL DEFAULT 0,
                level INTEGER NOT NULL DEFAULT 1,
                wins INTEGER NOT NULL DEFAULT 0,
                matches_played INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                last_login_at TEXT
            );
            CREATE TABLE IF NOT EXISTS matches (
                id TEXT PRIMARY KEY,
                mode TEXT NOT NULL CHECK (mode IN ('Classic', 'Quick', '2v2')),
                ai_director_enabled INTEGER NOT NULL,
                room_skin TEXT NOT NULL,
                winner_user_id TEXT REFERENCES users(id),
                winner_name TEXT NOT NULL,
                player_count INTEGER NOT NULL,
                duration_seconds INTEGER NOT NULL,
                rankings_json TEXT NOT NULL,
                ended_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS ai_events_log (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                match_id TEXT,
                turn_number INTEGER NOT NULL,
                event_type TEXT NOT NULL,
                target_player TEXT,
                headline TEXT NOT NULL,
                ai_reasoning TEXT NOT NULL,
                intel_device TEXT NOT NULL CHECK (intel_device IN ('NPU','GPU','CPU','FALLBACK')),
                inference_ms INTEGER NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                expires INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS match_rewards (
                match_id TEXT NOT NULL REFERENCES matches(id),
                user_id TEXT NOT NULL REFERENCES users(id),
                seat INTEGER NOT NULL,
                PRIMARY KEY (match_id, user_id),
                UNIQUE (match_id, seat)
            );
            CREATE INDEX IF NOT EXISTS leaderboard_order ON users(wins DESC, xp DESC, id);
            CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
            CREATE UNIQUE INDEX IF NOT EXISTS fallback_event_once
                ON ai_events_log(match_id, turn_number) WHERE intel_device = 'FALLBACK' AND match_id IS NOT NULL;
        """)
        db.execute("BEGIN IMMEDIATE")
        if not db.execute("SELECT 1 FROM users LIMIT 1").fetchone():
            seeds = [("Golden Pip", "fox", 17, 26), ("Moon Rabbit", "rabbit", 13, 23),
                     ("Mint Milo", "panda", 10, 19), ("Neon Sunny", "bear", 7, 16), ("Star Hopper", "rabbit", 4, 11)]
            for name, avatar, wins, games in seeds:
                xp = wins * 100 + (games - wins) * 30
                db.execute("""INSERT INTO users
                    (id,display_name,avatar_id,coins,xp,level,wins,matches_played,created_at)
                    VALUES (?,?,?,?,?,?,?,?,?)""",
                           (str(uuid4()), name, avatar, 500 + xp, xp, 1 + xp // 250, wins, games, now()))


def log_event(path, match_id, turn_number, event, device):
    with connect(path) as db:
        db.execute("""INSERT OR IGNORE INTO ai_events_log
            (match_id,turn_number,event_type,target_player,headline,ai_reasoning,intel_device,inference_ms,created_at)
            VALUES (?,?,?,?,?,?,?,?,?)""",
                   (match_id, turn_number, event.event_type, event.target_player, event.headline,
                    event.ai_reasoning, device, event.inference_ms, now()))
