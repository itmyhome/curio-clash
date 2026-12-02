#!/usr/bin/env python3
import json
import re

PATH = "functions/_data/phase0_ready.json"

# 1. 手动确认的坏图/占位图 internal_id（如有确认 10859 是灰框也保留在此；若 10859 是真化石图可删掉它）
BAD_INTERNAL_IDS = {28851}  # 28851 = #561819 Images-Restricted.jpg

BAD_RE = re.compile(
    r"\b(funerary|canopic|embalming|shabti|ushabti|crucifix|altarpiece|altar|eucharist|"
    r"annunciation|visitation|adoration\s+of\s+the\s+(?:magi|kings|shepherds|group)|adoration\s+group|flight\s+into\s+egypt|"
    r"christ|jesus|madonna|virgin\s+and\s+child|holy\s+family|buddha|buddhist|bodhisattva|"
    r"shakyamuni|maitreya|shinto\s+shrine|shiva|vishnu|ganesha|amun|osiris|osiride|horus|isis|"
    r"anubis|sakhmet|bastet|deity|deities|ka'ba|angel|mandala|sacrifical|hachiman|"
    r"body\s+surface|foot\s+and\s+leg|arrow\s+embedded|child\s+god|temptation|eve\s+with\s+cain|adam\s+and\s+eve|moses|jacob\s+wrestling)\b|"
    r"\b(st\.|saints?)\b(?!-)",
    re.I,
)

# 2. 古埃及河马（总案红线：避开 Met 吉祥物 William 的商标联想）。只限 Egyptian Art 部门；
#    Taweret 是河马女神，一并剔除。词边界避免误伤 Hippodamia / Hippogriff / Hippomenes。
HIPPO_RE = re.compile(r"\b(hippo|hippos|hippopotamus|hippopotami|taweret|thoeris)\b", re.I)


def is_banned(c):
    text = f"{c.get('title', '')} {c.get('short_title', '')}"
    return (
        c["internal_id"] in BAD_INTERNAL_IDS
        or "Images-Restricted" in c.get("img_url", "")
        or BAD_RE.search(text)
        or (c.get("department") == "Egyptian Art" and HIPPO_RE.search(text))
    )


def clean_short_title(title, fallback="", max_len=42):
    """清洗 Met 原始标题中的双语管道符 `|` 与首尾方括号 `[...]`，按单词边界截断。"""
    raw = str(title or fallback or "").strip()
    if not raw:
        return ""
    # 双语标题（如 "北宋 郭熙 ... |Old Trees, Level Distance"）：优先取拉丁字母占比高的英文段
    if "|" in raw:
        parts = [p.strip() for p in raw.split("|") if p.strip()]
        latin_parts = [p for p in parts if sum(ch.isascii() and ch.isalpha() for ch in p) >= 3]
        raw = latin_parts[-1] if latin_parts else parts[-1]
    # 剥离首尾方括号及多余空格
    raw = re.sub(r"^\s*\[+", "", raw)
    raw = re.sub(r"\]+\s*$", "", raw)
    raw = re.sub(r"\s+", " ", raw).strip()
    if len(raw) <= max_len:
        return raw
    cut = raw[: max_len - 1]
    if " " in cut:
        cut = cut.rsplit(" ", 1)[0]
    return cut.rstrip(" ,;:-([") + "…"


def main():
    with open(PATH, "r", encoding="utf-8") as f:
        cards = json.load(f)

    kept = []
    removed = []
    cleaned_titles = 0
    for c in cards:
        if is_banned(c):
            removed.append(c)
        else:
            old_st = c.get("short_title", "")
            new_st = clean_short_title(c.get("title", ""), old_st)
            if new_st and new_st != old_st:
                c["short_title"] = new_st
                cleaned_titles += 1
            kept.append(c)

    with open(PATH, "w", encoding="utf-8") as f:
        json.dump(kept, f, ensure_ascii=False)

    print(
        f"清理完成：{len(cards)} -> {len(kept)} 张"
        f"（已剔除 {len(removed)} 张敏感/占位条目，净洗 {cleaned_titles} 个短标题）"
    )


if __name__ == "__main__":
    main()