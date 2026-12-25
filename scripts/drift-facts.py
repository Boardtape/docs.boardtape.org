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
    "openapi": openapi(),
}
Path(sys.argv[1]).write_text(json.dumps(facts), encoding="utf-8")
