#!/usr/bin/env python3
"""Збирає research/index-methods.md з items.tsv і розборів у research/methods/NN-*.md.

Рядок items.tsv: номер, рядок ideas.md (або «поза файлом»), назва, файл розбору.
У розборі пункт починається рядком «### M-### · Назва». Обов'язкові частини:
рішення, як працює, докази, критика, джерела і висновок для програми.
Для пунктів із ideas.md потрібна ще перевірка чернетки. Якщо чогось бракує,
пункт дістає статус «неповний», а скрипт завершується з помилкою.
"""
import pathlib, re, sys

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE.parent / "index-methods.md"
PARTS = {
    "01-systems.md": "Частина 1. Системи організації справ",
    "02-priorities.md": "Частина 1. Пріоритети",
    "03-time-focus.md": "Частина 1. Час і зосередженість",
    "04-procrastination.md": "Частина 1. Початок і звички",
    "05-traditional-pm.md": "Частина 2. Класичне управління проєктами",
    "06-agile.md": "Частина 2. Гнучкі методи",
    "07-product-ops.md": "Частина 2. Продуктові й операційні",
    "08-scaled.md": "Частина 2. Масштабовані",
    "09-goals.md": "Частина 3. Системи цілей",
    "10-systems-thinking.md": "Частина 3. Системне мислення",
    "11-people.md": "Частина 3. Люди й самоорганізація",
    "12-laws.md": "Частина 4. Закони",
    "13-synthesis.md": "Частина 4. Конструктор власної методології",
    "14-beyond.md": "Знайдене понад файл",
}
NEED = ("**Рішення", "**Як працює.**", "**Докази.**", "**Критика й межі.**", "**Джерела.**")
TAKE = ("**Що беремо.**", "**Чому не беремо.**")


def slug(h):
    """Якір заголовка так, як його робить GitHub."""
    return re.sub(r"[^\w\- ]", "", h.strip().lower()).replace(" ", "-")


def verdict(line):
    t = line.replace("**", "").replace("Рішення:", "", 1).strip()
    return t[:1].upper() + t[1:]


def kind(v):
    low = v.lower()
    if low.startswith("не брати"):
        return "Ні"
    if low.startswith("частково"):
        return "Змінити"
    return "Взяти"


def main():
    rows = [l.split("\t") for l in (HERE / "items.tsv").read_text(encoding="utf-8").splitlines() if l.strip()]
    ids = [r[0] for r in rows]
    bad = []
    if len(ids) != len(set(ids)):
        bad.append("повтор номерів у items.tsv")
    found = {}
    for f in PARTS:
        text = (HERE / f).read_text(encoding="utf-8")
        for block in re.split(r"(?m)^(?=### )", text)[1:]:
            head = block.splitlines()[0][4:]
            block = re.split(r"(?m)^## ", block)[0]
            m = re.match(r"(M-\d+) · (.+)", head)
            if not m:
                bad.append(f"{f}: дивний заголовок {head}")
                continue
            i = m.group(1)
            if i in found:
                bad.append(f"повтор розбору {i}")
            line = next((l for l in block.splitlines() if l.startswith("**Рішення")), "")
            src = block.split("**Джерела.**", 1)[1] if "**Джерела.**" in block else ""
            found[i] = dict(file=f, name=m.group(2), anchor=slug(head), verdict=verdict(line) if line else "",
                            links=len(re.findall(r"\]\(https?://", src)), block=block)
    for i in sorted(set(found) - set(ids)):
        bad.append(f"{i}: розбір є, рядка в items.tsv немає")
    out, cur, done, count = [], None, 0, {"Взяти": 0, "Змінити": 0, "Ні": 0}
    warn = []
    for i, line, name, file in rows:
        if file != cur:
            cur = file
            out += ["", f"## {PARTS[file]}", "", "| № | Рядок ideas.md | Пункт | Статус | Вердикт | Рішення | Розбір |",
                    "|:--|:--|:--|:--|:--|:--|:--|"]
        s = found.get(i)
        miss = ["розбору немає"] if not s else [p.strip("*") for p in NEED if p not in s["block"]]
        if s and not any(t in s["block"] for t in TAKE):
            warn.append(f"{i}: немає окремого висновку «Що беремо»")
        if s and s["links"] == 0:
            miss.append("посилання")
        if s and s["file"] != file:
            miss.append(f"лежить у {s['file']}")
        if s and line != "поза файлом" and "**Перевірка ideas.md.**" not in s["block"]:
            warn.append(f"{i}: немає перевірки чернетки")
        if miss:
            bad.append(f"{i}: бракує {', '.join(miss)}")
            out.append(f"| {i} | {line} | {name} | неповний |  |  |  |")
            continue
        done += 1
        k = kind(s["verdict"])
        count[k] += 1
        v = s["verdict"].replace("|", "\\|")
        out.append(f"| {i} | {line} | {name} | досліджено | {k} | {v} | [{file[:-3]}](methods/{file}#{s['anchor']}) |")
    beyond = sum(1 for r in rows if r[1] == "поза файлом")
    top = [
        "# Перелік методів: друга половина ideas.md (рядки 134–279)", "",
        "Файл збирає `python3 research/methods/build_index.py`. Правити треба `methods/items.tsv` і розбори в `methods/`, а не цей файл.", "",
        f"Пунктів: {len(rows)}, з них {len(rows) - beyond} із ideas.md і {beyond} знайдено понад файл. Досліджено: {done}. Не досліджено: {len(rows) - done}.", "",
        f"Вердикти: взяти {count['Взяти']}, змінити {count['Змінити']}, ні {count['Ні']}. Значення слів пояснює легенда в [INDEX.md](INDEX.md); «змінити» відповідає слову «частково» в розборах.", "",
        "Підсумок із набором правил для програми: [methods/SUMMARY.md](methods/SUMMARY.md).",
    ]
    OUT.write_text("\n".join(top + out) + "\n", encoding="utf-8")
    print(f"{done}/{len(rows)}", count)
    for w in warn:
        print("увага:", w)
    if bad:
        print("\n".join("ПОМИЛКА: " + b for b in bad))
        sys.exit(1)


main()
