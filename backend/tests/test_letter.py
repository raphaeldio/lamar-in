"""Format baku surat: bagian wajib selalu ada, tanpa data karangan atau kebocoran biodata ke model."""
from datetime import date

import pytest

from app.letter import NO_COMPANY, compose, enclosures, style_sample
from app.schemas import Experience, LetterParts, Profile, Skill
from app.services.ai import SimulatedAI, work_profile

JOB = {"title": "Data Analyst", "company": "PT Maju Jaya", "source": "Jooble", "skills": ["SQL"]}
FULL = Profile(
    name="Nadia Pramesti", city="Jakarta", education="S1 Statistika", birth="Bogor, 7 April 2001", gender="Perempuan",
    address="Jalan Melati 5", phone="081200000000", email="nadia@mail.example", marital_status="Belum menikah",
    years_experience=3, skills=[Skill(name="SQL")],
    experiences=[Experience(title="Data Analyst", company="Toko Lestari", period="2023 - 2026")])
DOCS = [{"kind": "cv", "filename": "CV.pdf"}, {"kind": "certificate", "filename": "Ijazah S1.pdf"},
        {"kind": "certificate", "filename": "google.pdf"}]
TODAY = date(2027, 1, 1)


@pytest.mark.asyncio
@pytest.mark.parametrize("tone", ["", "formal", "warm", "brief"])
async def test_every_required_part_in_order(tone):
    parts = await SimulatedAI().draft(FULL, JOB, {"tone": tone, "samples": []})
    body = compose(FULL, JOB, parts, DOCS, tone, TODAY).body
    wanted = [
        "Jakarta, 1 Januari 2027", "Kepada Yth.\nHRD PT Maju Jaya", "Halo Bapak/Ibu," if tone == "warm" else "Dengan hormat,",
        "dari Jooble mengenai lowongan kerja di PT Maju Jaya", "posisi Data Analyst", "Nama: Nadia Pramesti",
        "Tempat, tanggal lahir: Bogor, 7 April 2001", "Jenis kelamin: Perempuan", "Pendidikan terakhir: S1 Statistika",
        "Alamat: Jalan Melati 5", "No. HP: 081200000000", "Email: nadia@mail.example", "Status perkawinan: Belum menikah",
        "1. Data Analyst, Toko Lestari (2023 - 2026)", "Keterampilan saya", "1. Curriculum Vitae\n2. Sertifikat\n3. Ijazah",
        "wawancara", "saya ucapkan terima kasih", "Salam hangat," if tone == "warm" else "Hormat saya,"]
    places = [body.index(w) for w in wanted]
    assert places == sorted(places) and body.endswith("Nadia Pramesti")


def test_unknown_data_is_left_out():
    parts = LetterParts(motivation="m" * 20, strengths="s" * 20, closing="c" * 20)
    body = compose(Profile(name="Budi"), {**JOB, "company": NO_COMPANY}, parts, [], today=TODAY).body
    assert body.startswith("1 Januari 2027") and "Bapak/Ibu HRD" in body and NO_COMPANY not in body
    for absent in ("Alamat", "Status perkawinan", "pengalaman bekerja", "lampirkan", "None"):
        assert absent not in body


def test_enclosures_list_only_real_files():
    assert enclosures([{"kind": "certificate", "filename": f} for f in ("a.pdf", "b.pdf")]) == ["Sertifikat (2 berkas)"]


@pytest.mark.asyncio
async def test_private_data_never_reaches_the_model():
    parts = LetterParts(motivation="m" * 20, strengths="Saya menguasai SQL dengan baik.", closing="c" * 20)
    body = compose(FULL, JOB, parts, DOCS, today=TODAY).body
    for text in (str(work_profile(FULL)), style_sample(body)):
        for secret in ("Bogor", "Perempuan", "Melati", "0812", "nadia@", "Belum menikah"):
            assert secret not in text
    assert "Saya menguasai SQL dengan baik." in style_sample(body)
