"""Kamus kecil untuk mode simulasi (tanpa Gemini)."""
import re

ALIASES: dict[str, list[str]] = {
    "SQL": ["sql", "mysql"], "PostgreSQL": ["postgresql", "postgres"], "Python": ["python"],
    "Excel": ["excel", "spreadsheet"], "Tableau": ["tableau"], "Power BI": ["power bi", "powerbi"],
    "Looker Studio": ["looker studio", "data studio"], "Google Analytics": ["google analytics", "ga4"],
    "Statistik": ["statistik", "statistika", "statistics"], "A/B Testing": ["a/b testing", "ab testing"],
    "dbt": ["dbt"], "Airflow": ["airflow"], "BigQuery": ["bigquery"],
    "Machine Learning": ["machine learning", "scikit-learn", "tensorflow", "pytorch"],
    "JavaScript": ["javascript"], "TypeScript": ["typescript"], "React Native": ["react native"],
    "React": ["react", "react.js", "reactjs"], "HTML": ["html"], "CSS": ["css", "tailwind"], "PHP": ["php", "laravel"],
    "Node.js": ["node.js", "nodejs", "express.js"], "Go": ["golang"], "Java": ["java", "spring boot"],
    "Kotlin": ["kotlin"], "Docker": ["docker"], "Kubernetes": ["kubernetes"], "Linux": ["linux"],
    "AWS": ["aws", "amazon web services"], "REST API": ["rest api", "restful", "fastapi"],
    "Git": ["git", "github", "gitlab"], "Test Automation": ["test automation", "selenium", "cypress", "playwright"],
    "Figma": ["figma"], "User Research": ["user research", "riset pengguna", "usability testing"],
    "Prototyping": ["prototyping", "prototype", "prototipe"], "Design System": ["design system"],
    "Adobe Illustrator": ["illustrator"], "Adobe Photoshop": ["photoshop"], "Canva": ["canva"],
    "Copywriting": ["copywriting", "content writing", "penulisan konten"], "SEO": ["seo"],
    "Google Ads": ["google ads"], "Social Media": ["social media", "media sosial"], "CRM": ["crm", "hubspot", "salesforce"],
    "Product Management": ["product management", "product manager", "manajemen produk"],
    "Project Management": ["project management", "manajemen proyek"], "Scrum": ["scrum", "agile"],
    "Akuntansi": ["akuntansi", "accounting"], "Pajak": ["pajak", "perpajakan"],
    "Financial Modeling": ["financial modeling"], "Rekrutmen": ["rekrutmen", "recruitment"],
    "Komunikasi": ["komunikasi", "communication"], "Negosiasi": ["negosiasi", "negotiation"],
    "Supply Chain": ["supply chain", "rantai pasok"], "Quality Control": ["quality control", "pengendalian mutu"],
    "HACCP": ["haccp"], "Agronomi": ["agronomi", "agronomy"],
}
PATTERNS = {
    skill: re.compile(r"(?<![\w.])(?:" + "|".join(re.escape(a) for a in names) + r")(?!\w)", re.I)
    for skill, names in ALIASES.items()
}
STOPWORDS = {"dan", "di", "untuk", "the", "of", "staff", "senior", "junior", "remote"}


# Istilah pencarian berbahasa Indonesia dan padanannya pada judul lowongan berbahasa Inggris.
SYNONYMS = {
    "analis": ["analyst", "analytics"], "analyst": ["analytics"], "akuntan": ["accountant", "accounting"], "akuntansi": ["accounting", "accountant"],
    "keuangan": ["finance", "financial"], "pajak": ["tax"], "pemasaran": ["marketing"], "penjualan": ["sales"],
    "desainer": ["designer", "design"], "pengembang": ["developer", "engineer"], "programmer": ["developer", "engineer"],
    "developer": ["engineer"], "insinyur": ["engineer"], "teknisi": ["technician", "engineering"],
    "manajer": ["manager"], "magang": ["intern", "internship"], "hukum": ["legal"], "operasional": ["operations"],
    "sdm": ["hr", "people", "talent"], "rekrutmen": ["recruitment", "recruiter", "talent"],
    "pelanggan": ["customer"], "gudang": ["warehouse"], "koki": ["chef", "cook"], "juru": [], "masak": ["chef", "cook"],
    "pelayan": ["waiter", "waitress"], "resepsionis": ["receptionist"], "kasir": ["cashier"],
    "keamanan": ["security"], "produk": ["product"], "proyek": ["project"], "bisnis": ["business"],
}


def title_match(title: str, text: str) -> float:
    """Bagian kata pencarian yang muncul di teks, termasuk padanannya."""
    want, have = words(title), words(text)
    return sum(bool({w, *SYNONYMS.get(w, [])} & have) for w in want) / max(len(want), 1)


def find_skills(text: str) -> dict[str, str]:
    """Keterampilan yang tertulis di teks beserta baris buktinya."""
    found: dict[str, str] = {}
    for line in text.splitlines():
        for skill, pattern in PATTERNS.items():
            if skill not in found and pattern.search(line):
                found[skill] = line.strip()[:300]
    return found


def words(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9+#]+", text.lower()) if w not in STOPWORDS and len(w) > 1}
