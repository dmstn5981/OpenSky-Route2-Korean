# Changed here: runs inside of the Blender window that OpenSky itself opened. It reads short lines such as
# "box house.wall #ffeecc 0,0,1.5 6,5,3" from one folder and builds these bodies. It runs no program text, opens no file
# of the person and saves nothing. Everything it does can be undone in Blender with Ctrl+Z.
import json, math, os, re, sys, time

import bpy
from mathutils import Quaternion, Vector

FOLDER = os.environ.get("OPENSKY_SCENE") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "scene")
IN = os.path.join(FOLDER, "in")
VIEWS = {
    "front": (math.radians(78), 0, 0),
    "back": (math.radians(78), 0, math.pi),
    "right": (math.radians(78), 0, math.pi / 2),
    "left": (math.radians(78), 0, -math.pi / 2),
    "top": (0, 0, 0),
    "corner": (math.radians(66), 0, math.radians(35)),
}
facing = "corner"


def colour(text):
    h = text[1:]
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    raw = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in raw] + [1.0], raw + [1.0]


def paint(body, text):
    linear, plain = colour(text)
    body.color = plain
    name = "sky_" + text
    skin = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    skin.diffuse_color = linear
    if not skin.use_nodes:
        skin.use_nodes = True
    for node in skin.node_tree.nodes:
        if node.type == "BSDF_PRINCIPLED":
            node.inputs["Base Color"].default_value = linear
            node.inputs["Roughness"].default_value = 0.65
    body.data.materials.clear()
    body.data.materials.append(skin)


def mesh(kind):
    """A body of size one around its centre."""
    v, f = [], []
    if kind == "box":
        v = [(x, y, z) for x in (-.5, .5) for y in (-.5, .5) for z in (-.5, .5)]
        f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    elif kind == "roof":
        v = [(-.5, -.5, -.5), (.5, -.5, -.5), (.5, .5, -.5), (-.5, .5, -.5), (-.5, 0, .5), (.5, 0, .5)]
        f = [(0, 3, 2, 1), (0, 1, 5, 4), (2, 3, 4, 5), (0, 4, 3), (1, 2, 5)]
    elif kind == "pyramid":
        v = [(-.5, -.5, -.5), (.5, -.5, -.5), (.5, .5, -.5), (-.5, .5, -.5), (0, 0, .5)]
        f = [(0, 3, 2, 1), (0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)]
    elif kind in ("cylinder", "cone"):
        n = 28
        ring = [(math.cos(2 * math.pi * i / n) / 2, math.sin(2 * math.pi * i / n) / 2) for i in range(n)]
        v = [(x, y, -.5) for x, y in ring]
        f = [tuple(reversed(range(n)))]
        if kind == "cone":
            v.append((0, 0, .5))
            f += [(i, (i + 1) % n, n) for i in range(n)]
        else:
            v += [(x, y, .5) for x, y in ring]
            f += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n, 2 * n))]
    elif kind == "ring":
        n, k = 32, 10
        for i in range(n):
            a = 2 * math.pi * i / n
            for j in range(k):
                b = 2 * math.pi * j / k
                r = .4 + .1 * math.cos(b)
                v.append((r * math.cos(a), r * math.sin(a), .5 * math.sin(b)))
        f = [(i * k + j, ((i + 1) % n) * k + j, ((i + 1) % n) * k + (j + 1) % k, i * k + (j + 1) % k) for i in range(n) for j in range(k)]
    else:
        n, k = 28, 14
        v = [(0, 0, -.5)]
        for j in range(1, k):
            b = math.pi * j / k - math.pi / 2
            v += [(math.cos(b) * math.cos(2 * math.pi * i / n) / 2, math.cos(b) * math.sin(2 * math.pi * i / n) / 2, math.sin(b) / 2) for i in range(n)]
        v.append((0, 0, .5))
        last = len(v) - 1
        f = [(0, 1 + (i + 1) % n, 1 + i) for i in range(n)]
        for j in range(k - 2):
            a = 1 + j * n
            f += [(a + i, a + (i + 1) % n, a + n + (i + 1) % n, a + n + i) for i in range(n)]
        f += [(last - n + i, last - n + (i + 1) % n, last) for i in range(n)]
    m = bpy.data.meshes.new(kind)
    m.from_pydata(v, [], f)
    if kind in ("ball", "ring", "cylinder", "cone"):
        for p in m.polygons:
            p.use_smooth = len(p.vertices) < 5
    m.update()
    return m


def three(text):
    return Vector([float(x) for x in text.split(",")])


def named(name):
    """The body of that name, or all that begin with it: "house" stands for house.wall and house.roof."""
    low = name.lower()
    return [o for o in bpy.context.scene.objects if o.name.lower() == low or o.name.lower().startswith(low + ".")]


def look(where):
    global facing
    if where == "other":
        where = {"front": "back", "back": "front", "left": "right", "right": "left", "corner": "back", "top": "front"}[facing]
    facing = where
    from mathutils import Euler
    turn = Euler(VIEWS[where]).to_quaternion()
    lo, hi = extent()
    for win in bpy.context.window_manager.windows:
        for area in win.screen.areas:
            if area.type != "VIEW_3D":
                continue
            space = area.spaces.active
            space.shading.type = "SOLID"
            space.shading.color_type = "OBJECT"
            space.shading.light = "STUDIO"
            space.shading.show_cavity = True
            r3d = space.region_3d
            r3d.view_perspective = "PERSP"
            r3d.view_rotation = turn
            if lo is not None:
                r3d.view_location = (lo + hi) / 2
                r3d.view_distance = max(6.0, (hi - lo).length * 1.35)
            area.tag_redraw()


