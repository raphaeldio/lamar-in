"""Membuat data contoh: lowongan fiktif, estimasi biaya kota, dan CV contoh.

Jalankan: uv run python scripts/generate_data.py
Semua perusahaan fiktif dan memakai domain .example yang tidak bisa menerima email.
"""
import json
from pathlib import Path

from fpdf import FPDF

DATA = Path(__file__).resolve().parent.parent / "app" / "data"

# Estimasi kasar per bulan (rupiah) untuk satu orang. Dapat diubah pengguna di simulator.
CITIES = {
    "Jakarta": {"rent": 2_200_000, "living": 3_300_000, "transport": 600_000, "commute_minutes": 60},
    "Tangerang": {"rent": 1_700_000, "living": 2_900_000, "transport": 600_000, "commute_minutes": 55},
    "Bogor": {"rent": 1_200_000, "living": 2_500_000, "transport": 450_000, "commute_minutes": 35},
    "Bandung": {"rent": 1_300_000, "living": 2_600_000, "transport": 400_000, "commute_minutes": 35},
    "Yogyakarta": {"rent": 950_000, "living": 2_100_000, "transport": 300_000, "commute_minutes": 25},
    "Surabaya": {"rent": 1_500_000, "living": 2_700_000, "transport": 450_000, "commute_minutes": 35},
    "Semarang": {"rent": 1_100_000, "living": 2_300_000, "transport": 350_000, "commute_minutes": 25},
    "Denpasar": {"rent": 1_700_000, "living": 2_900_000, "transport": 400_000, "commute_minutes": 30},
}

