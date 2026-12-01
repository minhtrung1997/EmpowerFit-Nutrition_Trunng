"""Tools exposed by the EmpowerFit MCP endpoint."""

from datetime import date
from typing import Annotated, Any, Literal
from uuid import UUID

from mcp.types import ToolAnnotations
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from starlette.concurrency import run_in_threadpool

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Activity = Literal[
    "Sedentary (desk job, no exercise)",
    "Lightly Active (1-2 days/week)",
    "Moderately Active (3-4 days/week)",
    "Very Active (5-6 days/week, hard training)",
    "Extremely Active (2x/day or physical job + training)",
]
Goal = Literal[
    "Fat Loss (Aggressive)", "Fat Loss (Moderate)", "Maintenance", "Recomp",
    "Lean Bulk", "Muscle Gain (Moderate)", "Athletic Performance", "Endurance",
    "Enhanced Athlete",
]


class Profile(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Name
    age: Annotated[int, Field(ge=1, le=120)] | None = None
    sex: Literal["male", "female"] | None = None
    weight: Annotated[float, Field(gt=0, le=600)] | None = None
    height: Annotated[float, Field(gt=0, le=300)] | None = None
    activity: Activity | None = None
    goal: Goal | None = None
    notes: Annotated[str, Field(max_length=2000)] | None = None


class DiaryEntry(BaseModel):
    model_config = ConfigDict(extra="forbid")
    meal: Literal["breakfast", "snack1", "lunch", "snack2", "dinner", "snack3"]
    food: Name
    amount: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)] | None = None
    calories: Annotated[float, Field(ge=0, le=20000)] | None = None
    protein_g: Annotated[float, Field(ge=0, le=1000)] | None = None
    notes: Annotated[str, Field(max_length=600)] | None = None


def register_tools(mcp, store, report_url, oauth_scope=None):
    meta = {"securitySchemes": [{"type": "oauth2", "scopes": [oauth_scope]}]} if oauth_scope else None
    read_only = ToolAnnotations(readOnlyHint=True, openWorldHint=False)
    update = ToolAnnotations(readOnlyHint=False, destructiveHint=True, idempotentHint=True, openWorldHint=False)
    append = ToolAnnotations(readOnlyHint=False, destructiveHint=False, idempotentHint=True, openWorldHint=False)

    @mcp.tool(meta=meta, annotations=read_only)
    async def list_profiles(after: UUID | None = None, limit: Annotated[int, Field(ge=1, le=100)] = 25) -> dict[str, Any]:
        """Find the correct participant. Use next_cursor as after for the next page."""
        return await run_in_threadpool(store.list_profiles, after, limit)

    @mcp.tool(meta=meta, annotations=read_only)
    async def get_profile(profile_id: UUID) -> dict[str, Any]:
        """Read the participant's existing profile before updating it."""
        return await run_in_threadpool(store.get_profile, profile_id)

    @mcp.tool(meta=meta, annotations=update)
    async def save_profile(profile_id: UUID, profile: Profile) -> dict[str, Any]:
        """Create or update a profile. Use a new UUID for creation, the same UUID on retry, and include the current name when updating another field. Omitted or null fields retain their values. Weight is kg and height is cm."""
        return await run_in_threadpool(store.save_profile, profile_id, profile.model_dump(exclude_none=True))

    @mcp.tool(meta=meta, annotations=append)
    async def add_diary_entry(profile_id: UUID, day: date, entry_id: UUID, entry: DiaryEntry) -> dict[str, Any]:
        """Log one food for the specified local calendar date. Reuse the same entry UUID for retries. Leave calories and protein unset unless the user supplies values or confirms an estimate."""
        return await run_in_threadpool(store.append_entry, profile_id, day, entry_id, entry.model_dump(exclude_none=True))

    @mcp.tool(meta=meta, annotations=read_only)
    async def get_diary(profile_id: UUID, day: date) -> dict[str, Any]:
        """Read the participant's meal diary for a specific local calendar date."""
        return await run_in_threadpool(store.get_diary, profile_id, day)

    @mcp.tool(meta=meta, annotations=read_only)
    async def export_diary_pdf(profile_id: UUID, day: date) -> dict[str, Any]:
        """Return a private download link valid for ten minutes and a direct URL for agents that can send the Authorization header."""
        diary = await run_in_threadpool(store.get_diary, profile_id, day)
        if not diary["entries"]:
            raise ValueError("There are no entries to report on this date.")
        return report_url(profile_id, day)
