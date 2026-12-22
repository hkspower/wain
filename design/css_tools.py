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
    return [s.strip() for s in re.split(r",\s*(?![^(]*\))", selectors)]


def vocabulary(markup):
    """What a page can be matched by: the words in its attributes and in its script's
    strings, its ids, and its tags. A bare word in a sentence is not a class."""
    markup = re.sub(r"<style>.*?</style>", "", markup, flags=re.S)
    words = {w for q in re.findall(r'"[^"\n]*"|\'[^\'\n]*\'', markup) for w in re.findall(r"[\w-]+", q)}
    tags = set(re.findall(r"<([a-z][a-z0-9]*)", markup)) | {"html", "body"}
    return words, tags


def usable(selector, words, tags):
    # :is(input, select) is one or the other. Read as both, it took the red edge of a wrong
    # field away from a page that has no list to choose from
    one = re.search(r":(?:is|where)\(((?:[^()]|\([^()]*\))*)\)", selector)
    if one:
        return any(usable(selector[:one.start()] + s + selector[one.end():], words, tags) for s in split(one[1]))
    core = re.sub(r":not\([^()]*(?:\([^()]*\)[^()]*)*\)|::?[\w-]+", " ", selector)
    core = re.sub(r"\[[^\]]*\]", " ", core)
    stems = tuple(w for w in words if w.endswith("-") and len(w) > 2)      # "status-" + name
    return (all(n in words or n.startswith(stems) for n in re.findall(r"[.#]([\w-]+)", core))
            and all(t in tags for t in re.findall(r"(?:^|[\s>+~(])([a-z][a-z0-9]*)", core)))


def cut(css, words, tags, indent="    "):
    """The stylesheet with only the rules, and only the selectors, this page can use."""
    out = []
    for head, body in rules(css):
        if head.startswith(("@media", "@supports")):
            inner = cut(body, words, tags, indent + "  ")
            if inner:
                out.append(f"{indent}{head} {{\n{inner}\n{indent}}}")
        elif head.startswith("@") or head == ":root":
            out.append(f"{indent}{head} {{ {body} }}")
        else:
            keep = [s for s in split(head) if usable(s, words, tags)]
            if keep:
                out.append(f"{indent}{', '.join(keep)} {{ {re.sub(chr(10) + ' +', ' ', body)} }}")
    return "\n".join(out)
