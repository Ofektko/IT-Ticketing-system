"""Joins two screenshots into a looping GIF (before / after the page updated by itself)."""
import sys
from PIL import Image

before, after, out = sys.argv[1:4]
frames = [Image.open(f).convert("P", palette=Image.ADAPTIVE) for f in (before, after)]
frames[0].save(out, save_all=True, append_images=frames[1:], duration=[2200, 3200], loop=0)
