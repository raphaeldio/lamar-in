"""Cerita bercabang. Pilihan mengubah proyeksi lewat perhitungan di simulation.project."""
import math
from typing import Literal, TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt

from ..core import Core
from ..schemas import Common, Effects, Profile, Scenario
from ..simulation import clamp, project

CHAPTERS = 4


class StoryState(TypedDict, total=False):
    simulation_id: str
    job: dict
    profile: dict
    number: int


def outlook_of(sim: dict) -> dict:
    """Proyeksi lowongan dalam cerita, dengan semua pilihan sejauh ini."""
    story, common = sim["story"], Common(**sim["common"])
    scenario = next(Scenario(**s) for s in sim["scenarios"] if s["job_id"] == story["job_id"])
    choices = []
    for i, chapter in enumerate(story["chapters"]):
        if chapter.get("picked") is not None:
            year = max(1, math.ceil((i + 1) / CHAPTERS * common.years))
            choices.append((year, Effects(**chapter["choices"][chapter["picked"]]["effects"])))
    return project(scenario, common, choices)


def build_simulator_graph(core: Core, checkpointer):
    db = core.db

    def load(state: StoryState) -> dict:
        return db.one("SELECT * FROM simulations WHERE id=?", state["simulation_id"])

    async def write_chapter(state: StoryState) -> Command[Literal["choose", "__end__"]]:
        sim, number = load(state), state["number"]
        story = sim["story"]
        history = [{"chapter": c["title"], "choice": c["choices"][c["picked"]]["label"]} for c in story["chapters"]]
        chapter = await core.ai.chapter(Profile(**state["profile"]), state["job"], number, CHAPTERS, history,
                                        outlook_of(sim))
        finished = number > CHAPTERS
        options = [] if finished else [{"label": c.label, "effects": clamp(c.effects).model_dump()}
                                       for c in chapter.choices[:3]]
        # Tanpa pilihan, cerita tidak bisa berlanjut, jadi babak itu menjadi penutup.
        finished = finished or not options
        story["chapters"] = story["chapters"][:number - 1] + [
            {"title": chapter.title, "text": chapter.text, "choices": options, "picked": None}]
        story["finished"] = finished
        db.update("simulations", sim["id"], story=story)
        return Command(goto=END if finished else "choose")

    async def choose(state: StoryState):
        picked = interrupt({"type": "choice", "number": state["number"]})
        sim = load(state)
        sim["story"]["chapters"][state["number"] - 1]["picked"] = picked
        db.update("simulations", sim["id"], story=sim["story"])
        return {"number": state["number"] + 1}

    g = StateGraph(StoryState)
    g.add_node("write_chapter", write_chapter)
    g.add_node("choose", choose)
    g.add_edge(START, "write_chapter")
    g.add_edge("choose", "write_chapter")
    return g.compile(checkpointer=checkpointer)
