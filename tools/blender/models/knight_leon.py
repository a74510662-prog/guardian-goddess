# -*- coding: utf-8 -*-
"""
角色：騎士團長・雷歐恩（Captain Leon）
配色清單：default（銀白盔甲／深藍披風／金色鑲邊）、dark（黑鐵盔甲／酒紅披風／古銅鑲邊）
外型說明：原創守護派人類重裝騎士。大頭盔、誇張雙肩甲、厚重板甲、
左手大型鳶形盾（原創日輪紋章）、右手單手長劍、頭盔頂飾、打開式面罩露出鬍子、
背後短披風。正面朝 -Y；武器位於角色右手（X 負側）。
用途：Blender 5.x 背景模式程式建模，供固定角度透明背景渲染成 2D 遊戲素材。

載入本檔不會建立物件；只有呼叫 build() 才會建模。
"""

import bpy
import math
from mathutils import Vector

PALETTES = {
    "default": {
        "armor": (0.48, 0.53, 0.58),
        "armor_light": (0.62, 0.66, 0.69),
        "armor_dark": (0.19, 0.23, 0.28),
        "cloth": (0.035, 0.075, 0.20),
        "cloth_light": (0.075, 0.13, 0.29),
        "trim": (0.58, 0.39, 0.13),
        "leather": (0.16, 0.085, 0.045),
        "skin": (0.43, 0.25, 0.16),
        "beard": (0.12, 0.065, 0.035),
        "gem": (0.12, 0.36, 0.39),
        "glow": (0.30, 0.72, 0.68),
    },
    "dark": {
        "armor": (0.105, 0.12, 0.14),
        "armor_light": (0.22, 0.24, 0.25),
        "armor_dark": (0.035, 0.045, 0.055),
        "cloth": (0.20, 0.025, 0.065),
        "cloth_light": (0.32, 0.055, 0.085),
        "trim": (0.39, 0.23, 0.105),
        "leather": (0.095, 0.052, 0.028),
        "skin": (0.43, 0.25, 0.16),
        "beard": (0.10, 0.052, 0.028),
        "gem": (0.30, 0.17, 0.08),
        "glow": (0.70, 0.35, 0.13),
    },
}


def _material(name, color, metallic=0.0, roughness=0.62,
              emission_color=None, emission_strength=0.0):
    material = bpy.data.materials.new(name=name)
    material.diffuse_color = (*color, 1.0)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    shader = nodes.new("ShaderNodeBsdfPrincipled")
    shader.inputs["Base Color"].default_value = (*color, 1.0)
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Roughness"].default_value = roughness
    if emission_color is not None:
        shader.inputs["Emission Color"].default_value = (*emission_color, 1.0)
        shader.inputs["Emission Strength"].default_value = emission_strength
    material.node_tree.links.new(shader.outputs["BSDF"], output.inputs["Surface"])
    return material


def _finish(obj, name, material, bevel=0.0):
    obj.name = name
    if material is not None:
        obj.data.materials.append(material)
    if bevel > 0.0 and obj.type == "MESH":
        mod = obj.modifiers.new("Broad hand-forged edge", "BEVEL")
        mod.width = bevel
        mod.segments = 1
        obj.modifiers.new("Weighted corner normals", "WEIGHTED_NORMAL")
    return obj


def _cube(name, location, scale, material, bevel=0.025, rotation=None):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=location)
    obj = bpy.context.object
    obj.dimensions = scale
    if rotation is not None:
        obj.rotation_euler = rotation
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return _finish(obj, name, material, bevel)


def _sphere(name, location, scale, material, ico=False, subdivisions=1):
    if ico:
        bpy.ops.mesh.primitive_ico_sphere_add(
            subdivisions=subdivisions, radius=1.0, location=location)
    else:
        bpy.ops.mesh.primitive_uv_sphere_add(
            segments=12, ring_count=8, radius=1.0, location=location)
    obj = bpy.context.object
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return _finish(obj, name, material)


def _cyl(name, location, radius, depth, material, vertices=8, rotation=None,
         radius_top=None):
    if radius_top is None:
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=vertices, radius=radius, depth=depth, location=location)
    else:
        bpy.ops.mesh.primitive_cone_add(
            vertices=vertices, radius1=radius, radius2=radius_top,
            depth=depth, location=location)
    obj = bpy.context.object
    if rotation is not None:
        obj.rotation_euler = rotation
    return _finish(obj, name, material, 0.008)