# judul, perusahaan, kota, mode, gaji juta (min, maks), tahun, keterampilan, sertifikat, jam/minggu, punya email
ROLES = {
    "Data": [
        ("Data Analyst", "Nusantara Retail", "Jakarta", "hybrid", (9, 13), 2, "SQL, Python, Tableau, Excel", "Google Data Analytics", 42, 1),
        ("Product Data Analyst", "Kopi Senja Digital", "Jakarta", "hybrid", (11, 15), 2, "SQL, Python, A/B Testing, Statistik", "Google Data Analytics", 45, 1),
        ("Business Intelligence Analyst", "Arunika Bank", "Jakarta", "onsite", (10, 14), 3, "SQL, Power BI, Excel, Statistik", "", 44, 1),
        ("Data Analyst", "Laut Biru Logistik", "Surabaya", "onsite", (7, 10), 2, "SQL, Excel, Power BI", "", 42, 1),
        ("Marketing Data Analyst", "Rimba Commerce", "Bandung", "hybrid", (8, 11), 1, "SQL, Google Analytics, Looker Studio, Excel", "Google Data Analytics", 40, 1),
        ("Data Analyst (Remote)", "Cakrawala Edu", "Yogyakarta", "remote", (8, 12), 2, "SQL, Python, Looker Studio", "", 40, 1),
        ("Growth Analyst", "Sagara Pay", "Jakarta", "hybrid", (12, 17), 3, "SQL, Python, A/B Testing, Tableau", "", 48, 1),
        ("Operations Analyst", "Tani Makmur Tech", "Bogor", "hybrid", (7, 10), 1, "SQL, Excel, Statistik", "", 41, 0),
        ("Reporting Analyst", "Sehat Bersama", "Tangerang", "onsite", (7, 9), 2, "Excel, SQL, Tableau", "Google Data Analytics", 42, 1),
        ("Senior Data Analyst", "Meridian Travel", "Denpasar", "hybrid", (15, 20), 5, "SQL, Python, Tableau, dbt", "", 43, 1),
        ("Data Scientist", "Arunika Bank", "Jakarta", "hybrid", (16, 23), 3, "Python, SQL, Machine Learning, Statistik", "", 44, 1),
        ("Data Engineer", "Sagara Pay", "Jakarta", "remote", (17, 25), 3, "Python, SQL, Airflow, Docker, BigQuery", "", 44, 1),
        ("Analytics Engineer", "Kopi Senja Digital", "Jakarta", "hybrid", (15, 21), 3, "SQL, dbt, BigQuery, Python", "", 44, 0),
    ],
    "Perangkat lunak": [
        ("Frontend Developer", "Cakrawala Edu", "Yogyakarta", "remote", (8, 13), 2, "JavaScript, TypeScript, React, CSS", "", 40, 1),
        ("React Native Developer", "Sagara Pay", "Jakarta", "hybrid", (12, 18), 2, "React Native, TypeScript, JavaScript, Git", "", 45, 1),
        ("Frontend Engineer", "Rimba Commerce", "Bandung", "hybrid", (10, 15), 2, "React, TypeScript, CSS, Git", "", 42, 1),
        ("Web Developer", "Laut Biru Logistik", "Surabaya", "onsite", (6, 9), 1, "JavaScript, HTML, CSS, PHP", "", 43, 1),
        ("UI Engineer", "Kopi Senja Digital", "Jakarta", "hybrid", (12, 17), 3, "React, TypeScript, CSS, Figma", "", 44, 0),
        ("Backend Developer", "Nusantara Retail", "Jakarta", "hybrid", (11, 16), 2, "Python, SQL, Docker, REST API", "", 44, 1),
        ("Backend Engineer (Go)", "Meridian Travel", "Denpasar", "remote", (14, 21), 3, "Go, PostgreSQL, Docker, REST API", "", 42, 1),
        ("Python Developer", "Tani Makmur Tech", "Bogor", "hybrid", (9, 13), 1, "Python, REST API, SQL, Git", "", 40, 1),
        ("Java Developer", "Arunika Bank", "Jakarta", "onsite", (12, 17), 2, "Java, SQL, REST API, Git", "", 45, 1),
        ("Full Stack Developer", "Sehat Bersama", "Tangerang", "hybrid", (11, 16), 2, "JavaScript, React, Node.js, SQL", "", 43, 1),
        ("DevOps Engineer", "Sagara Pay", "Jakarta", "remote", (17, 26), 3, "Docker, Kubernetes, Linux, AWS", "AWS", 44, 1),
        ("QA Engineer", "Rimba Commerce", "Bandung", "hybrid", (7, 11), 1, "Test Automation, JavaScript, Git", "", 41, 1),
        ("Android Developer", "Nusantara Retail", "Jakarta", "hybrid", (11, 17), 2, "Kotlin, Git, REST API", "", 44, 0),
        ("Machine Learning Engineer", "Cakrawala Edu", "Yogyakarta", "remote", (15, 23), 3, "Python, Machine Learning, Docker, SQL", "", 42, 1),
    ],
    "Desain & produk": [
        ("UI/UX Designer", "Kopi Senja Digital", "Jakarta", "hybrid", (9, 14), 2, "Figma, User Research, Prototyping", "", 43, 1),
        ("Product Designer", "Sagara Pay", "Jakarta", "hybrid", (13, 20), 3, "Figma, User Research, Design System", "", 45, 1),
        ("UX Researcher", "Cakrawala Edu", "Yogyakarta", "remote", (9, 14), 2, "User Research, Statistik, Figma", "", 40, 1),
        ("Graphic Designer", "Meridian Travel", "Denpasar", "onsite", (5, 8), 1, "Adobe Illustrator, Adobe Photoshop, Copywriting", "", 42, 1),
        ("Associate Product Manager", "Rimba Commerce", "Bandung", "hybrid", (10, 15), 1, "Product Management, SQL, User Research", "", 45, 1),
        ("Product Manager", "Nusantara Retail", "Jakarta", "hybrid", (17, 26), 3, "Product Management, A/B Testing, SQL", "", 47, 1),
        ("Product Owner", "Arunika Bank", "Jakarta", "onsite", (15, 22), 3, "Product Management, Scrum, SQL", "Scrum", 45, 0),
        ("Project Manager", "Laut Biru Logistik", "Surabaya", "onsite", (10, 15), 3, "Project Management, Excel, Scrum", "Scrum", 44, 1),
        ("Scrum Master", "Sehat Bersama", "Tangerang", "hybrid", (13, 19), 3, "Scrum, Project Management, Komunikasi", "Scrum", 43, 1),
    ],
    "Pemasaran": [
        ("Digital Marketing Specialist", "Rimba Commerce", "Bandung", "hybrid", (6, 10), 1, "Google Analytics, SEO, Google Ads", "", 42, 1),
        ("SEO Specialist", "Meridian Travel", "Denpasar", "remote", (6, 10), 1, "SEO, Google Analytics, Copywriting", "", 40, 1),
        ("Social Media Specialist", "Kopi Senja Digital", "Jakarta", "hybrid", (6, 9), 1, "Social Media, Copywriting, Canva", "", 44, 1),
        ("Content Writer", "Cakrawala Edu", "Yogyakarta", "remote", (4, 7), 0, "Copywriting, SEO", "", 38, 1),
        ("Performance Marketing", "Sagara Pay", "Jakarta", "hybrid", (10, 16), 2, "Google Ads, Google Analytics, Excel", "", 46, 1),
        ("Brand Executive", "Nusantara Retail", "Jakarta", "onsite", (7, 11), 2, "Social Media, Komunikasi, Project Management", "", 45, 0),
        ("CRM Specialist", "Sehat Bersama", "Tangerang", "hybrid", (7, 11), 1, "CRM, Excel, Copywriting", "", 42, 1),
    ],
    "Keuangan & umum": [
        ("Staff Akuntansi", "Laut Biru Logistik", "Surabaya", "onsite", (5, 8), 1, "Akuntansi, Excel, Pajak", "Brevet Pajak", 43, 1),
        ("Finance Analyst", "Arunika Bank", "Jakarta", "onsite", (9, 14), 2, "Excel, Akuntansi, Financial Modeling", "", 46, 1),
        ("Staff Pajak", "Nusantara Retail", "Jakarta", "onsite", (7, 10), 2, "Pajak, Akuntansi, Excel", "Brevet Pajak", 44, 1),
        ("HR Generalist", "Tani Makmur Tech", "Bogor", "onsite", (6, 9), 2, "Rekrutmen, Komunikasi, Excel", "", 42, 1),
        ("Talent Acquisition", "Sagara Pay", "Jakarta", "hybrid", (8, 12), 2, "Rekrutmen, Komunikasi", "", 44, 1),
        ("Customer Service", "Meridian Travel", "Denpasar", "onsite", (4, 6), 0, "Komunikasi, CRM", "", 44, 1),
        ("Customer Success", "Cakrawala Edu", "Yogyakarta", "remote", (6, 10), 1, "Komunikasi, CRM, Excel", "", 41, 1),
        ("Sales Executive", "Rimba Commerce", "Bandung", "onsite", (5, 10), 1, "Komunikasi, CRM, Negosiasi", "", 46, 1),
        ("Admin Operasional", "Sehat Bersama", "Tangerang", "onsite", (4, 6), 0, "Excel, Komunikasi", "", 42, 1),
        ("Supply Chain Analyst", "Laut Biru Logistik", "Semarang", "onsite", (7, 11), 2, "Excel, SQL, Supply Chain", "", 43, 1),
        ("Quality Control", "Tani Makmur Tech", "Semarang", "onsite", (5, 8), 1, "Quality Control, Excel", "", 44, 1),
        ("Agronomis Lapangan", "Tani Makmur Tech", "Bogor", "onsite", (5, 8), 1, "Agronomi, Komunikasi", "", 45, 1),
        ("Penjamin Mutu Pangan", "Nusantara Retail", "Bogor", "onsite", (6, 9), 1, "Quality Control, HACCP", "HACCP", 43, 1),
    ],
}


