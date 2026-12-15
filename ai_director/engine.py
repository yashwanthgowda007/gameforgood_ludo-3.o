import json
import logging
import os
from pathlib import Path
from time import perf_counter

import openvino as ov
import openvino_genai as genai
from pydantic import ValidationError

from .schemas import BoardState, COLORS, Decision, Event

LOG = logging.getLogger(__name__)
MODEL_NAME = "Qwen2.5-1.5B-Instruct-int4-ov"
MODEL_PATH = Path(__file__).parent / "models" / MODEL_NAME
NONE = Decision(event_type="NONE", target_player=None, target_tile_index=None, duration_turns=1)
HEADLINES = {
    "BOUNTY_RING": "Claim the Bounty Ring",
    "STORM_HAZARD": "Storm on the Track",
    "TURBO_BOOST": "Fuel the Comeback",
    "SAFE_SHIELD": "Raise the Safe Shield",
    "NONE": "The Board Holds Steady",
}


def intel_integrated(core, device):
    try:
        name = str(core.get_property(device, "FULL_DEVICE_NAME"))
        kind = str(core.get_property(device, "DEVICE_TYPE")).upper()
        return "intel" in name.lower() and "INTEGRATED" in kind
    except RuntimeError:
        return False

def device_order(core, available, override):
    if override != "AUTO":
        return [d for d in available if d == override or d.split(".")[0] == override]
    return (
        [d for d in available if d.split(".")[0] == "NPU"]
        + [d for d in available if d.split(".")[0] == "GPU" and intel_integrated(core, d)]
        + [d for d in available if d.split(".")[0] == "CPU"]
    )


def shared_tiles(player):
    offset = 13 * COLORS.index(player.color)
    return {(offset + step) % 52 for step in player.token_positions if 0 <= step <= 50}


def approaching_tiles(player, max_step=50):
    offset = 13 * COLORS.index(player.color)
    front = max((n for n in player.token_positions if 0 <= n <= 50), default=56)
    return {(offset + step) % 52 for step in range(front + 1, min(front + 6, max_step) + 1)}


def rival_can_reach(board, player, tile):
    return any(
        other.color != player.color and any(
            (tile - (13 * COLORS.index(other.color) + n)) % 52 <= min(6, 50 - n)
            for n in other.token_positions if 0 <= n <= 50
        ) for other in board.players
    )


def valid_decision(decision, board):
    kind, color, tile = decision.event_type, decision.target_player, decision.target_tile_index
    if kind == "NONE":
        return color is None and tile is None
    player = next((p for p in board.players if p.color == color), None)
    if not player or player.finished_count == len(player.token_positions):
        return False
    if tile is None:
        return False
    if kind == "TURBO_BOOST":
        return color == board.trailing_player and tile in approaching_tiles(player)
    if kind == "SAFE_SHIELD":
        return tile % 13 not in (0, 8) and tile in shared_tiles(player) and rival_can_reach(board, player, tile)
    if color != board.leader:
        return False
    if kind == "STORM_HAZARD":
        return tile % 13 not in (0, 8) and tile in approaching_tiles(player) and rival_can_reach(board, player, tile)
    front = max((n for n in player.token_positions if 0 <= n <= 50), default=-100)
    return tile == (13 * COLORS.index(color) + front) % 52 and front >= 0


def board_choices(board):
    choices = [NONE]
    for player in board.players:
        tiles = sorted(shared_tiles(player))
        approach = sorted(approaching_tiles(player))
        categories = [
            ("BOUNTY_RING", tiles),
            ("STORM_HAZARD", approach),
            ("TURBO_BOOST", approach),
            ("SAFE_SHIELD", tiles),
        ]
        for kind, targets in categories:
            for tile in targets:
                option = Decision(event_type=kind, target_player=player.color, target_tile_index=tile, duration_turns=1)
                if valid_decision(option, board):
                    choices.append(option)
    return choices


