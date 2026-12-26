# 从抠好的小理形象生成小程序用的全部素材。
# 用法：python tools/xiaoli-src/build_assets.py <cutout.png>
# 依赖 Pillow / numpy。输出到 miniprogram/assets/xiaoli/ 与 assets/nav/。
#   avatar.png  头像（圆形裁切的脸），气泡与弹层标题用
#   peek.png    课表边的上半身，透明底
#   thinking.png / happy.png  在头像画布上叠加小特效，有新表情图后可直接替换
#   nav/xiaoli.png  底部导航图标：贝雷帽线稿，规格对齐现有图标（64×64 深色线稿）
# 体积控制：气泡头像显示 ≤ 62rpx，导出 96px 足够；peek 显示约 170rpx 宽，导出 260px。
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
SRC = sys.argv[1] if len(sys.argv) > 1 else str(Path(__file__).with_name("cutout.png"))
OUT = ROOT / "miniprogram" / "assets" / "xiaoli"
NAV = ROOT / "miniprogram" / "assets" / "nav"
OUT.mkdir(parents=True, exist_ok=True)
for old in OUT.glob("*"):
    old.unlink()

src = Image.open(SRC).convert("RGBA")
W, H = src.size
print("源图", src.size)

# ---------- 头部定位：用透明通道找贝雷帽顶与脸的范围 ----------
alpha = np.array(src)[..., 3]
rows = np.where(alpha.max(axis=1) > 40)[0]
top, bottom = rows.min(), rows.max()

# 脸的中心：取水平居中、垂直在「帽檐以下」的位置。
# 参考图里贝雷帽约占人物高度的 20%，脸的中心约在 36% 处。
face_cx = W * 0.50
face_cy = top + (bottom - top) * 0.345
# 半径覆盖：从帽顶略上到下巴，保留一点帽子
radius = (face_cy - top) * 1.12

# ---------- 头像 ----------
AV = 144  # 显示 ≤ 62rpx（约 40px），144px 留足高分屏余量
scale = AV / (radius * 2)
head_small = src.resize((int(W * scale), int(H * scale)), Image.LANCZOS)
cx, cy, r = face_cx * scale, face_cy * scale, radius * scale
box = (int(cx - r), int(cy - r), int(cx - r) + AV, int(cy - r) + AV)
face = Image.new("RGBA", (AV, AV), (237, 245, 252, 255))
face.paste(head_small, (int(-(box[0])), int(-(box[1]))), head_small)
# 圆形遮罩，边缘 1.5px 抗锯齿
mask = Image.new("L", (AV * 4, AV * 4), 0)
ImageDraw.Draw(mask).ellipse((3, 3, AV * 4 - 4, AV * 4 - 4), fill=255)
mask = mask.resize((AV, AV), Image.LANCZOS)
avatar = Image.new("RGBA", (AV, AV), (0, 0, 0, 0))
avatar.paste(face, (0, 0), mask)
avatar.save(OUT / "avatar.png", optimize=True)
print("avatar", avatar.size)

# ---------- 课表边：上半身，透明底 ----------
# 从帽顶到书本下沿（人物高度的约 92%），保留双马尾
body = src.crop((0, 0, W, int(top + (bottom - top) * 0.93)))
target_w = 260
s = target_w / body.size[0]
body = body.resize((target_w, int(body.size[1] * s)), Image.LANCZOS)
body.save(OUT / "peek.png", optimize=True)
print("peek", body.size)

