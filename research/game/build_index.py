#!/usr/bin/env python3
"""Збирає research/index-game.md з items.tsv і розборів у research/game/*.md.

Рядок items.tsv: номер, назва, розділ ideas.md, файл розбору (без .md).
У файлі розбору пункт починається рядком «### <номер> ...» і має рядок
«**Вердикт:** ...». Немає такого розділу: статус «не досліджено».
"""
import pathlib, re, sys

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE.parent / "index-game.md"
MARKS = ("взяти", "змінити", "частково", "пізніше", "ні", "довідка")


def slug(h):
    h = re.sub(r"[^\w\- ]", "", h.strip().lower())
    return h.replace(" ", "-")


def sections():
    found = {}
    for f in sorted(HERE.glob("*.md")):
        cur = None
        for line in f.read_text(encoding="utf-8").splitlines():
            m = re.match(r"^###\s+(\d+\.\d+)\s+(.*)$", line)
            if m:
                cur = m.group(1)
                if cur in found:
                    sys.exit(f"Повтор пункту {cur}: {f.name} і {found[cur]['file']}")
                head = line[3:].strip()
                found[cur] = dict(file=f.name, anchor=slug(head), verdict="", links=0)
            elif line.startswith("#"):
                cur = None
            elif cur:
                if line.startswith("**Вердикт:**"):
                    found[cur]["verdict"] = line.split("**Вердикт:**", 1)[1].strip()
                found[cur]["links"] += len(re.findall(r"\]\(https?://|\[[a-z][\w-]*\]", line))
    return found


SEC = {
    "§1": "1. Об’єкти", "§2": "2. Атрибути картки", "§3": "3. Дії над картками",
    "§4": "4. Фоновий рушій", "§5": "5. Розподіл технологій", "§6": "6. Відкриті вузли",
    "§7": "7. Поради", "§8": "8. Ігри-референси",
    "+ігри": "9. Додано дослідженням: інші ігри",
    "+програми": "10. Додано дослідженням: ігрові планувальники",
    "+люди": "11. Додано дослідженням: люди, етика, доступність",
    "+техніка": "12. Додано дослідженням: безкоштовний технічний шлях",
}


def main():
    found = sections()
    rows = [l.split("\t") for l in (HERE / "items.tsv").read_text(encoding="utf-8").splitlines() if l.strip()]
    ids = [r[0] for r in rows]
    assert len(ids) == len(set(ids)), "повтор номерів"
    extra = set(found) - set(ids)
    if extra:
        sys.exit(f"Є розбір без рядка в items.tsv: {sorted(extra)}")
    done = sum(1 for i in ids if i in found and found[i]["verdict"])
    out = [
        "# Перелік пунктів: ігрова половина ideas.md (розділи 1–8)", "",
        "Файл збирає `python3 research/game/build_index.py`. Руками правити треба `game/items.tsv` та розбори в `game/`, а не цей файл.", "",
        f"Пунктів: {len(ids)}. Досліджено: {done}. Не досліджено: {len(ids) - done}.", "",
    ]
    cur = None
    for i, name, sec, _ in rows:
        if sec != cur:
            cur = sec
            out += ["", f"## {SEC.get(sec, sec)}", "", "| № | Пункт | Статус | Вердикт | Розбір |", "|:--|:--|:--|:--|:--|"]
        s = found.get(i)
        if s and s["verdict"]:
            out.append(f"| {i} | {name} | досліджено | {s['verdict']} | [{s['file'][:-3]}](game/{s['file']}#{s['anchor']}) |")
        else:
            out.append(f"| {i} | {name} | не досліджено |  |  |")
    OUT.write_text("\n".join(out) + "\n", encoding="utf-8")
    print(f"{done}/{len(ids)}")
    for i in ids:
        if i in found and found[i]["links"] == 0:
            print("без джерел:", i)
        if i in found and not found[i]["verdict"]:
            print("без вердикту:", i)


main()