class Director:
    def __init__(self):
        self.pipeline = None
        self.device = None
        self.device_label = None
        self.available_devices = []
        self.model_name = MODEL_NAME

    def load(self):
        core = ov.Core()
        self.available_devices = core.available_devices
        path = Path(os.getenv("LUDO_DIRECTOR_MODEL", str(MODEL_PATH)))
        self.model_name = path.name
        override = os.getenv("LUDO_DIRECTOR_DEVICE", "AUTO").strip().upper()
        if override not in {"AUTO", "NPU", "GPU", "CPU"} and override not in self.available_devices:
            raise ValueError("LUDO_DIRECTOR_DEVICE must be AUTO, NPU, GPU, CPU or a detected device ID")
        if not (path / "openvino_model.xml").is_file() or not (path / "openvino_model.bin").is_file():
            raise RuntimeError(f"OpenVINO model files are missing from {path}")
        for device in device_order(core, self.available_devices, override):
            try:
                self.pipeline = genai.LLMPipeline(str(path), device)
                self.device = device.split(".")[0]
                self.device_label = "iGPU" if self.device == "GPU" and intel_integrated(core, device) else self.device
                return
            except RuntimeError as error:
                LOG.warning("Could not load director on %s: %s", device, error)
        raise RuntimeError(f"No compatible device for {override}")

    def generate(self, board: BoardState) -> Event:
        roster = board.model_dump()
        choices = board_choices(board)
        payload = {
            "board": roster,
            "options": [
                [i, d.event_type, d.target_player, d.target_tile_index] for i, d in enumerate(choices)
            ],
        }
        prompt = (
            "You direct Ludo board events. Pick one supplied option [id,type,player,tile]. "
            "Reply with JSON containing option (the numeric id) and duration_turns (1 to 3). "
            "Use TURBO_BOOST for a trailing player with a pawn out, SAFE_SHIELD for a recently captured "
            "player with a pawn still out, BOUNTY_RING to feature an occupied tile, or STORM_HAZARD "
            "to challenge the leader. Prefer a fitting event over NONE. Return only JSON."
        )
        started = perf_counter()
        # Constrain decoding first, then independently validate the generated decision.
        schema = genai.StructuredOutputConfig()
        schema.json_schema = json.dumps({
            "type": "object",
            "properties": {
                "option": {"enum": list(range(len(choices)))},
                "duration_turns": {"enum": [1, 2, 3]},
            },
            "required": ["option", "duration_turns"],
            "additionalProperties": False,
        })
        config = genai.GenerationConfig()
        config.max_new_tokens = 120
        config.do_sample = False
        config.structured_output_config = schema
        history = genai.ChatHistory()
        history.append({"role": "system", "content": prompt})
        history.append({"role": "user", "content": json.dumps(payload, separators=(",", ":"))})
        result = self.pipeline.generate(history, config)
        elapsed = round((perf_counter() - started) * 1000)
        try:
            selected = json.loads(str(result))
            option, turns = selected["option"], selected["duration_turns"]
            if (set(selected) != {"option", "duration_turns"} or type(option) is not int
                    or not 0 <= option < len(choices) or type(turns) is not int):
                raise ValueError("invalid event choice")
            decision = Decision.model_validate({**choices[option].model_dump(), "duration_turns": turns})
        except (ValueError, ValidationError, TypeError, KeyError):
            LOG.warning("Director produced an incomplete or malformed decision")
            decision = NONE
        if not valid_decision(decision, board):
            LOG.warning("Director produced a decision that did not match the board")
            decision = NONE
        return describe(decision, board, self.device, elapsed)


def describe(decision, board, device, elapsed):
    color = decision.target_player
    tile = decision.target_tile_index
    if decision.event_type == "NONE":
        commentary = f"Turn {board.current_turn} presses on without a twist."
        reasoning = "No board event was selected for this position."
    elif decision.event_type in ("STORM_HAZARD", "TURBO_BOOST"):
        commentary = f"{HEADLINES[decision.event_type]} as {color} approaches tile {tile} on turn {board.current_turn}!"
        standing = "leads" if decision.event_type == "STORM_HAZARD" else "trails"
        reasoning = f"{color} {standing} and can reach tile {tile} within six spaces."
    else:
        commentary = f"{color}'s pawn on tile {tile} is suddenly in the spotlight!"
        reasoning = (f"{color}'s front pawn leads from tile {tile}." if decision.event_type == "BOUNTY_RING"
                     else f"An opponent can reach {color}'s occupied tile {tile}.")
    return Event(**decision.model_dump(), headline=HEADLINES[decision.event_type],
                 commentary=commentary, ai_reasoning=reasoning, intel_device=device, inference_ms=elapsed)
