"""Perhitungan simulator. Murni dan deterministik: model bahasa tidak menghitung angka."""
from .schemas import Common, Effects, Scenario

LIMITS = {
    "savings": (-30_000_000, 30_000_000), "income_pct": (-10, 20), "free_hours": (-10, 10),
    "stress": (-20, 20), "career": (-10, 20),
}
WEEKS_PER_MONTH = 4.345
SLEEP_AND_CARE = 56 + 21  # tidur 8 jam dan perawatan diri 3 jam per hari


def clamp(effects: Effects) -> Effects:
    return Effects(**{k: max(low, min(high, getattr(effects, k))) for k, (low, high) in LIMITS.items()})


def _bounded(value: float, low: float = 0, high: float = 100) -> float:
    return max(low, min(high, value))


def project(s: Scenario, common: Common, choices: list[tuple[int, Effects]] | None = None) -> dict:
    """Proyeksi tahunan. `choices` berisi (tahun ke-, efek) dari cerita."""
    choices = [(year, clamp(e)) for year, e in choices or []]
    savings = common.initial_savings
    points = [{"year": 0, "savings": round(savings)}]
    commute_week = s.commute_minutes * 2 * s.office_days / 60
    free = stress = career = monthly_left = 0.0

    for year in range(1, common.years + 1):
        active = [e for y, e in choices if y <= year]
        income_boost = 1 + sum(e.income_pct for e in active) / 100
        salary = s.salary * (1 + s.growth_pct / 100) ** (year - 1) * max(income_boost, 0)
        cost = (s.rent + s.living + s.transport + common.family_support) * (1 + common.inflation_pct / 100) ** (year - 1)
        monthly_left = salary - cost
        # Dua belas gaji ditambah THR satu bulan gaji.
        savings += monthly_left * 12 + salary + sum(e.savings for y, e in choices if y == year)

        free = _bounded(168 - SLEEP_AND_CARE - s.hours_week - commute_week + sum(e.free_hours for e in active), 0, 168)
        money_pressure = 20 if monthly_left < 0 else 8 if monthly_left < 0.1 * salary else 0
        stress = _bounded(25 + (s.hours_week - 40) * 2 + commute_week * 1.5 + money_pressure
                          + sum(e.stress for e in active))
        career = _bounded(20 + year * (4 + s.growth_pct * 0.6) + sum(e.career for e in active))
        points.append({"year": year, "savings": round(savings)})

    return {
        "job_id": s.job_id, "points": points, "monthly_left": round(monthly_left),
        "free_hours": round(free, 1), "stress": round(stress), "career": round(career),
        "commute_hours_month": round(commute_week * WEEKS_PER_MONTH, 1),
    }


def default_scenario(job: dict, cities: dict[str, dict], home_city: str) -> Scenario:
    remote = job.get("work_mode") == "remote"
    place = home_city if remote and home_city in cities else job.get("region") or job.get("city", "")
    city = cities.get(place) or cities["Jakarta"]
    low, high = job.get("salary_min") or 0, job.get("salary_max") or 0
    days = {"remote": 0, "hybrid": 3}.get(job.get("work_mode", ""), 5)
    return Scenario(
        job_id=job["id"], salary=(low + high) / 2 or 6_000_000, rent=city["rent"], living=city["living"],
        transport=round(city["transport"] * days / 5, -4), commute_minutes=0 if remote else city["commute_minutes"],
        office_days=days, hours_week=job.get("hours_week") or 42, growth_pct=7)
