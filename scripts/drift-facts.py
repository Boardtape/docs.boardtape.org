"""Prints, as JSON, the facts about Boardtape that the docs repeat.

scripts/check-drift.mjs runs this inside an exported copy of the Boardtape source, in
that copy's own environment. It only reads: no database, no network, no server.
"""

import importlib
import json
import pkgutil
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import typer
from pydantic import BaseModel
from pydantic_core import PydanticUndefined, to_jsonable_python

import boardtape.builtin
from boardtape.cli import app
from boardtape.config.settings import Settings

ROOT = Path.cwd()


def fields(model, prefix=""):
    """Each field's dotted name and default. A required field has {"required": true}."""
    found = {}
    for name, field in model.model_fields.items():
        if isinstance(field.annotation, type) and issubclass(field.annotation, BaseModel):
            found |= fields(field.annotation, f"{prefix}{name}.")
        elif field.is_required():
            found[prefix + name] = {"required": True}
        else:
            default = field.get_default(call_default_factory=True)
            assert default is not PydanticUndefined
            found[prefix + name] = {"default": to_jsonable_python(default)}
    return found


def plugins():
    """The settings of each built-in plugin that has any."""
    found = {}
    for info in pkgutil.iter_modules(boardtape.builtin.__path__):
        module = importlib.import_module(f"boardtape.builtin.{info.name}")
        for value in vars(module).values():
            model = getattr(value, "config_model", None)
            if isinstance(value, type) and value.__module__ == module.__name__ and model:
                if settings := fields(model):
                    found[info.name] = settings
    return found


def commands():
    """Each command's arguments and options."""
    found = {}
    for name, command in typer.main.get_command(app).commands.items():
        if command.hidden:
            continue
        shown = [p for p in command.params if not getattr(p, "hidden", False)]
        found[name] = {
            "arguments": [p.name.upper() for p in shown if p.param_type_name == "argument"],
            "options": [
                o for p in shown if p.param_type_name == "option" for o in p.opts if o != "--help"
            ],
        }
    return found


def job_codes():
    """The codes of docs/troubleshooting.md, which Boardtape's own tests keep complete."""
    page = (ROOT / "docs/troubleshooting.md").read_text(encoding="utf-8")
    cells = [line.split("|")[1] for line in page.splitlines() if line.startswith("| `")]
    return sorted({c for cell in cells for c in re.findall(r"`([a-z_0-9]+(?:\.[a-z_0-9]+)+)`", cell)})


def code_literals():
    """Every string in the source that looks like an error code."""
    found = set()
    for package in ("server/src/boardtape", "sdk/src/boardtape_sdk"):
        for path in (ROOT / "packages" / package).rglob("*.py"):
            text = path.read_text(encoding="utf-8")
            found |= set(re.findall(r"[\"']([a-z_0-9]+(?:\.[a-z_0-9]+)+)[\"']", text))
    return sorted(found)


def compose():
    lines = (ROOT / "deploy/compose/.env.example").read_text(encoding="utf-8").splitlines()
    return dict(line.split("=", 1) for line in lines if re.match(r"[A-Z_0-9]+=", line))


def declarations(path):
    """Each custom property that a stylesheet sets: the rule it is in, its name and its value."""
    text = re.sub(r"/\*.*?\*/", "", (ROOT / path).read_text(encoding="utf-8"), flags=re.DOTALL)
    rules, found = [], []
    for part, end in re.findall(r"([^{};]*)([{};])", text):
        part = " ".join(part.split())
        if end == "{":
            rules.append(part)
            continue
        if part.startswith("--"):
            name, value = part.split(":", 1)
            found.append((" ".join(rules), name, value.strip()))
        if end == "}":
            rules.pop()
    return found


def expand(value, known, keep=()):
    """The value with each var() replaced: by its name if it is in keep, else by what it holds.

    A variable that only Home Assistant sets is replaced by its fallback.
    """
    while (start := value.find("var(")) >= 0:
        end, depth = start + 4, 1
        while depth:
            depth += {"(": 1, ")": -1}.get(value[end], 0)
            end += 1
        name, _, fallback = value[start + 4 : end - 1].partition(",")
        if name in keep:
            inner = name
        elif name in known:
            inner = known[name]
        else:
            assert fallback, f"{name} is not set"
            inner = fallback.strip()
        value = value[:start] + inner + value[end:]
    return value


def design_tokens():
    """The value of each --bt-* token by theme: as written, and with other tokens filled in.

    A value that changes under a further condition has it at the end: "0px [condition] 16px".
    """
    theme = "web/src/theme"
    home, reduced = ':root[data-host="home-assistant"]', "@media (prefers-reduced-motion: reduce) :root"
    own = declarations(f"{theme}/brand/site-tokens.css") + declarations(f"{theme}/tokens.css")
    inside = declarations(f"{theme}/home-assistant.css")
    base = {name: value for rule, name, value in own if rule == ":root"}
    names = [n for n in base if n.startswith("--bt-") and not n.endswith(("-light", "-dark"))]
    assert names, "no design tokens found"

    def values(known, more=(), side=None):
        found = {}
        for name in names:
            both = []
            for keep in (names, ()):
                value = expand(known[name], known, keep)
                if side is not None and (pair := re.fullmatch(r"light-dark\((.*\)), (.*\))\)", value)):
                    value = pair[side + 1]
                for rule, changed, other in more:
                    if changed == name:
                        value += f" [{rule.removeprefix(home).strip()}] {expand(other, known, keep)}"
                both.append(value)
            found[name] = both
        return found

    changes = [d for d in own if d[0] not in (":root", reduced)]
    return {
        "standalone": values(base, changes),
        "light": values(base, changes, 0),
        "dark": values(base, changes, 1),
        "home_assistant": values(
            base | {name: value for rule, name, value in inside if rule == home},
            changes + [d for d in inside if d[0] != home],
        ),
        "reduced_motion": values(
            base | {name: value for rule, name, value in own if rule == reduced}, changes
        ),
    }


def openapi():
    with tempfile.TemporaryDirectory() as folder:
        out = Path(folder) / "openapi.json"
        script = [sys.executable, "scripts/openapi_schema.py", str(out)]
        subprocess.run(script, check=True, stdout=subprocess.DEVNULL)
        return json.loads(out.read_text(encoding="utf-8"))


def latest_release():
    """The newest release section of the changelog."""
    changelog = (ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
    return re.search(r"^## \[(\d[^\]]*)\]", changelog, re.MULTILINE)[1]


facts = {
    "latest_release": latest_release(),
    "settings": fields(Settings),
    "plugins": plugins(),
    "commands": commands(),
    "job_codes": job_codes(),
    "code_literals": code_literals(),
    "compose": compose(),
    "design_tokens": design_tokens(),
    "openapi": openapi(),
}
Path(sys.argv[1]).write_text(json.dumps(facts), encoding="utf-8")
