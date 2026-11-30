"""
Hand-made action animations for Samir's avatar, layered on its idle.

Run headless:  blender -b -P blender/animate_avatar.py -- [--preview]
Input : blender/models/samir_avatar.glb (the original Avaturn export, with "IdleV4.2(maya_head)")
Output: public/models/samir.raw.glb with clips Idle, Wave, LookAround, Stretch, CheckWatch, Groove, and the
        errand clips Walk (in place, the page moves him), SitDown, Sit, StandUp and Desk
        (compress afterwards with gltf-transform, see README)

How: every clip is baked frame by frame. The idle is sampled for the whole body, then a few bones are aimed
at target directions in armature space (the character faces -Y, up is +Z, his right is -X) and blended over
the idle with an ease-in/out envelope. Working with world-space directions avoids depending on each bone's
local axes.
"""

import math
import os
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SRC = os.path.join(HERE, "models", "samir_avatar.glb")
OUT = os.path.join(ROOT, "public", "models", "samir.raw.glb")
ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
FPS = 24


def ease(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def envelope(t, dur, fade_in=0.45, fade_out=0.55):
    """0 -> 1 -> 0 across a clip, in seconds."""
    return min(ease(t / fade_in), ease((dur - t) / fade_out))


# ----------------------------------------------------------------------------- posing helpers


def update():
    bpy.context.view_layer.update()


def aim(pb, direction):
    """Point a bone along a direction (armature space), keeping its head where the parent put it."""
    d = Vector(direction).normalized()
    rest = pb.bone.matrix_local.to_3x3()
    y_rest = rest @ Vector((0, 1, 0))
    q = y_rest.rotation_difference(d)
    m = (q.to_matrix() @ rest).to_4x4()
    m.translation = pb.matrix.translation
    pb.matrix = m
    update()


def turn(pb, yaw=0.0, pitch=0.0, roll=0.0):
    """Rotate a bone's current pose about armature Z (yaw), X (pitch) and Y (roll), around its head.
    He faces -Y, so a positive pitch tips the head forward (looking down)."""
    cur = pb.matrix
    r = Matrix.Rotation(yaw, 3, "Z") @ Matrix.Rotation(pitch, 3, "X") @ Matrix.Rotation(roll, 3, "Y")
    m = (r @ cur.to_3x3()).to_4x4()
    m.translation = cur.translation
    pb.matrix = m
    update()


def smoothstep(a, b, x):
    return ease((x - a) / (b - a)) if b > a else float(x >= a)


def bell(a, b, x):
    """0 outside [a, b], a smooth hump to 1 in the middle."""
    if x <= a or x >= b:
        return 0.0
    return math.sin(math.pi * (x - a) / (b - a)) ** 2


def rest_rot(pb):
    pb.rotation_quaternion = (1, 0, 0, 0)
    update()


def place_hips(arm, head, pitch=0.0, yaw=0.0, roll=0.0):
    """Put the hips' head at a point (armature space), upright from rest, then tipped."""
    pb = arm.pose.bones["Hips"]
    rest = pb.bone.matrix_local.to_3x3()
    r = Matrix.Rotation(yaw, 3, "Z") @ Matrix.Rotation(pitch, 3, "X") @ Matrix.Rotation(roll, 3, "Y")
    m = (r @ rest).to_4x4()
    m.translation = Vector(head)
    pb.matrix = m
    update()


def keep_rot(pb, rot3):
    """Give a bone a fixed armature-space orientation (a planted foot), wherever its parents put it."""
    m = rot3.to_4x4()
    m.translation = pb.matrix.translation
    pb.matrix = m
    update()


def two_bone(arm, upper, lower, target, pole):
    """Two-bone IK: aim upper and lower so lower's tail lands on target, bending toward pole."""
    P = arm.pose.bones
    a, b = P[upper], P[lower]
    l1, l2 = a.bone.length, b.bone.length
    root = a.head.copy()
    d = Vector(target) - root
    dist = max(0.05, min(d.length, (l1 + l2) * 0.999))
    dn = d.normalized()
    cos_a = (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist)
    ang = math.acos(max(-1.0, min(1.0, cos_a)))
    pv = Vector(pole) - dn * Vector(pole).dot(dn)
    pv.normalize()
    joint = root + (dn * math.cos(ang) + pv * math.sin(ang)) * l1
    aim(a, joint - root)
    aim(b, root + dn * dist - joint)
    return d.length - (l1 + l2)  # > 0: out of reach by that much


# ----------------------------------------------------------------------------- gestures
# Each gesture: (duration s, pose(arm, t) that poses the gesture bones at time t, bones it touches,
# loop?). The baker blends pose() over the idle with the envelope.

R, L = "Right", "Left"


def wave(arm, t):
    P = arm.pose.bones
    # upper arm out to the side, elbow bent, forearm up: a friendly wave from the elbow
    aim(P["RightArm"], (-0.88, -0.12, 0.42))
    sway = math.sin(t * math.tau * 2.0)
    aim(P["RightForeArm"], (-0.05 - 0.38 * sway, -0.28, 0.95))
    aim(P["RightHand"], (-0.05 - 0.5 * sway, -0.32, 0.9))
    turn(P["Head"], yaw=math.radians(-6), roll=math.radians(4))


def look_around(arm, t):
    P = arm.pose.bones
    # left, hold, right, hold, back
    keys = [(0.0, 0), (0.9, 38), (1.6, 38), (2.6, -38), (3.3, -38), (4.0, 0)]
    for (t0, a0), (t1, a1) in zip(keys, keys[1:]):
        if t0 <= t <= t1:
            yaw = math.radians(a0 + (a1 - a0) * ease((t - t0) / (t1 - t0)))
            break
    else:
        yaw = 0.0
    turn(P["Spine2"], yaw=yaw * 0.2)
    turn(P["Neck"], yaw=yaw * 0.35)
    turn(P["Head"], yaw=yaw * 0.5, pitch=math.radians(-2))


def stretch(arm, t):
    P = arm.pose.bones
    # a relaxed stretch: upper arms only ~25 deg above horizontal (close to the rig's T rest pose, where
    # the skin deforms cleanly), elbows bent, hands up; a small lean back
    aim(P["RightArm"], (-0.9, 0.06, 0.43))
    aim(P["LeftArm"], (0.9, 0.06, 0.43))
    aim(P["RightForeArm"], (-0.5, 0.1, 0.86))
    aim(P["LeftForeArm"], (0.5, 0.1, 0.86))
    aim(P["RightHand"], (-0.42, 0.12, 0.9))
    aim(P["LeftHand"], (0.42, 0.12, 0.9))
    turn(P["Spine2"], pitch=math.radians(-5))
    turn(P["Head"], pitch=math.radians(-8))


def check_watch(arm, t):
    P = arm.pose.bones
    # upper arm down and a little forward, forearm raised in front of the chest, wrist turned up
    aim(P["LeftArm"], (0.38, -0.5, -0.78))
    aim(P["LeftForeArm"], (-0.22, -0.8, 0.56))
    aim(P["LeftHand"], (-0.25, -0.85, 0.46))
    turn(P["Neck"], pitch=math.radians(14), yaw=math.radians(8))
    turn(P["Head"], pitch=math.radians(20), yaw=math.radians(12))


def groove(arm, t):
    P = arm.pose.bones
    beat = 0.6  # 100 bpm
    ph = (t % beat) / beat
    nod = math.sin(ph * math.pi) ** 2
    side = math.sin(t / (beat * 2) * math.pi)  # sways once per two beats
    turn(P["Spine"], roll=math.radians(3.5 * side))
    turn(P["Spine2"], roll=math.radians(-2.5 * side), yaw=math.radians(4 * side))
    turn(P["Neck"], pitch=math.radians(6 * nod))
    turn(P["Head"], pitch=math.radians(6 * nod), roll=math.radians(3 * side))
    turn(P["RightArm"], roll=math.radians(4 * side))
    turn(P["LeftArm"], roll=math.radians(4 * side))


# ----------------------------------------------------------------------------- errands
# Clips for walking round the loft. All in place, feet at the origin: the page moves and turns him.

WALK_T = 27 / FPS  # one stride (two steps), a whole number of frames so the loop closes
WALK_V = 0.85  # m/s the page moves him at, matching the feet's stance speed (a relaxed indoor stroll)
STANCE = 0.6
FOOT_DIR = Vector((0, -0.87, -0.49)).normalized()  # ankle to ball, flat on the floor, pointing forward
ANKLE_Z = 0.095


def walk(arm, t):
    P = arm.pose.bones
    ph = (t / WALK_T) % 1.0
    half = WALK_V * WALK_T * STANCE / 2
    for n in ("Spine", "Spine1", "Spine2", "Neck", "Head"):
        rest_rot(P[n])
    # hips: lowest at each heel strike (double support), a little sway over the stance leg, the pelvis
    # turning with the leading leg
    bob = -0.016 * math.cos(ph * math.tau * 2)
    place_hips(arm, (0.018 * math.sin(ph * math.tau), 0.0, 0.868 + bob), pitch=0.04, yaw=-0.07 * math.cos(ph * math.tau))
    # the chest turns against the pelvis, the head stays level and forward
    turn(P["Spine"], pitch=0.02)
    turn(P["Spine2"], yaw=0.1 * math.cos(ph * math.tau))
    aim(P["Neck"], (0, -0.18, 1))
    aim(P["Head"], (0, -0.04, 1))
    for side, off, sx in (("Left", 0.0, 0.085), ("Right", 0.5, -0.085)):
        p = (ph - off) % 1.0
        if p < STANCE:
            s = p / STANCE
            y = -half + 2 * half * s  # planted: the floor slides back under him
            lift = 0.0
            pitch = -0.22 * (1 - s / 0.18) if s < 0.18 else (0.0 if s < 0.62 else 0.55 * ((s - 0.62) / 0.38) ** 1.4)
        else:
            s = (p - STANCE) / (1 - STANCE)
            y = half - 2 * half * (0.5 - 0.5 * math.cos(math.pi * s))
            lift = 0.075 * math.sin(math.pi * min(1.0, s * 1.15))
            pitch = 0.55 + (-0.22 - 0.55) * ease(s)
        rise = 0.13 * math.sin(pitch) if pitch > 0 else 0.03 * math.sin(-pitch)  # heel up: the ankle lifts
        two_bone(arm, f"{side}UpLeg", f"{side}Leg", (sx, y, ANKLE_Z + lift + rise), (0, -1, 0))
        aim(P[f"{side}Foot"], Matrix.Rotation(pitch, 3, "X") @ FOOT_DIR)
        aim(P[f"{side}ToeBase"], Matrix.Rotation(min(pitch, 0) * 0.6, 3, "X") @ Vector((0, -1, 0.04)))
    # arms swing against the legs, elbows soft
    for side, sx, sign in (("Right", -1, 1), ("Left", 1, -1)):
        a = 0.28 * sign * math.cos(ph * math.tau)
        aim(P[f"{side}Arm"], (sx * 0.16, -math.sin(a), -math.cos(a)))
        b = a + 0.22 + 0.12 * max(0.0, math.sin(a))
        aim(P[f"{side}ForeArm"], (sx * 0.06, -math.sin(b), -math.cos(b)))
        aim(P[f"{side}Hand"], (sx * 0.04, -math.sin(b + 0.05), -math.cos(b + 0.05)))


# sitting on the sofa: hips back and down onto the seat, the feet where they stood
SIT_BACK, SIT_HIP_Z = 0.43, 0.52
SIT_DUR = 1.8
_feet = {}


def sit_at(arm, k, t):
    """k: 0 standing (the idle), 1 settled on the seat. Feet stay planted; the right foot, which the idle
    keeps back, steps forward first."""
    P = arm.pose.bones
    if not _feet:
        for side in ("Left", "Right"):
            _feet[side] = (P[f"{side}Foot"].head.copy(), P[f"{side}Foot"].matrix.to_3x3().copy(), P[f"{side}ToeBase"].matrix.to_3x3().copy())
    wrists = {side: P[f"{side}Hand"].head.copy() for side in ("Left", "Right")}
    back = SIT_BACK * smoothstep(0.08, 0.85, k)
    down = (0.899 - SIT_HIP_Z) * smoothstep(0.2, 0.97, k)
    lean = 0.5 * bell(0.0, 0.95, k)  # forward over the knees on the way down
    for n in ("Spine", "Spine1", "Spine2"):
        rest_rot(P[n])
    place_hips(arm, (0.0, back, 0.899 - down), pitch=lean * 0.45 - 0.2 * smoothstep(0.55, 1.0, k))
    for n, w in (("Spine", 0.3), ("Spine1", 0.35), ("Spine2", 0.35)):
        turn(P[n], pitch=lean * 0.55 * w + 0.06 * w * smoothstep(0.6, 1.0, k))
    aim(P["Neck"], (0, -0.12 - 0.2 * lean, 1))
    aim(P["Head"], (0, -0.04 - 0.25 * lean, 1))
    step = smoothstep(0.0, 0.35, k)
    for side in ("Left", "Right"):
        foot, frot, trot = _feet[side]
        ankle = foot.copy()
        if side == "Right":
            ankle = foot.lerp(Vector((-0.13, -0.02, foot.z)), step)
            ankle.z += 0.05 * bell(0.0, 0.35, k)
        sx = 1 if side == "Left" else -1
        two_bone(arm, f"{side}UpLeg", f"{side}Leg", ankle, (sx * 0.15, -1, 0.3))
        keep_rot(P[f"{side}Foot"], frot)
        keep_rot(P[f"{side}ToeBase"], trot)
    # hands come to rest on the thighs
    h = smoothstep(0.45, 1.0, k)
    for side in ("Left", "Right"):
        sx = 1 if side == "Left" else -1
        hip, knee = P[f"{side}UpLeg"].head, P[f"{side}Leg"].head
        on_thigh = hip.lerp(knee, 0.62) + Vector((sx * 0.035, 0, 0.085))
        two_bone(arm, f"{side}Arm", f"{side}ForeArm", wrists[side].lerp(on_thigh, h), (sx * 0.7, 0.6, 0.1))
        if h > 0:
            fdir = (knee - hip).normalized()
            aim(P[f"{side}Hand"], (P[f"{side}Hand"].vector.normalized()).lerp(Vector((sx * 0.05, fdir.y, fdir.z - 0.6)).normalized(), h))


def sit_down(arm, t):
    sit_at(arm, t / SIT_DUR, t)


def stand_up(arm, t):
    sit_at(arm, 1 - t / SIT_DUR, t)


def sit(arm, t):
    sit_at(arm, 1.0, t)


# at the desk: bent over it from the front edge, the right hand on the mouse, the left flat on the desk
DESK_REACH = 0.31  # how far in front of his feet the hands rest (the desk's front edge ~0.22 m ahead)
DESK_Z = 0.81  # wrist height over a 0.76 m desk


def desk(arm, t):
    P = arm.pose.bones
    feet = {side: (P[f"{side}Foot"].head.copy(), P[f"{side}Foot"].matrix.to_3x3().copy(), P[f"{side}ToeBase"].matrix.to_3x3().copy()) for side in ("Left", "Right")}
    for n in ("Spine", "Spine1", "Spine2"):
        rest_rot(P[n])
    # legs nearly straight, hips back, bent at the hips over the desk; the head comes up to the screen
    place_hips(arm, (0.0, 0.13, 0.875), pitch=0.46)
    for n, a in (("Spine", 0.13), ("Spine1", 0.16), ("Spine2", 0.13)):
        turn(P[n], pitch=a)
    look = 0.03 * math.sin(t * math.tau / 6)  # reading across the screen
    aim(P["Neck"], (look * 0.5, -0.55, 1))
    aim(P["Head"], (look, -0.12, 1))
    for side, (foot, frot, trot) in feet.items():
        sx = 1 if side == "Left" else -1
        two_bone(arm, f"{side}UpLeg", f"{side}Leg", foot, (sx * 0.1, -1, 0))
        keep_rot(P[f"{side}Foot"], frot)
        keep_rot(P[f"{side}ToeBase"], trot)
    # the mouse: a short stroke now and then, still in between
    stroke = bell(1.2, 2.0, t % 6.0) - 0.6 * bell(3.4, 4.1, t % 6.0)
    for side, sx, x, y in (("Right", -1, -0.2 + 0.03 * stroke, -DESK_REACH - 0.02 * stroke), ("Left", 1, 0.24, -DESK_REACH + 0.03)):
        miss = two_bone(arm, f"{side}Arm", f"{side}ForeArm", (x, y, DESK_Z), (sx * 0.8, 0.5, 0.4))
        aim(P[f"{side}Hand"], (sx * 0.08, -0.85, -0.5))
        if t == 0 and miss > 0:
            print(f"desk: {side} hand short by {miss:.3f} m")


GESTURES = {
    "Wave": (3.6, wave, False),
    "LookAround": (4.0, look_around, False),
    "Stretch": (3.8, stretch, False),
    "CheckWatch": (3.2, check_watch, False),
    "Groove": (4.8, groove, True),
    # errands: (duration, pose, loop, weight over the clip)
    "Walk": (WALK_T, walk, True),
    "SitDown": (SIT_DUR, sit_down, False, lambda t, d: 1.0),
    "Sit": (2.0, sit, True),
    "StandUp": (SIT_DUR, stand_up, False, lambda t, d: 1.0),
    "Desk": (6.0, desk, True),
}


# ----------------------------------------------------------------------------- eyelids
# The scan has no eye geometry or blendshapes: the eyes are texture on the face mesh, and they read as
# half closed. Two shape keys move the eyelid vertices (the texture stretches with them):
#   EyesOpen - lifts the upper lids a little, for a more awake, straight-ahead look
#   Blink    - sweeps the upper lids down to the lower lids
EYES = [(-0.0325, 1.684), (0.035, 1.684)]  # eye centres (x, z) in metres, measured on an ortho front render
EYE_A, EYE_B = 0.0145, 0.0036  # half width, half height of the eye opening
LID_TOP = EYE_B * 3.4          # the upper-lid skin that moves, up to below the brow


def lid_offsets(p, open_amt, blink_amt):
    """Vertical offset (m) for a face vertex at world position p."""
    dz_total = 0.0
    for ex, ez in EYES:
        dx, dz = (p.x - ex) / (EYE_A * 1.35), p.z - ez
        if abs(dx) >= 1 or p.y > -0.05 or dz < -EYE_B * 1.6 or dz > LID_TOP:
            continue
        wx = (1 - dx * dx) ** 2  # fades out toward the eye corners
        if dz <= EYE_B:
            # inside the opening: map [-b, b] so the upper lid line moves and the lower lid stays
            t = max(0.0, (dz + EYE_B) / (2 * EYE_B))
            up = open_amt * EYE_B * 0.9 * t
            down = -blink_amt * (dz + EYE_B) * 0.96
            lower_lift = blink_amt * EYE_B * 0.25 * (1 - t) if dz > -EYE_B else 0.0
        else:
            # upper-lid skin: full move at the lid line, nothing at the top
            f = 1 - (dz - EYE_B) / (LID_TOP - EYE_B)
            f = f * f * (3 - 2 * f)
            up = open_amt * EYE_B * 0.9 * f
            down = -blink_amt * 2 * EYE_B * 0.96 * f
            lower_lift = 0.0
        dz_total += wx * (up + down + lower_lift)
    return dz_total


def add_eyelid_keys(body):
    mw = body.matrix_world
    inv = mw.inverted()
    if not body.data.shape_keys:
        body.shape_key_add(name="Basis", from_mix=False)
    for name, o, b in (("EyesOpen", 1.0, 0.0), ("Blink", 0.0, 1.0)):
        key = body.shape_key_add(name=name, from_mix=False)
        moved = 0
        for v in body.data.vertices:
            wp = mw @ v.co
            dz = lid_offsets(wp, o, b)
            if dz:
                key.data[v.index].co = inv @ (wp + Vector((0, 0, dz)))
                moved += 1
        print(f"shape key {name}: {moved} vertices")


def preview_face(arm, body):
    """Front close-ups of the eyes: rest, EyesOpen, Blink."""
    scn = bpy.context.scene
    arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
    scn.render.engine = "BLENDER_WORKBENCH"
    scn.display.shading.light = "FLAT"
    scn.display.shading.color_type = "TEXTURE"
    scn.render.resolution_x, scn.render.resolution_y = 600, 240
    cam = bpy.data.objects.new("FC", bpy.data.cameras.new("FC"))
    scn.collection.objects.link(cam)
    scn.camera = cam
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 0.11
    cam.location = (0.001, -1.0, 1.686)
    cam.rotation_euler = (math.radians(90), 0, 0)
    out = os.path.join(HERE, "out", "anim")
    os.makedirs(out, exist_ok=True)
    keys = body.data.shape_keys.key_blocks
    for label, o, b in (("rest", 0, 0), ("open", 1, 0), ("blink", 0, 1), ("halfblink", 0.6, 0.5)):
        keys["EyesOpen"].value = o
        keys["Blink"].value = b
        scn.render.filepath = os.path.join(out, f"eyes_{label}.png")
        bpy.ops.render.render(write_still=True)
    keys["EyesOpen"].value = 0
    keys["Blink"].value = 0


# ----------------------------------------------------------------------------- baking


def bake(arm, idle, name, dur, pose_fn, loop, weight=None):
    scn = bpy.context.scene
    frames = int(round(dur * FPS))
    act = bpy.data.actions.new(name)
    bones = list(arm.pose.bones)
    idle_start = idle.frame_range[0]
    for f in range(frames + 1):
        t = f / FPS
        # 1. idle pose at this time (a looping clip holds one idle frame so it stays seamless)
        arm.animation_data.action = idle
        scn.frame_set(int(idle_start + (0 if loop else (f % int(idle.frame_range[1] - idle_start)))))
        idle_q = {pb.name: pb.rotation_quaternion.copy() for pb in bones}
        hips_loc = arm.pose.bones["Hips"].location.copy()
        # 2. the gesture pose on top of it (detached, so nothing re-evaluates the idle under us)
        arm.animation_data.action = None
        update()
        pose_fn(arm, t)
        hips_g = arm.pose.bones["Hips"].location.copy()  # clips that move the hips (walk, sit) set it
        w = weight(t, dur) if weight else 1.0 if loop else envelope(t, dur)
        # 3. blend gesture over idle in bone-local space, then key everything
        arm.animation_data.action = act
        for pb in bones:
            gq = pb.rotation_quaternion.copy()
            pb.rotation_quaternion = idle_q[pb.name].slerp(gq, w)
            pb.keyframe_insert("rotation_quaternion", frame=f + 1)
        arm.pose.bones["Hips"].location = hips_loc.lerp(hips_g, w)
        arm.pose.bones["Hips"].keyframe_insert("location", frame=f + 1)
        arm.animation_data.action = idle
    act.use_fake_user = True
    print(f"baked {name}: {frames} frames")
    return act


def preview(arm, acts):
    scn = bpy.context.scene
    scn.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items] else "BLENDER_EEVEE"
    scn.render.resolution_x, scn.render.resolution_y = 360, 520
    cam = bpy.data.objects.new("PC", bpy.data.cameras.new("PC"))
    scn.collection.objects.link(cam)
    scn.camera = cam
    cam.data.lens = 40
    cam.location = (0.9, -3.2, 1.25)
    cam.rotation_euler = (Vector((0, 0, 1.05)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    light = bpy.data.objects.new("PL", bpy.data.lights.new("PL", "SUN"))
    light.data.energy = 3
    light.rotation_euler = (math.radians(50), 0, math.radians(30))
    scn.collection.objects.link(light)
    world = bpy.data.worlds.new("W")
    world.use_nodes = True
    next(n for n in world.node_tree.nodes if n.type == "BACKGROUND").inputs[1].default_value = 0.6
    scn.world = world
    out = os.path.join(HERE, "out", "anim")
    os.makedirs(out, exist_ok=True)
    for act in acts:
        arm.animation_data.action = act
        end = int(act.frame_range[1])
        for i, fr in enumerate([int(end * 0.35), int(end * 0.55)]):
            scn.frame_set(fr)
            scn.render.filepath = os.path.join(out, f"{act.name}_{i}.png")
            bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    bpy.ops.import_scene.gltf(filepath=SRC)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    idle = bpy.data.actions["IdleV4.2(maya_head)"]
    idle.name = "Idle"
    idle.use_fake_user = True
    if not arm.animation_data:
        arm.animation_data_create()
    made = [bake(arm, idle, n, *spec) for n, spec in GESTURES.items()]
    body = bpy.data.objects["avaturn_body"]
    add_eyelid_keys(body)
    if "--preview" in ARGS:
        preview(arm, made)
        preview_face(arm, body)
    # one NLA track per clip so the exporter writes them all as separate animations
    arm.animation_data.action = None
    for tr in list(arm.animation_data.nla_tracks):  # the importer's own track would export the idle twice
        arm.animation_data.nla_tracks.remove(tr)
    for act in [idle, *made]:
        tr = arm.animation_data.nla_tracks.new()
        tr.name = act.name
        tr.strips.new(act.name, int(act.frame_range[0]), act)
    bpy.ops.export_scene.gltf(
        filepath=OUT,
        export_format="GLB",
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_image_format="WEBP",
        export_apply=False,
    )
    print("exported", OUT)
