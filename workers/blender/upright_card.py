"""An upright card on the still camera's own picture grid, as the points of a mesh. No Blender here.

A card (his cut-out, the racks) stands upright at one horizontal distance s from the still camera. The ray
through picture point (col, row) meets it at depth  d = s / (cos t - y sin t)  along the lens axis, where t is
how far the lens axis dips (--tilt-cam) and y = (row - CY) / F runs down the picture.

On a level camera (t = 0) the card is parallel to the picture, and its four corners are enough: a picture laid
across them lands on its own rays. On a camera that tilts, the card is seen at an angle. Blender lays a picture
across a face evenly in space, not evenly in the camera's view, so four corners bend the picture: with camera
6550 (focal 782, tilt -0.681 degrees) the middle of the card sits about 16 rows of 1920 away from its own ray,
and at 13.9 degrees about 168 (upright_card_test.py measures both). The card is then built from rows and
columns of small faces, every point on its own ray, and the bend inside one face is far under a pixel.

terrace_set2.py keeps its own four-corner lines on a level camera, so a level shot is built from the same mesh
as before. It calls this only when the still camera tilts.
"""

# Rows and columns of faces on a camera that tilts: one face per 5 picture rows. The bend left inside a face grows
# with the tilt and with a wider lens: about 0.001 px on camera 6550, 0.01 px at 13.9 degrees, 0.1 px at 30
# degrees on 6550's lens (upright_card_test.py).
TILTED_GRID = (384, 32)


def depth_at(row, F, CY, cT, sT, s):
    """Depth along the lens axis where the ray through this picture row meets a card upright at s."""
    y = (row - CY) / F
    return s / max(cT - y * sT, 0.05)


def point_at(col, row, F, CX, CY, cT, sT, s):
    """The card point on this picture point's ray, in the still camera's axes: x right, y up, z toward the camera."""
    d = depth_at(row, F, CY, cT, sT, s)
    return ((col - CX) / F * d, -((row - CY) / F) * d, -d)


def card_points(F, CX, CY, cT, sT, s, width=1080.0, height=1920.0, rows=1, cols=1):
    """Points, faces and one (u, v) per point for a card that fills the picture.

    rows = cols = 1 is one face on the four corners, wound as terrace_set2.py winds its own (bottom left, bottom
    right, top right, top left). v is Blender's: 0 at the bottom of the picture, 1 at the top.
    """
    rows, cols = max(1, int(rows)), max(1, int(cols))
    verts, uvs = [], []
    for a in range(rows + 1):
        row = height - height * a / rows          # the first line of points is the bottom of the picture
        for b in range(cols + 1):
            col = width * b / cols
            verts.append(point_at(col, row, F, CX, CY, cT, sT, s))
            uvs.append((col / width, 1.0 - row / height))
    n = cols + 1
    faces = [(a * n + b, a * n + b + 1, (a + 1) * n + b + 1, (a + 1) * n + b) for a in range(rows) for b in range(cols)]
    return verts, faces, uvs
