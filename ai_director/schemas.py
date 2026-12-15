from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Color = Literal["Red", "Green", "Yellow", "Blue"]
Device = Literal["NPU", "GPU", "CPU"]
Tile = Annotated[int, Field(ge=0, le=51)]
Step = Annotated[int, Field(ge=-1, le=56)]
EventType = Literal["BOUNTY_RING", "STORM_HAZARD", "TURBO_BOOST", "SAFE_SHIELD", "NONE"]
COLORS = ("Red", "Green", "Yellow", "Blue")


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Player(StrictModel):
    color: Color
    token_positions: list[Step] = Field(min_length=1, max_length=4)
    home_count: int = Field(ge=0, le=4)
    finished_count: int = Field(ge=0, le=4)

    @model_validator(mode="after")
    def check_counts(self):
        if self.home_count != self.token_positions.count(-1) or self.finished_count != self.token_positions.count(56):
            raise ValueError("home_count and finished_count must match token_positions")
        return self


class Capture(StrictModel):
    by: Color
    victim: Color
    tile_index: Tile


class BoardState(StrictModel):
    players: list[Player] = Field(min_length=2, max_length=4)
    current_turn: int = Field(ge=0, le=1_000_000)
    recent_captures: list[Capture] = Field(default_factory=list, max_length=4)
    leader: Color | None = None
    trailing_player: Color | None = None

    @model_validator(mode="after")
    def check_players(self):
        active = {p.color for p in self.players}
        if len(active) != len(self.players):
            raise ValueError("player colors must be unique")
        if any(color is not None and color not in active for color in (self.leader, self.trailing_player)):
            raise ValueError("leader and trailing_player must be active colors")
        if any(c.by == c.victim or not {c.by, c.victim} <= active for c in self.recent_captures):
            raise ValueError("captures must reference two distinct active colors")
        return self


class Decision(StrictModel):
    event_type: EventType
    target_player: Color | None
    target_tile_index: Tile | None
    duration_turns: int = Field(ge=1, le=3)


class Event(Decision):
    headline: str
    commentary: str
    ai_reasoning: str
    intel_device: Device
    inference_ms: int = Field(ge=0)
