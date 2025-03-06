#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""生成 README 用的界面占位图。

真机截图补齐后，把同名 PNG 覆盖掉即可，本脚本可以删除。
    python scripts/gen-placeholders.py
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

W, H = 750, 1334
OUT = Path(__file__).resolve().parent.parent / "docs" / "screenshots"
ACCENT = (18, 150, 219)
GREEN = (7, 193, 96)
INK = (31, 41, 55)
MUTED = (148, 163, 184)
BG = (248, 250, 252)

FONT = "C:/Windows/Fonts/msyh.ttc"
FONT_BOLD = "C:/Windows/Fonts/msyhbd.ttc"

SHOTS = [
    ("01-home.png", "首页", "轮播 · 公告 · 自提/外卖入口 · 领券"),
    ("02-category.png", "点餐", "左侧分类 · 右侧商品 · 规格与购物车"),
    ("03-product.png", "商品详情", "多规格 / 加料 · 价格实时计算"),
    ("04-checkout.png", "结算", "配送时间窗 · 用券 · 余额支付"),
    ("05-orders.png", "我的订单", "待支付 / 待配送 / 配送中 / 已完成"),
    ("06-admin-orders.png", "商家端 · 订单看板", "待配送队列 · 一键开始配送"),
    ("07-statistics.png", "商家端 · 经营看板", "今日/本月营业额 · 30 天趋势"),
    ("08-profile.png", "我的", "余额 · 积分 · 优惠券 · 宿舍地址"),
]


def font(size, bold=False):
    return ImageFont.truetype(FONT_BOLD if bold else FONT, size)


def center(draw, text, y, f, fill):
    w = draw.textbbox((0, 0), text, font=f)[2]
    draw.text(((W - w) / 2, y), text, font=f, fill=fill)


def make(name, title, subtitle):
    img = Image.new("RGB", (W, H), "white")
    d = ImageDraw.Draw(img)

    # 顶部状态栏 + 导航栏
    d.rectangle([0, 0, W, 88], fill=ACCENT)
    d.text((40, 44), "9:41", font=font(26, True), fill="white")
    d.text((W - 110, 44), "···", font=font(26, True), fill="white")
    d.rectangle([0, 88, W, 188], fill="white")
    center(d, title, 118, font(36, True), INK)
    d.line([(0, 188), (W, 188)], fill=(235, 238, 242), width=2)

    # 内容区
    d.rounded_rectangle([48, 240, W - 48, 1000], radius=28, fill=BG,
                        outline=(226, 232, 240), width=3)

    # 占位图标
    d.ellipse([W / 2 - 62, 380, W / 2 + 62, 504], fill=(226, 232, 240))
    center(d, "截图", 415, font(34, True), MUTED)
    center(d, "占位图", 560, font(46, True), (203, 213, 225))
    center(d, subtitle, 680, font(26), MUTED)

    d.rounded_rectangle([W / 2 - 150, 830, W / 2 + 150, 900], radius=35,
                        fill=GREEN)
    center(d, "真机截图待补充", 848, font(26, True), "white")

    # 底部说明
    center(d, name, 1060, font(24), (156, 163, 175))
    center(d, "替换本文件即可，无需改 README", 1100, font(22), (203, 213, 225))

    img.save(OUT / name, optimize=True)
    return OUT / name


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for name, title, subtitle in SHOTS:
        print(make(name, title, subtitle))