def extent():
    spots = [o.matrix_world @ Vector(c) for o in bpy.context.scene.objects if o.type == "MESH" for c in o.bound_box]
    if not spots:
        return None, None
    return Vector([min(p[i] for p in spots) for i in range(3)]), Vector([max(p[i] for p in spots) for i in range(3)])


def do(line):
    word, *rest = line.split(" ")
    scene = bpy.context.scene
    if word in ("box", "roof", "ball", "cone", "pyramid", "cylinder", "ring"):
        name, tint, at, size, *turn = rest
        for old in [o for o in scene.objects if o.name.lower() == name]:
            bpy.data.objects.remove(old, do_unlink=True)
        body = bpy.data.objects.new(name, mesh(word))
        scene.collection.objects.link(body)
        body.location, body.scale = three(at), three(size)
        if turn:
            t = turn[0].split(",")
            body.rotation_euler = [math.radians(float(x)) for x in (t if len(t) == 3 else (0, 0, t[0]))]
        paint(body, tint)
    elif word == "delete" and rest == ["all"]:
        for o in list(scene.objects):
            if o.type == "MESH":
                bpy.data.objects.remove(o, do_unlink=True)
    elif word == "delete":
        for o in named(rest[0]):
            bpy.data.objects.remove(o, do_unlink=True)
    elif word == "paint":
        for o in named(rest[0]):
            if o.type == "MESH":
                paint(o, rest[1])
    elif word == "move":
        for o in named(rest[0]):
            o.location += three(rest[1])
    elif word == "copy":
        for o in named(rest[0]):
            twin = o.copy()
            twin.name = rest[1] + o.name[len(rest[0]):]
            scene.collection.objects.link(twin)
            twin.location += three(rest[2])
    elif word in ("turn", "size"):
        bodies = named(rest[0])
        if not bodies:
            return
        bpy.context.view_layer.update()
        spots = [o.matrix_world @ Vector(c) for o in bodies for c in o.bound_box]
        mid = Vector([(min(p[i] for p in spots) + max(p[i] for p in spots)) / 2 for i in range(3)])
        mid.z = min(p.z for p in spots)
        v = three(rest[1])
        for o in bodies:
            if word == "size":
                o.location = Vector([mid[i] + (o.location[i] - mid[i]) * v[i] for i in range(3)])
                o.scale = Vector([o.scale[i] * abs(v[i]) for i in range(3)])
            else:
                q = Quaternion((0, 0, 1), math.radians(v.z)) @ Quaternion((0, 1, 0), math.radians(v.y)) @ Quaternion((1, 0, 0), math.radians(v.x))
                o.location = mid + q @ (o.location - mid)
                o.rotation_mode = "QUATERNION"
                o.rotation_quaternion = q @ o.rotation_quaternion
    elif word == "view":
        look(rest[0])


def tell(problem=""):
    bodies = []
    for o in bpy.context.scene.objects:
        if o.type == "MESH":
            r = [round(x, 2) for x in o.location] + [round(x, 2) for x in o.dimensions]
            bodies.append([o.name] + r)
    out = {"at": time.time(), "view": facing, "bodies": bodies[-90:], "file": bool(bpy.data.filepath), "problem": problem, "pid": os.getpid()}
    try:
        with open(os.path.join(FOLDER, "state.part"), "w", encoding="utf-8") as f:
            json.dump(out, f)
        os.replace(os.path.join(FOLDER, "state.part"), os.path.join(FOLDER, "state.json"))
    except OSError:
        pass


said = 0.0


def turn():
    global said
    try:
        waiting = sorted(n for n in os.listdir(IN) if n.endswith(".txt"))
    except OSError:
        waiting = []
    for name in waiting[:1]:
        file, problem = os.path.join(IN, name), ""
        try:
            with open(file, encoding="utf-8") as f:
                work = f.read(5000).split("\n")
            first = not any(line.startswith("view") for line in work)
            for line in work:
                try:
                    do(line.strip().lower())
                except Exception as e:  # one bad line does not spoil the others
                    problem = f"{line[:60]}: {type(e).__name__}"
            bpy.context.view_layer.update()
            if first:
                look(facing)
            try:
                bpy.ops.ed.undo_push(message="OpenSky")
            except RuntimeError:
                pass
        except OSError as e:
            problem = type(e).__name__
        tell(problem)
        try:
            os.remove(file)
        except OSError:
            pass
        said = time.time()
        return 0.02
    if time.time() - said > 1.0:
        said = time.time()
        bpy.context.view_layer.update()
        tell()
    return 0.06


def start():
    os.makedirs(IN, exist_ok=True)
    for name in os.listdir(IN):
        try:
            os.remove(os.path.join(IN, name))
        except OSError:
            pass
    prefs = bpy.context.preferences.view
    splash = prefs.show_splash
    prefs.show_splash = False

    def again():
        prefs.show_splash = splash

    if splash:
        bpy.app.timers.register(again, first_interval=4.0)
    bpy.app.timers.register(turn, first_interval=0.1, persistent=True)
    tell()


if __name__ == "__main__":
    if bpy.app.background and "--test" in sys.argv:
        os.makedirs(IN, exist_ok=True)
        for line in open(sys.argv[sys.argv.index("--test") + 1], encoding="utf-8").read().split("\n"):
            if line.strip():
                do(line.strip().lower())
        bpy.context.view_layer.update()
        tell()
    else:
        start()
