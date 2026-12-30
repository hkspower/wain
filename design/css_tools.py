"""Read a stylesheet, and cut one down to what a page can use.

Shared by `shared_css.py` (the rules every page carries) and `service_pages.py` (the
pages cut from the company page), so both answer «is this rule in use?» the same way.
"""
import re


def bare(css):
    return re.sub(r"/\*.*?\*/", "", css, flags=re.S)


def rules(css):
    """Each rule as (selector, body), top level only: an @media comes out whole."""
    i = 0
    while True:
        m = re.compile(r"\s*([^{}]+?)\s*\{").match(css, i)
        if not m:
            return
        depth, j = 1, m.end()
        while depth:
            depth += {"{": 1, "}": -1}.get(css[j], 0)
            j += 1
        yield re.sub(r"\s+", " ", m[1]), css[m.end():j - 1].strip()
        i = j


def split(selectors):
    """At the commas of the list itself, never at one inside brackets, however deep: half of a
    «:not(…)» leaves its bracket open, and the browser drops every rule after it."""
    out, deep = [""], 0
    for ch in selectors:
        deep += (ch == "(") - (ch == ")")
        if ch == "," and not deep:
            out.append("")
        else:
            out[-1] += ch
    return [s.strip() for s in out]


def vocabulary(markup):
    """What a page can be matched by: its classes, its ids and its tags. A string in its
    script may become any of them, unless the call it is handed to says which: an id that is
    looked up, or a selector, where only «.x» is a class. A bare word in a sentence is none,
    and a link to «#order» does not make a class of that name."""
    markup = re.sub(r"<style>.*?</style>", "", markup, flags=re.S)
    script = "\n".join(re.findall(r"<script>(.*?)</script>", markup, re.S))
    classes, ids = set(), set()
    for m in re.finditer(r'"[^"\n]*"|\'[^\'\n]*\'', script):
        said, call = m[0][1:-1], re.search(r"(\w+)\($", script[max(0, m.start() - 24):m.start()])
        call = call and call[1]
        if call in ("getElementById", "el"):
            ids.add(said)
        elif call in ("querySelector", "querySelectorAll", "closest", "matches"):
            classes |= set(re.findall(r"\.([\w-]+)", said))
            ids |= set(re.findall(r"#([\w-]+)", said))
        else:
            words = set(re.findall(r"[\w-]+", said))
            classes |= words
            ids |= words
    page = re.sub(r"<script.*?</script>", "", markup, flags=re.S)
    classes |= {w for v in re.findall(r'\bclass="([^"]*)"', page) for w in v.split()}
    ids |= set(re.findall(r'\bid="([^"]+)"', page))
    kinds = {f"type={t}" for t in re.findall(r'\btype="([\w-]+)"', markup)}      # a tick box is not every field
    return classes, ids, set(re.findall(r"<([a-z][a-z0-9]*)", markup)) | {"html", "body"} | kinds


def usable(selector, classes, ids, tags):
    # :is(input, select) is one or the other. Read as both, it took the red edge of a wrong
    # field away from a page that has no list to choose from
    one = re.search(r":(?:is|where)\(((?:[^()]|\([^()]*\))*)\)", selector)
    if one:
        return any(usable(selector[:one.start()] + s + selector[one.end():], classes, ids, tags) for s in split(one[1]))
    core = selector
    while (n := core.find(":not(")) >= 0:      # what it must not be says nothing of the page
        end, deep = n + 5, 1
        while deep:
            deep += (core[end] == "(") - (core[end] == ")")
            end += 1
        core = core[:n] + " " + core[end:]
    core = re.sub(r"::?[\w-]+", " ", core)
    if any(f"type={t}" not in tags for t in re.findall(r'\[type="([\w-]+)"\]', core)):
        return False
    core = re.sub(r"\[[^\]]*\]", " ", core)
    stems = tuple(w for w in classes if w.endswith("-") and len(w) > 2)      # "status-" + name
    return (all(n in classes or n.startswith(stems) for n in re.findall(r"\.([\w-]+)", core))
            and all(n in ids or n.startswith(stems) for n in re.findall(r"#([\w-]+)", core))
            and all(t in tags for t in re.findall(r"(?:^|[\s>+~(])([a-z][a-z0-9]*)", core)))


def cut(css, classes, ids, tags, never=(), indent="    "):
    """The stylesheet with only the rules, and only the selectors, this page can use. A name
    is looked for by itself, so a page with a bar and with buttons keeps the button in the bar;
    «never» lists the pairs that do not meet on it, and the suite asks the page whether they do."""
    out = []
    for head, body in rules(css):
        if head.startswith(("@media", "@supports")):
            inner = cut(body, classes, ids, tags, never, indent + "  ")
            if inner:
                out.append(f"{indent}{head} {{\n{inner}\n{indent}}}")
        elif head.startswith("@") or head == ":root":
            tidy = re.sub(r"[ \t]+(?=\n)|\n\s*(?=\n)", "", body)       # what the notes leave behind
            out.append(f"{indent}{head} {{ {tidy} }}")
        else:
            keep = [s for s in split(head) if usable(s, classes, ids, tags) and not any(n in s for n in never)]
            if keep:
                out.append(f"{indent}{', '.join(keep)} {{ {re.sub(chr(10) + ' +', ' ', body)} }}")
    return "\n".join(out)
