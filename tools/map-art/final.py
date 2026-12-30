"""python3 final.py: work/whole/canvas.npy -> out/map.png, what tiles.mjs cuts."""
import numpy as np
from PIL import Image
Image.fromarray(np.ascontiguousarray(np.load('work/whole/canvas.npy',mmap_mode='r')[...,:3])).save('out/map.png',compress_level=1)
