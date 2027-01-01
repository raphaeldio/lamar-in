from typing import Annotated, Literal

from pydantic import BaseModel, Field

Short = Annotated[str, Field(max_length=200)]
Ratio = Annotated[float, Field(ge=0, le=1)]


class Skill(BaseModel):
    name: Short
    evidence: Annotated[str, Field(max_length=400)] = ""


class Experience(BaseModel):
    title: Short
    company: Short = ""
    period: Short = ""
    summary: Annotated[str, Field(max_length=800)] = ""


class Certificate(BaseModel):
    name: Short
    issuer: Short = ""


class Profile(BaseModel):
    name: Short = ""
    headline: Short = ""
    email: Short = ""
    phone: Short = ""
    city: Short = ""
    education: Short = ""
    birth: Annotated[str, Field(max_length=200, description="Tempat dan tanggal lahir")] = ""
    gender: Annotated[str, Field(max_length=200, description="Jenis kelamin, hanya bila tertulis")] = ""
    address: Annotated[str, Field(max_length=300, description="Alamat lengkap")] = ""
    marital_status: Annotated[str, Field(max_length=200, description="Status perkawinan, hanya bila tertulis")] = ""
    years_experience: Annotated[float, Field(ge=0, le=60)] = 0
    skills: Annotated[list[Skill], Field(max_length=60)] = []
    experiences: Annotated[list[Experience], Field(max_length=30)] = []
    certificates: Annotated[list[Certificate], Field(max_length=40)] = []
    portfolio: Annotated[list[Short], Field(max_length=30)] = []


class JobQuery(BaseModel):
    title: Annotated[str, Field(min_length=2, max_length=100)]
    city: Annotated[str, Field(max_length=60)] = ""
    work_mode: Literal["", "onsite", "hybrid", "remote"] = ""
    min_salary: Annotated[int, Field(ge=0, le=1_000_000_000)] = 0


class Posting(BaseModel):
    """Isi iklan yang ditempel pengguna. Dirapikan dan diperiksa di services.posting."""
    title: str = ""
    company: str = ""
    city: str = ""
    work_mode: Literal["", "onsite", "hybrid", "remote"] = ""
    salary_min: int | None = None
    salary_max: int | None = None
    min_years: int | None = None
    skills: list[str] = []
    credentials: list[str] = []
    email: str = ""


class JobScore(BaseModel):
    """Penilaian per kriteria dari model. Total dihitung oleh kode, bukan model."""
    job_id: str
    skills: Ratio
    experience: Ratio
    credentials: Ratio
    preferences: Ratio
    reasons: list[str] = []
    gaps: list[str] = []


class JobScores(BaseModel):
    scores: list[JobScore]


class LetterParts(BaseModel):
    """Bagian surat yang ditulis model. Kerangkanya disusun di letter.compose."""
    motivation: Annotated[str, Field(min_length=20, max_length=800)]
    strengths: Annotated[str, Field(min_length=20, max_length=1500)]
    closing: Annotated[str, Field(min_length=20, max_length=600)]


class Draft(BaseModel):
    subject: str
    body: str


class ReplyReading(BaseModel):
    category: Literal["received", "interview", "test", "rejected", "offer", "other"]
    summary: str


class Effects(BaseModel):
    """Efek pilihan cerita. Nilai di luar rentang dipangkas di simulation.clamp."""
    savings: float = 0
    income_pct: float = 0
    free_hours: float = 0
    stress: float = 0
    career: float = 0


class StoryChoice(BaseModel):
    label: str
    effects: Effects


class Chapter(BaseModel):
    title: str
    text: str
    choices: list[StoryChoice] = []


# ---- Profil Karier Pribadi ----
class PreferenceAnswers(BaseModel):
    """Jawaban langsung. Kosong berarti pengguna tidak menjawab."""
    top: Literal["", "pay", "place", "growth", "balance", "field"] = ""
    trade: Literal["", "pay", "balance"] = ""
    work_mode: Literal["", "onsite", "hybrid", "remote"] = ""
    industries: Annotated[list[Short], Field(max_length=9)] = []
    tone: Literal["", "formal", "warm", "brief"] = ""


class PreferenceUpdate(BaseModel):
    enabled: bool | None = None
    answers: PreferenceAnswers | None = None
    onboarded: bool | None = None


# ---- Masukan API ----
class DemoLogin(BaseModel):
    name: Annotated[str, Field(max_length=80)] = ""


class NewSession(BaseModel):
    reuse: bool = False


class ProfileConfirm(BaseModel):
    """`reread` membaca ulang dokumen setelah pengguna menambah berkas."""
    action: Literal["search", "reread"] = "search"
    profile: Profile | None = None
    query: JobQuery | None = None


class SelectJobs(BaseModel):
    action: Literal["select", "search"] = "select"
    job_ids: Annotated[list[str], Field(max_length=200)] = []
    query: JobQuery | None = None


class PostingText(BaseModel):
    text: Annotated[str, Field(min_length=30, max_length=6000)]


class PaywallAnswer(BaseModel):
    action: Literal["paid", "back"]


class Approve(BaseModel):
    application_ids: Annotated[list[str], Field(min_length=1, max_length=200)]


class ApplicationEdit(BaseModel):
    subject: Annotated[str, Field(min_length=3, max_length=200)]
    body: Annotated[str, Field(min_length=20, max_length=8000)]


class PaymentCreate(BaseModel):
    session_id: str
    product: Literal["apply_all", "simulator", "bundle"]


class Scenario(BaseModel):
    job_id: str
    salary: Annotated[float, Field(ge=0, le=1e9)]
    rent: Annotated[float, Field(ge=0, le=1e9)]
    living: Annotated[float, Field(ge=0, le=1e9)]
    transport: Annotated[float, Field(ge=0, le=1e9)]
    commute_minutes: Annotated[float, Field(ge=0, le=240)]
    office_days: Annotated[int, Field(ge=0, le=7)]
    hours_week: Annotated[float, Field(ge=1, le=100)]
    growth_pct: Annotated[float, Field(ge=0, le=50)]


class Common(BaseModel):
    years: Annotated[int, Field(ge=1, le=5)] = 3
    initial_savings: Annotated[float, Field(ge=0, le=1e12)] = 5_000_000
    family_support: Annotated[float, Field(ge=0, le=1e9)] = 0
    inflation_pct: Annotated[float, Field(ge=0, le=20)] = 3


class SimulationCreate(BaseModel):
    session_id: str
    job_ids: Annotated[list[str], Field(min_length=1, max_length=3)]


class SimulationProject(BaseModel):
    scenarios: Annotated[list[Scenario], Field(min_length=1, max_length=3)]
    common: Common


class StoryStart(BaseModel):
    job_id: str


class StoryChoose(BaseModel):
    chapter: Annotated[int, Field(ge=0, le=10)]
    choice: Annotated[int, Field(ge=0, le=5)]


class SettingsUpdate(BaseModel):
    name: Annotated[str, Field(max_length=80)] | None = None
    phone: Annotated[str, Field(pattern=r"^(\d{8,15})?$")] | None = None
    wa_opt_in: bool | None = None


class PushKeys(BaseModel):
    p256dh: Annotated[str, Field(max_length=300)]
    auth: Annotated[str, Field(max_length=100)]


class PushSubscription(BaseModel):
    endpoint: Annotated[str, Field(max_length=1000)]
    keys: PushKeys