def build_jobs() -> list[dict]:
    jobs = []
    for field, rows in ROLES.items():
        for title, company, city, mode, salary, years, skills, cert, hours, has_email in rows:
            index = len(jobs) + 1
            slug = company.lower().replace(" ", "")
            skill_list = [s.strip() for s in skills.split(",")]
            jobs.append({
                "id": f"job-{index:03d}", "title": title, "company": company, "field": field, "city": city,
                "work_mode": mode, "salary_min": salary[0] * 1_000_000, "salary_max": salary[1] * 1_000_000,
                "min_years": years, "skills": skill_list, "credentials": [cert] if cert else [],
                "hours_week": hours,
                "description": f"{company} mencari {title} untuk tim {field.lower()} di {city}. "
                               f"Keseharian Anda memakai {', '.join(skill_list[:-1])} dan {skill_list[-1]}, "
                               f"dengan pengalaman minimal {years} tahun.",
                "email": f"karier@{slug}.example" if has_email else "",
                "url": f"https://karier.{slug}.example/lowongan/{index}",
                "source": "contoh",
            })
    return jobs


def pdf(path: Path, title: str, blocks: list[tuple[str, list[str]]]) -> None:
    doc = FPDF()
    doc.add_page()
    doc.set_margins(20, 20)
    doc.set_y(20)
    doc.set_font("Helvetica", "B", 20)
    doc.multi_cell(0, 10, title, new_x="LMARGIN", new_y="NEXT")
    for heading, lines in blocks:
        doc.ln(3)
        if heading:
            doc.set_font("Helvetica", "B", 12)
            doc.multi_cell(0, 7, heading, new_x="LMARGIN", new_y="NEXT")
        doc.set_font("Helvetica", "", 11)
        for line in lines:
            doc.multi_cell(0, 6, line, new_x="LMARGIN", new_y="NEXT")
    doc.output(str(path))


def main() -> None:
    DATA.mkdir(parents=True, exist_ok=True)
    (DATA / "jobs.json").write_text(json.dumps(build_jobs(), ensure_ascii=False, indent=1), encoding="utf-8")
    (DATA / "cities.json").write_text(json.dumps(CITIES, ensure_ascii=False, indent=1), encoding="utf-8")
    sample = DATA / "sample"
    sample.mkdir(exist_ok=True)
    pdf(sample / "CV-Nadia-Pramesti.pdf", "Nadia Pramesti", [
        ("", ["Data Analyst", "Jakarta | nadia.pramesti@mail.example | 081200000000"]),
        ("Pengalaman", [
            "Data Analyst, Toko Lestari (2023 - 2026)",
            "- Membangun dashboard penjualan 40 toko dengan SQL dan Tableau.",
            "- Merancang A/B Testing halaman checkout dan menganalisisnya dengan Python.",
            "Junior Analyst, Studio Angka (2022 - 2023)",
            "- Menyusun laporan mingguan di Excel dan Power BI.",
        ]),
        ("Pendidikan", ["S1 Statistika, Universitas Contoh (2018 - 2022)"]),
        ("Keterampilan", ["SQL, Python, Excel, Tableau, Power BI, Looker Studio, Google Analytics, Statistik"]),
    ])
    pdf(sample / "Sertifikat-Data-Analytics.pdf", "Sertifikat Kelulusan", [
        ("", ["Diberikan kepada Nadia Pramesti", "Sertifikat: Google Data Analytics (dokumen contoh)", "Tahun 2023"]),
    ])
    print(len(build_jobs()), "lowongan")


if __name__ == "__main__":
    main()
