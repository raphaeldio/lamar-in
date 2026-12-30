"""Naskah cerita tetap untuk mode simulasi."""
from ..schemas import Chapter, Effects, StoryChoice


def choice(label: str, **effects) -> StoryChoice:
    return StoryChoice(label=label, effects=Effects(**effects))


def epilogue(job: dict, history: list[dict], outlook: dict) -> Chapter:
    picked = "; ".join(h["choice"][0].lower() + h["choice"][1:] for h in history)
    money = "masih menyisihkan uang tiap bulan" if outlook["monthly_left"] >= 0 else "harus menutup kekurangan tiap bulan"
    mood = "cukup tenang" if outlook["stress"] < 45 else "sering lelah"
    return Chapter(title="Melihat ke belakang", text=(
        f"Jalan yang Anda pilih: {picked}. Kini Anda {money} dan {mood}, dengan sekitar {outlook['free_hours']:.0f} jam "
        f"luang per minggu. {job['company']} bukan jawaban untuk semuanya, tetapi Anda tahu apa yang ditukar untuk "
        "sampai di sini."))


def scripted_chapter(job: dict, number: int, total: int, history: list[dict], outlook: dict) -> Chapter:
    if number > total:
        return epilogue(job, history, outlook)
    company, title, city = job["company"], job["title"], job.get("city") or "kota baru"
    remote = job.get("work_mode") == "remote"
    opening = ("Meja makan Anda berubah menjadi kantor, dan rapat pagi dimulai sebelum kopi habis. " if remote else
               f"Anda masih menghafal rute ke kantor di {city} dan nama orang di sebelah meja. ")
    scenes = [
        Chapter(title="Minggu pertama", text=(
            f"Hari pertama sebagai {title} di {company}. {opening}Tim ramah, tetapi semua orang bergerak cepat. "
            "Sebelum pulang, Anda memikirkan satu hal yang akan menentukan bulan-bulan berikutnya: bagaimana Anda "
            "mengatur hidup di sekitar pekerjaan ini."), choices=[
                choice("Sewa meja di coworking space" if remote else "Sewa tempat yang lebih dekat dan nyaman",
                       savings=-9_000_000, free_hours=5, stress=-8),
                choice("Bertahan hemat dan membangun dana darurat", savings=6_000_000, free_hours=-2, stress=4),
                choice("Bekerja lebih lama untuk cepat menguasai pekerjaan", free_hours=-6, stress=9, career=8)]),
        Chapter(title="Proyek yang diperebutkan", text=(
            "Enam bulan berlalu. Atasan Anda membuka proyek yang akan dilihat direksi, lalu menoleh ke arah Anda. "
            "Tenggatnya bertepatan dengan acara keluarga yang sudah lama direncanakan. Rekan Anda, yang juga berminat, "
            "menunggu jawaban Anda."), choices=[
                choice("Ambil proyek dan pimpin sendiri", income_pct=5, free_hours=-5, stress=12, career=14),
                choice("Bagi dua dengan rekan Anda", free_hours=-2, stress=4, career=7),
                choice("Lewatkan dan hadir untuk keluarga", free_hours=3, stress=-7, career=-3)]),
        Chapter(title="Tawaran di kotak masuk", text=(
            "Seorang perekrut menulis: posisi serupa, gaji lebih tinggi, perusahaan yang belum pernah Anda dengar. "
            f"Di {company}, Anda baru saja dipercaya membimbing anak magang. Malam itu Anda membuka catatan keuangan "
            "dan kalender, mencoba jujur tentang apa yang sebenarnya kurang."), choices=[
                choice("Pakai tawaran itu untuk menegosiasikan gaji", income_pct=8, stress=6, career=3),
                choice("Ambil kursus bersertifikat dan naik jalur", savings=-7_000_000, free_hours=-3, stress=3, career=13),
                choice("Tetap tinggal dan menjaga ritme", free_hours=2, stress=-6, career=2)]),
        Chapter(title="Hal yang tidak direncanakan", text=(
            "Orang tua Anda menelepon. Ada perbaikan rumah yang tidak bisa ditunda, dan suara mereka berusaha terdengar "
            "ringan. Pekan yang sama, kantor menawarkan lembur berbayar selama sebulan. Anda menatap angka tabungan "
            "lebih lama dari biasanya."), choices=[
                choice("Bantu dari tabungan", savings=-12_000_000, stress=-3),
                choice("Ambil lembur untuk menutup biaya", savings=-4_000_000, free_hours=-5, stress=11, career=3),
                choice("Bagi biaya dengan saudara dan pulang membantu", savings=-5_000_000, free_hours=-1, stress=2)]),
    ]
    return scenes[(number - 1) % len(scenes)]
