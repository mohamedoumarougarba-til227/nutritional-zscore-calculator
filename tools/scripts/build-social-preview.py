"""Publish the original TIL share card, retaining the editable SVG in docs/assets."""
from pathlib import Path
from shutil import copyfile
root=Path(__file__).resolve().parents[2]
copyfile(root/'docs/assets/social-preview.png',root/'src/assets/icons/social-preview.png')
