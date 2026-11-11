with open('apps/web/lib/i18n/id.ts', 'r', encoding='utf-8') as f:
    c = f.read()

target = '  "Photo": "Foto"'
addition = '''  "Photo": "Foto",
  "Custom Strip Style": "Kustomisasi Desain Strip",
  "Frame Theme": "Warna Bingkai",
  "Studio Filters": "Filter Warna",
  "Add Stickers": "Tambah Stiker",
  "Stickers & Stamps": "Stiker & Cap",
  "Custom Tagline / Title": "Teks Judul / Tagline",
  "Click any sticker to place it on the strip. Drag to move.": "Klik stiker untuk memasang pada strip. Geser untuk memindahkan posisi.",
  "Clear Stickers": "Hapus Semua Stiker",
  "Cute Accents": "Aksen Lucu",
  "Vibes & Doodles": "Coretan & Vibe",
  "Photo Stamps": "Cap Foto",
  "Drag to reposition sticker": "Geser untuk memindahkan stiker",
  "Remove sticker": "Hapus stiker",
  "Customizing…": "Memperbarui desain…"'''

if target in c:
    c = c.replace(target, addition)
    with open('apps/web/lib/i18n/id.ts', 'w', encoding='utf-8') as f:
        f.write(c)
    print('Translations added!')
else:
    print('Target not found')