# ---------- 表情：在头像画布上叠加小特效 ----------
# 画布比头像大一圈，给特效留位置；头像仍居中，显示时按画布缩放
FX = 156
def canvas():
    c = Image.new("RGBA", (FX, FX), (0, 0, 0, 0))
    c.alpha_composite(avatar, ((FX - AV) // 2, (FX - AV) // 2 + 2))
    return c

ink = (11, 48, 142, 255)
gold = (243, 178, 62, 255)
white = (255, 255, 255, 255)

# 思考：头像右上方三个由小到大的泡泡，避开帽子上的徽章（徽章在右上，泡泡放到更靠外的角落）
c = canvas()
d = ImageDraw.Draw(c)
for (x, y, rr) in [(FX * 0.66, FX * 0.17, 3.5), (FX * 0.77, FX * 0.11, 5.5), (FX * 0.90, FX * 0.05, 8)]:
    d.ellipse((x - rr - 1.5, y - rr - 1.5, x + rr + 1.5, y + rr + 1.5), fill=white)
    d.ellipse((x - rr, y - rr, x + rr, y + rr), fill=ink)
c.save(OUT / "thinking.png", optimize=True)

# 开心：两侧的星星与光点，落在头像外的透明区域
def star(d, cx, cy, r, fill):
    pts = []
    for i in range(10):
        ang = -np.pi / 2 + i * np.pi / 5
        rad = r if i % 2 == 0 else r * 0.45
        pts.append((cx + rad * np.cos(ang), cy + rad * np.sin(ang)))
    d.polygon(pts, fill=fill)

c = canvas()
d = ImageDraw.Draw(c)
star(d, FX * 0.07, FX * 0.27, 9, gold)
star(d, FX * 0.93, FX * 0.40, 7.5, gold)
star(d, FX * 0.04, FX * 0.55, 4.5, ink)
star(d, FX * 0.96, FX * 0.63, 4.5, ink)
c.save(OUT / "happy.png", optimize=True)

# ---------- 导航图标：贝雷帽线稿 ----------
def dominant_nav_color():
    data = np.array(Image.open(NAV / "pay.png").convert("RGBA"))
    px = data[data[..., 3] > 128][:, :3]
    if len(px) == 0:
        return (52, 68, 100)
    q = (px // 8) * 8
    vals, counts = np.unique(q, axis=0, return_counts=True)
    return tuple(int(v) for v in vals[np.argmax(counts)])

nav_ink = dominant_nav_color()
S = 8  # 超采样抗锯齿
icon = Image.new("RGBA", (64 * S, 64 * S), (0, 0, 0, 0))
d = ImageDraw.Draw(icon)
lw = int(4.2 * S)

# 贝雷帽是一个封闭轮廓：上半是鼓起的帽顶，下半是略微下垂的帽檐，整体上宽下略收
def beret_outline(cx, cy, rx, ry, n=72):
    pts_top, pts_bottom = [], []
    for i in range(n + 1):
        t = i / n
        ang = np.pi + t * np.pi  # 左 → 顶 → 右
        pts_top.append((cx + rx * np.cos(ang), cy + ry * np.sin(ang) * 0.95))
    for i in range(n + 1):
        t = i / n
        ang = np.pi - t * np.pi  # 左 → 下 → 右（浅弧，帽檐）
        pts_bottom.append((cx + rx * 0.985 * np.cos(ang), cy + ry * 0.30 * np.sin(ang)))
    return pts_top + pts_bottom

cx, cy, rx, ry = 32 * S, 36 * S, 24 * S, 21 * S
# 线稿 = 外轮廓实心 减去 向内收缩的同一轮廓（Pillow 的 polygon 没有「只描边」模式）
d.polygon(beret_outline(cx, cy, rx, ry), fill=nav_ink)
d.polygon(beret_outline(cx, cy, rx - lw, ry - lw), fill=(0, 0, 0, 0))
# 帽顶的小揪
d.line([(32 * S, cy - ry + 3 * S), (32 * S, 9 * S)], fill=nav_ink, width=lw)
# 帽檐线：一条浅弧把帽子分成帽顶和帽檐
brim = []
for i in range(73):
    t = i / 72
    ang = np.pi - t * np.pi
    brim.append((cx + (rx - lw * 0.6) * np.cos(ang), cy + ry * 0.52 * np.sin(ang)))
d.line(brim, fill=nav_ink, width=int(3.2 * S), joint="curve")
# 帽子右侧的星星徽章（实心，落在帽檐线上方）
star(d, 43 * S, 27 * S, 5.5 * S, nav_ink)
icon = icon.resize((64, 64), Image.LANCZOS)
icon.save(NAV / "xiaoli.png", optimize=True)

total = 0
for p in sorted(OUT.glob("*.png")) + [NAV / "xiaoli.png"]:
    kb = p.stat().st_size / 1024
    total += kb
    print(f"{p.relative_to(ROOT)}  {Image.open(p).size}  {kb:.1f}KB")
print(f"合计 {total:.1f}KB")
