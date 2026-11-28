"""Gera favicon e ícones PWA do Smart Groceries (sacola de mercado)."""

from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "public"
ICONS = OUT / "icons"
SIZES = (72, 96, 128, 144, 152, 192, 384, 512)
GREEN = (4, 120, 87, 255)
WHITE = (255, 255, 255, 255)
AMBER = (251, 191, 36, 255)
# Desenha em 8x e reduz: bordas suaves sem depender de SVG rasterizer.
K = 8


def render(size: int, radius: float, art: float) -> Image.Image:
    side = size * K
    img = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle([0, 0, side - 1, side - 1], radius=int(side * radius), fill=GREEN)

    unit = side / 512 * art
    offset = (side - 512 * unit) / 2

    def t(value: float) -> float:
        return offset + value * unit

    # Alça atrás do corpo da sacola.
    draw.arc(
        [t(184), t(104), t(328), t(260)],
        start=180,
        end=360,
        fill=AMBER,
        width=max(1, int(30 * unit)),
    )
    draw.rounded_rectangle(
        [t(128), t(180), t(384), t(420)],
        radius=int(32 * unit),
        fill=WHITE,
    )
    # Selo de "lista conferida" na sacola.
    points = [(t(196), t(300)), (t(238), t(342)), (t(316), t(258))]
    width = max(1, int(26 * unit))
    draw.line(points, fill=GREEN, width=width, joint="curve")
    for x, y in (points[0], points[-1]):
        r = width / 2
        draw.ellipse([x - r, y - r, x + r, y + r], fill=GREEN)
    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    ICONS.mkdir(parents=True, exist_ok=True)

    for size in SIZES:
        render(size, 0.22, 1.0).save(ICONS / f"icon-{size}x{size}.png")
        # Maskable: arte dentro da zona segura (80%) e fundo sangrando até a borda.
        render(size, 0.0, 0.8).save(ICONS / f"icon-maskable-{size}x{size}.png")

    render(256, 0.22, 1.0).save(
        OUT / "favicon.ico",
        format="ICO",
        sizes=[(16, 16), (32, 32), (48, 48)],
    )
    print(f"{len(SIZES) * 2} png em {ICONS} + favicon.ico em {OUT}")


if __name__ == "__main__":
    main()
