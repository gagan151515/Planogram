from PIL import Image, ImageDraw, ImageFont
S = '/tmp/shots4/'
O = '/mnt/project-files/round2-picks/'
F = '/tmp/mock/fonts/'
def font(sz, bold=False):
    for p in ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf' if bold else '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf']:
        try: return ImageFont.truetype(p, sz)
        except Exception: pass
    return ImageFont.load_default()

def board(title, items, out, cols=2):
    ims = [(Image.open(S + f).convert('RGB'), cap) for f, cap in items]
    w = 1440; h = int(ims[0][0].height * w / ims[0][0].width)
    pad, capH, top = 40, 70, 110
    rows = (len(ims) + cols - 1) // cols
    W = cols * w + (cols + 1) * pad
    H = top + rows * (h + capH + pad) + pad
    B = Image.new('RGB', (W, H), (237, 236, 230))
    d = ImageDraw.Draw(B)
    d.rectangle([0, 0, W, 80], fill=(42, 31, 28))
    d.text((pad, 20), title, font=font(36, True), fill='white')
    d.text((W - 620, 30), 'Demo only · not live', font=font(24), fill=(200, 190, 180))
    for i, (im, cap) in enumerate(ims):
        r, c = divmod(i, cols)
        x = pad + c * (w + pad); y = top + r * (h + capH + pad)
        d.text((x, y + 8), cap, font=font(30, True), fill=(138, 42, 42))
        B.paste(im.resize((w, h)), (x, y + capH))
    B.save(O + out, quality=90)
    print(out, B.size)

board('D12 + D14 · Save always visible, one Sheet button', [
    ('d1214-before.png', 'Today: Save + Undo hide in the bottom toolbar, 2 sheet buttons'),
    ('d1214-after-unsaved.png', 'After: Undo + Save next to Send (orange dot = not saved)'),
    ('d1214-after-menu.png', 'After: one "Sheet" button with a change count, opens this menu'),
    ('d1214-after-saved.png', 'After saving: "Saved ✓" in green'),
], 'D12-D14-save-and-sheet-button.jpg')
board('D20 · Whole aisle at once + mini-map', [
    ('d20-before.png', 'Today: sections run off the screen, you scroll sideways'),
    ('d20-whole-aisle.png', 'After: "Whole aisle" fits every section on one screen'),
    ('d20-closeup-minimap.png', 'After: "Close up" with a mini-map showing where you are'),
], 'D20-whole-aisle-minimap.jpg')
board('D24 · No dotted page background', [
    ('d24-before-endcap.png', 'Endcap today (dotted page)'),
    ('d24-after-endcap.png', 'Endcap after (plain warm page)'),
    ('d24-before-home.png', 'Home today'),
    ('d24-after-home.png', 'Home after'),
], 'D24-no-dotted-background.jpg')
for f, n in [('d16-shopper-view.png', 'D16-shopper-view.png'), ('c2-set-and-photo.png', 'C2-set-and-photo.png'), ('c8-results.png', 'C8-results-after-promo.png')]:
    Image.open(S + f).convert('RGB').save(O + n.replace('.png', '.jpg'), quality=90)
