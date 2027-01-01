"""Gemini: pindah model saat penuh, skema yang ringan, dan pesan galat yang tepat. Tanpa jaringan."""
import json
from types import SimpleNamespace

import pytest

from app.schemas import Draft, JobQuery, Profile, Skill
from app.services.ai import GeminiAI, UserError, light_schema

GOOD = json.dumps({"subject": "Lamaran", "body": "Isi"})


class Refused(Exception):
    def __init__(self, code, message=""):
        super().__init__(message)
        self.code = code


def gemini(answers: dict) -> tuple[GeminiAI, list]:
    """answers: model -> daftar jawaban atau galat, dipakai berurutan; yang terakhir diulang."""
    ai, calls = GeminiAI("RAHASIA", ["utama", "cadangan"], "embed"), []

    async def generate_content(model, contents, config):
        calls.append(model)
        queue = answers[model]
        answer = queue.pop(0) if len(queue) > 1 else queue[0]
        if isinstance(answer, Exception):
            raise answer
        return SimpleNamespace(text=answer)
    ai.client = SimpleNamespace(aio=SimpleNamespace(models=SimpleNamespace(generate_content=generate_content)))
    return ai, calls


@pytest.mark.asyncio
@pytest.mark.parametrize("error", [Refused(503), Refused(429), Refused(404), TimeoutError()])
async def test_busy_model_is_replaced_and_rested(error):
    ai, calls = gemini({"utama": [error], "cadangan": [GOOD]})
    assert (await ai._ask(Draft, "", [])).subject == "Lamaran"
    await ai._ask(Draft, "", [])
    assert calls == ["utama", "cadangan", "cadangan"]  # langkah kedua tidak menunggu model yang penuh


@pytest.mark.asyncio
async def test_malformed_answer_is_retried_on_the_same_model():
    ai, calls = gemini({"utama": ["{}", GOOD], "cadangan": [GOOD]})
    await ai._ask(Draft, "", [])
    assert calls == ["utama", "utama"]


@pytest.mark.asyncio
@pytest.mark.parametrize("error, words, tried", [
    (Refused(503), "penuh", 2), (Refused(429), "Kuota", 2), (Refused(404), "GEMINI_MODEL", 2),
    (Refused(403), "Kunci", 1), (Refused(400, "API key not valid"), "Kunci", 1)])
async def test_message_names_the_real_cause(error, words, tried, caplog):
    ai, calls = gemini({"utama": [error], "cadangan": [error]})
    with pytest.raises(UserError, match=words):
        await ai._ask(Draft, "", [])
    assert len(calls) == tried and "RAHASIA" not in caplog.text


def test_length_limits_become_notes():
    text = json.dumps(light_schema(Profile.model_json_schema()))
    assert not any(f'"{k}"' in text for k in ("maxLength", "maxItems")) and "maksimal 60 butir" in text


@pytest.mark.asyncio
async def test_generous_model_cannot_credit_unstated_requirements():
    full = {"skills": 1, "experience": 1, "credentials": 1, "preferences": 1}
    ai, _ = gemini({"utama": [json.dumps({"scores": [{"job_id": i, **full} for i in ("kosong", "jelas", "senior", "hantu")]})]})
    base = {"title": "Data Analyst", "description": "", "credentials": []}
    jobs = [{**base, "id": "kosong", "skills": [], "min_years": None},
            {**base, "id": "jelas", "skills": ["SQL"], "min_years": 2},
            {**base, "id": "senior", "skills": ["SQL"], "min_years": 8}]
    profile = Profile(years_experience=4, skills=[Skill(name="SQL")])
    empty, clear, senior = await ai.score(profile, JobQuery(title="Data Analyst"), jobs)  # "hantu" dibuang
    assert (empty.skills, empty.experience) == (0.5, 0.5) and len(empty.gaps) == 2
    assert (clear.skills, clear.experience, clear.gaps) == (1, 1, [])
    assert senior.experience == 0.5 and "8 tahun" in senior.gaps[0]
