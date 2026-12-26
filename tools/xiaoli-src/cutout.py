# 从参考图抠出小理形象（透明底）。
# 用法：python tools/xiaoli-src/cutout.py <输入.png> [输出前缀]
# 依赖 Pillow / numpy / opencv（Anaconda 自带）。
# 思路：GrabCut 粗分割 → 颜色距离精修边缘 → 去小洞与毛刺 → 轻微收边去掉浅色光晕。
import sys
import cv2
import numpy as np
from PIL import Image

SRC = sys.argv[1] if len(sys.argv) > 1 else "reference.png"
PREFIX = sys.argv[2] if len(sys.argv) > 2 else "cut"


def grabcut_mask(rgb):
    h, w = rgb.shape[:2]
    # 初始矩形：人物大约占画面中部 72%×84%（参考图的构图）
    rect = (int(w * 0.11), int(h * 0.07), int(w * 0.77), int(h * 0.88))
    mask = np.full((h, w), cv2.GC_PR_BGD, np.uint8)
    mask[rect[1]:rect[1] + rect[3], rect[0]:rect[0] + rect[2]] = cv2.GC_PR_FGD
    bgd = np.zeros((1, 65), np.float64)
    fgd = np.zeros((1, 65), np.float64)
    cv2.grabCut(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR), mask, rect, bgd, fgd, 6, cv2.GC_INIT_WITH_RECT)
    fg = np.isin(mask, [cv2.GC_FGD, cv2.GC_PR_FGD]).astype(np.uint8)
    return fg


def refine(rgb, fg):
    """颜色精修：背景是浅蓝白（亮度高、饱和度低），角色的头发/帽子/裤子/肤色都与之差别大。"""
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32)
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 1] * 0 + hsv[..., 2]
    lum = rgb.astype(np.float32).mean(axis=2)
    # 明显前景：暗（头发/帽子/深蓝）或饱和（肤色/蓝裤/蓝书）
    clearly_fg = ((v < 150) | (s > 70) & (v < 252)).astype(np.uint8)
    # 只在 GrabCut 候选附近采纳颜色判断，避免把背景里的蓝色装饰（纸飞机、星星）算进来
    near = cv2.dilate(fg, np.ones((9, 9), np.uint8))
    merged = np.where(near > 0, np.maximum(fg, clearly_fg * (cv2.erode(near, np.ones((5, 5), np.uint8)) > 0)), fg).astype(np.uint8)
    merged = np.maximum(merged, fg)
    # 白衬衫等浅色区域：保留 GrabCut 判定的前景内部
    core = cv2.erode(fg, np.ones((15, 15), np.uint8))
    merged = np.maximum(merged, core)
    return merged.astype(np.uint8)


def clean(mask):
    k = np.ones((5, 5), np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((11, 11), np.uint8))
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, k)
    # 填内部小洞
    inv = 1 - mask
    n, labels, stats, _ = cv2.connectedComponentsWithStats(inv, 8)
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] < 1500:
            mask[labels == i] = 1
    # 只保留最大的连通块
    n, labels, stats, _ = cv2.connectedComponentsWithStats(mask, 8)
    if n > 1:
        biggest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        mask = (labels == biggest).astype(np.uint8)
    return mask


def feather(mask, shrink=2):
    """收边去浅色光晕，再羽化得到柔和 alpha。"""
    m = mask.copy()
    if shrink > 0:
        m = cv2.erode(m, np.ones((shrink * 2 + 1, shrink * 2 + 1), np.uint8))
    return cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.6)


def main():
    rgb = np.array(Image.open(SRC).convert("RGB"))
    fg = grabcut_mask(rgb)
    mask = clean(refine(rgb, fg))
    alpha = feather(mask)
    # 导出预览（棋盘格底）与透明图
    rgba = np.dstack([rgb, (np.clip(alpha, 0, 1) * 255).astype(np.uint8)])
    Image.fromarray(rgba, "RGBA").save(PREFIX + "out_full.png")
    # 裁到人物范围
    ys, xs = np.where(alpha > 0.05)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    pad = 6
    y0, x0 = max(0, y0 - pad), max(0, x0 - pad)
    y1, x1 = min(rgba.shape[0], y1 + pad), min(rgba.shape[1], x1 + pad)
    crop = rgba[y0:y1, x0:x1]
    Image.fromarray(crop, "RGBA").save(PREFIX + "out.png")
    print("人物范围", (x0, y0, x1, y1), "尺寸", (x1 - x0, y1 - y0))
    # 棋盘预览，便于检查边缘
    hh, ww = crop.shape[:2]
    board = np.indices((hh, ww)).sum(axis=0) // 24 % 2
    bg = np.where(board[..., None] == 1, 235, 205).astype(np.uint8).repeat(3, axis=2)
    a = crop[..., 3:4].astype(np.float32) / 255
    comp = (crop[..., :3].astype(np.float32) * a + bg * (1 - a)).astype(np.uint8)
    Image.fromarray(comp).resize((ww // 3, hh // 3), Image.LANCZOS).save(PREFIX + "out_preview.jpg", quality=90)


main()