def _cone(name, location, radius1, radius2, depth, material, vertices=8,
          rotation=None):
    bpy.ops.mesh.primitive_cone_add(
        vertices=vertices, radius1=radius1, radius2=radius2,
        depth=depth, location=location)
    obj = bpy.context.object
    if rotation is not None:
        obj.rotation_euler = rotation
    return _finish(obj, name, material, 0.008)


def _curve(name, points, material, radius=0.018, cyclic=False):
    data = bpy.data.curves.new(name=name, type="CURVE")
    data.dimensions = "3D"
    data.resolution_u = 1
    data.bevel_depth = radius
    data.bevel_resolution = 1
    spline = data.splines.new("POLY")
    spline.points.add(len(points) - 1)
    for point, co in zip(spline.points, points):
        point.co = (co[0], co[1], co[2], 1.0)
    spline.use_cyclic_u = cyclic
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    if material is not None:
        data.materials.append(material)
    return obj


def build(palette=None) -> dict:
    """建立騎士團長・雷歐恩；回傳頭部框選中心與邊長。"""
    palette_name = palette or "default"
    if palette_name not in PALETTES:
        raise ValueError("Unknown palette: %s. Choose one of %s" %
                         (palette_name, ", ".join(PALETTES.keys())))
    p = PALETTES[palette_name]

    armor = _material("Leon | plate steel", p["armor"], 0.58, 0.36)
    armor_light = _material("Leon | raised steel", p["armor_light"], 0.52, 0.32)
    armor_dark = _material("Leon | steel shadow", p["armor_dark"], 0.48, 0.43)
    cloth = _material("Leon | short mantle", p["cloth"], 0.0, 0.82)
    cloth_light = _material("Leon | mantle folds", p["cloth_light"], 0.0, 0.78)
    trim = _material("Leon | heraldic metal", p["trim"], 0.58, 0.38)
    leather = _material("Leon | leather", p["leather"], 0.05, 0.78)
    skin = _material("Leon | face", p["skin"], 0.0, 0.82)
    beard = _material("Leon | beard", p["beard"], 0.0, 0.9)
    gem = _material("Leon | crest jewel", p["gem"], 0.22, 0.3)
    glow = _material("Leon | jewel glint", p["glow"], 0.05, 0.3,
                     p["glow"], 2.0)

    # Boots and greaves: soles rest exactly at z=0.
    for side, label in [(-1, "Right"), (1, "Left")]:
        _cube(label + " armored boot", (side * 0.22, -0.075, 0.16),
              (0.34, 0.48, 0.30), armor_dark, 0.055)
        _cube(label + " boot toe plate", (side * 0.22, -0.285, 0.20),
              (0.31, 0.12, 0.16), armor_light, 0.035)
        _cube(label + " greave", (side * 0.22, 0.015, 0.48),
              (0.31, 0.34, 0.52), armor, 0.045)
        _cube(label + " greave ridge", (side * 0.22, -0.17, 0.49),
              (0.075, 0.035, 0.39), armor_light, 0.015)
        _cube(label + " knee cop", (side * 0.22, -0.205, 0.78),
              (0.34, 0.15, 0.22), armor_light, 0.045)

    # Broad armored skirt and segmented faulds.
    _cone("Armored waist skirt", (0.0, 0.015, 1.02),
          0.53, 0.38, 0.55, armor, 8)
    _cube("Front fauld center", (0.0, -0.285, 1.00),
          (0.30, 0.075, 0.43), armor_light, 0.035)
    for side in (-1, 1):
        _cube("Side fauld plate", (side * 0.31, -0.16, 1.02),
              (0.25, 0.13, 0.38), armor, 0.035)
    _cube("War belt", (0.0, -0.015, 1.30), (0.78, 0.48, 0.14),
          leather, 0.035)
    _cube("Sun belt clasp", (0.0, -0.267, 1.30), (0.19, 0.055, 0.16),
          trim, 0.025)
    _sphere("Belt clasp inset", (0.0, -0.303, 1.30),
            (0.052, 0.018, 0.052), gem, ico=True)

    # Massive torso cuirass.
    _cube("Armored torso", (0.0, 0.0, 1.72), (0.92, 0.52, 0.86),
          armor, 0.11)
    _cube("Breastplate center", (0.0, -0.285, 1.76),
          (0.48, 0.075, 0.57), armor_light, 0.065)
    _cube("Lower breastplate band", (0.0, -0.31, 1.48),
          (0.67, 0.065, 0.12), armor_dark, 0.025)
    _sphere("Chest sun boss", (0.0, -0.345, 1.91),
            (0.13, 0.045, 0.13), trim, ico=True)
    _sphere("Chest boss jewel", (0.0, -0.382, 1.91),
            (0.052, 0.022, 0.052), gem, ico=True)

    # Short cape: broad, readable rear silhouette, attached at shoulders.
    _cube("Cape mantle collar", (0.0, 0.30, 2.12), (0.82, 0.18, 0.22),
          trim, 0.045)
    _cube("Short cape main", (0.0, 0.39, 1.62), (0.90, 0.12, 0.88),
          cloth, 0.055)
    for side in (-1, 1):
        _cube("Cape fold", (side * 0.25, 0.315, 1.62),
              (0.10, 0.035, 0.70), cloth_light, 0.018)

    # Neck and head. The open visor exposes nose, mouth and prominent beard.
    _cyl("Neck gorget", (0.0, 0.0, 2.20), 0.22, 0.24, armor_dark)
    _sphere("Head", (0.0, -0.045, 2.48), (0.29, 0.25, 0.34),
            skin, ico=False)
    _sphere("Beard mass", (0.0, -0.265, 2.34), (0.20, 0.095, 0.16),
            beard, ico=True)
    _cone("Beard point", (0.0, -0.265, 2.22), 0.115, 0.015, 0.20,
          beard, 7)
    _cube("Open visor brow", (0.0, -0.275, 2.69),
          (0.52, 0.10, 0.12), armor_light, 0.035)
    for side in (-1, 1):
        _sphere("Eye shadow", (side * 0.105, -0.285, 2.55),
                (0.045, 0.018, 0.025), armor_dark, ico=True)
        _cube("Helmet cheek guard", (side * 0.235, -0.12, 2.48),
              (0.12, 0.27, 0.28), armor, 0.035)
        _cube("Cheek guard gold rivet", (side * 0.245, -0.267, 2.48),
              (0.045, 0.025, 0.045), trim, 0.01)

    # Helmet dome and original crest plume.
    _sphere("Helmet crown", (0.0, 0.015, 2.77), (0.34, 0.31, 0.25),
            armor_light, ico=True)
    _cube("Helmet forehead band", (0.0, -0.255, 2.73),
          (0.55, 0.07, 0.075), trim, 0.018)
    _cone("Helmet crest socket", (0.0, 0.015, 2.99),
          0.13, 0.09, 0.13, trim, 7)
    _sphere("Crest jewel", (0.0, -0.015, 3.025),
            (0.075, 0.06, 0.075), gem, ico=True)
    # A short swept crest, built from tapered cones; stays within 3-unit height.
    _cone("Helmet crest plume", (0.0, 0.095, 2.99),
          0.16, 0.025, 0.25, cloth_light, 7,
          rotation=(math.radians(-22), 0.0, 0.0))

    # Oversized pauldrons and articulated arms.
    for side, label in [(-1, "Right"), (1, "Left")]:
        _sphere(label + " shoulder underlayer",
                (side * 0.56, 0.0, 2.08), (0.34, 0.34, 0.31),
                armor_dark, ico=True)
        _sphere(label + " oversized pauldron",
                (side * 0.62, -0.025, 2.16), (0.39, 0.36, 0.29),
                armor_light, ico=True)
        _cube(label + " pauldron face",
              (side * 0.62, -0.335, 2.16), (0.39, 0.08, 0.20),
              armor, 0.045)
        _sphere(label + " pauldron boss",
                (side * 0.62, -0.39, 2.17), (0.085, 0.035, 0.085),
                trim, ico=True)
        _cube(label + " upper arm plate",
              (side * 0.68, -0.02, 1.78), (0.28, 0.34, 0.43),
              armor, 0.055)
        _sphere(label + " elbow cop",
                (side * 0.70, -0.12, 1.57), (0.19, 0.20, 0.16),
                armor_light, ico=True)
        _cube(label + " forearm vambrace",
              (side * 0.72, -0.04, 1.39), (0.28, 0.34, 0.38),
              armor, 0.045)
        _cube(label + " vambrace ridge",
              (side * 0.72, -0.225, 1.39), (0.075, 0.045, 0.29),
              armor_light, 0.015)
        _sphere(label + " gauntlet",
                (side * 0.72, -0.06, 1.18), (0.18, 0.18, 0.16),
                armor_dark, ico=True)

    # Left hand (X positive): large kite shield with original sunburst emblem.
    # Shield body is built as overlapping broad upper plate and pointed lower plate.
    _cube("Shield arm grip", (0.84, -0.11, 1.28), (0.15, 0.20, 0.30),
          leather, 0.025)
    _cube("Kite shield upper", (1.02, -0.31, 1.42),
          (0.54, 0.15, 0.72), armor_dark, 0.065)
    # 下方尖端：倒立的四角錐（寬面朝上接住盾牌，尖端朝下），壓扁成盾牌厚度
    base = _cone("Kite shield pointed base", (1.02, -0.31, 0.85),
                 0.015, 0.38, 0.44, armor_dark, 4,
                 rotation=(0.0, 0.0, math.radians(45)))
    base.scale = (1.0, 0.28, 1.0)
    _cube("Shield face", (1.02, -0.405, 1.43),
          (0.43, 0.055, 0.60), armor_light, 0.045)
    face_point = _cone("Shield lower face point", (1.02, -0.405, 0.96),
                       0.012, 0.30, 0.34, armor_light, 4,
                       rotation=(0.0, 0.0, math.radians(45)))
    face_point.scale = (1.0, 0.13, 1.0)
    # Raised original solar emblem: center disc plus eight simple radial rays.
    _sphere("Shield sun center", (1.02, -0.455, 1.47),
            (0.105, 0.035, 0.105), trim, ico=True)
    for index in range(8):
        angle = math.tau * index / 8.0
        x = 1.02 + math.sin(angle) * 0.17
        z = 1.47 + math.cos(angle) * 0.17
        ray = _cube("Shield sun ray %02d" % index, (x, -0.455, z),
                    (0.055, 0.035, 0.13), trim, 0.012)
        ray.rotation_euler[1] = angle
    _cube("Shield top rim", (1.02, -0.455, 1.76),
          (0.48, 0.045, 0.055), trim, 0.015)
    _cube("Shield side rim L", (0.78, -0.455, 1.43),
          (0.045, 0.045, 0.55), trim, 0.012)
    _cube("Shield side rim R", (1.26, -0.455, 1.43),
          (0.045, 0.045, 0.55), trim, 0.012)

    # Right hand (X negative): one-handed sword held point-down at rest.
    # （Claude 修改：原本劍朝上會被右肩甲整個擋住，改成劍尖朝下的待命姿勢，縮小後仍看得到）
    _cyl("Sword grip", (-0.76, -0.10, 1.20), 0.06, 0.30, leather)
    _sphere("Sword pommel", (-0.76, -0.10, 1.39),
            (0.085, 0.08, 0.085), trim, ico=True)
    _cube("Sword crossguard", (-0.76, -0.10, 1.03),
          (0.46, 0.10, 0.10), trim, 0.025)
    _cone("Sword blade", (-0.76, -0.10, 0.56),
          0.015, 0.13, 0.86, armor_light, 4,
          rotation=(0.0, 0.0, math.radians(45)))
    _cube("Sword fuller", (-0.76, -0.175, 0.62),
          (0.035, 0.018, 0.62), gem, 0.006)

    # Small original studs and trim marks add hand-painted RTS readability.
    for side in (-1, 1):
        _sphere("Chest rivet", (side * 0.31, -0.335, 1.98),
                (0.035, 0.025, 0.035), trim, ico=True)

    # Bounding cube for head: helmet crest is the highest point.
    # Head extents approx x[-0.34,0.34], y[-0.35,0.33], z[2.18,3.115].
    # Use a conservative enclosing cube centered at (0,-0.01,2.65).
    return {
        "head_center": (0.0, -0.01, 2.65),
        "head_size": 0.94,
    }
