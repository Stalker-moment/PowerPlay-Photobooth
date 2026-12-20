export type BoothLayout =
  | '4-cut'
  | 'a5-collage'
  | 'a5-grid-4'
  | 'a5-trio'
  | 'a5-cinema-3'
  | 'a5-duo-strip'
  | 'a5-spotlight-5'
  | '2-cut'
  | 'polaroid'
  | 'grid-4'
  | 'wide-3';
export type BoothStyleId =
  | 'powerplay-a5-sunburst'
  | 'powerplay-a5-pastel'
  | 'powerplay-a5-berry'
  | 'powerplay-a5-meadow'
  | 'powerplay-a5-bendahara'
  | 'powerplay-a5-logistik'
  | 'powerplay-a5-media'
  | 'powerplay-a5-humas'
  | 'powerplay-a5-performers'
  | 'powerplay-a5-retro-cream'
  | 'y2k-chrome'
  | 'holo-photocard'
  | 'coquette-bow'
  | 'matcha-cafe'
  | 'kodak-35mm'
  | 'elektro-blueprint'
  | 'vintage-gazette'
  | 'vinyl-groove'
  | 'comic-pop'
  | 'boarding-pass'
  | 'cherry-diner'
  | 'midnight-deco'
  | 'powerplay-arcade'
  | 'powerplay-cream'
  | 'powerplay-lenong'
  | 'powerplay-ondel'
  | 'powerplay-indigo'
  | 'powerplay-tanjidor'
  | 'powerplay-pasar-malam'
  | 'powerplay-batik'
  | 'powerplay-monas'
  | 'powerplay-kembang'
  | 'powerplay-galeri'
  | 'powerplay-ungu'
  | 'spotify-player'
  | 'cinema-ticket'
  | 'baroque-gold'
  | 'pixel-arcade'
  | 'denim-checker'
  | 'scallop-pastel'
  | 'arch-sunset'
  | 'mega-mendung'
  | 'espresso-luxe'
  | 'botanical-night'
  | 'signature'
  | 'film'
  | 'ribbon'
  | 'gingham'
  | 'garden'
  | 'cherry'
  | 'journal'
  | 'ticket';

export interface FramePalette {
  id: string;
  name: string;
  bg: string;
  text: string;
  border: string;
}

export interface BoothStyle {
  id: BoothStyleId;
  name: string;
  description: string;
  category: 'Minimal' | 'Playful' | 'Editorial' | 'Art';
  palette: FramePalette;
}

export const BOOTH_LAYOUTS: {
  id: BoothLayout;
  name: string;
  shots: number;
  width: number;
  height: number;
  columns: number;
  paperSize?: string;
}[] = [
  { id: '4-cut', name: 'Classic strip', shots: 4, width: 1200, height: 3600, columns: 1, paperSize: '2×6 in' },
  { id: 'a5-collage', name: 'A5 Poster Collage', shots: 5, width: 1748, height: 2480, columns: 2, paperSize: 'A5 · 148×210 mm' },
  { id: 'a5-grid-4', name: 'A5 Classic 4-Grid', shots: 4, width: 1748, height: 2480, columns: 2, paperSize: 'A5 · 148×210 mm' },
  { id: 'a5-trio', name: 'A5 Magazine Trio', shots: 3, width: 1748, height: 2480, columns: 2, paperSize: 'A5 · 148×210 mm' },
  { id: 'a5-cinema-3', name: 'A5 Cinema Stack', shots: 3, width: 1748, height: 2480, columns: 1, paperSize: 'A5 · 148×210 mm' },
  { id: 'a5-spotlight-5', name: 'A5 Editorial Bento', shots: 5, width: 1748, height: 2480, columns: 2, paperSize: 'A5 · 148×210 mm' },
  { id: 'a5-duo-strip', name: 'A5 Double Strip 6', shots: 6, width: 1748, height: 2480, columns: 2, paperSize: 'A5 · 148×210 mm' },
  { id: '2-cut', name: 'Duo postcard', shots: 2, width: 1200, height: 1800, columns: 1, paperSize: '4R' },
  { id: 'polaroid', name: 'Solo polaroid', shots: 1, width: 1200, height: 1500, columns: 1, paperSize: '4R' },
  { id: 'grid-4', name: 'Four together', shots: 4, width: 1800, height: 2400, columns: 2, paperSize: '4R' },
  { id: 'wide-3', name: 'Cinema trio', shots: 3, width: 2400, height: 1200, columns: 3, paperSize: 'Wide' },
];

export const BOOTH_STYLES: BoothStyle[] = [
  // --- Official PowerPlay 3.0 A5 Print-Ready Collection (Soft White Fade for Non-Borderless Printers) ---
  {
    id: 'powerplay-a5-sunburst',
    name: 'PP 3.0 Sunburst A5',
    description: 'Tema Logo Reveal @powerplay_3.0: mint-turquoise sunburst, bunga garis putih & tepi pudar putih untuk printer A5 biasa.',
    category: 'Playful',
    palette: { id: 'powerplay-a5-sunburst', name: 'Mint Sunburst A5', bg: '#6CE3D2', text: '#17352F', border: '#84254F' },
  },
  {
    id: 'powerplay-a5-pastel',
    name: 'PP 3.0 Meet the Team A5',
    description: 'Tema Meet the Team @powerplay_3.0: pastel peach-pink-ungu, renda geometris krem, bokeh bunga & tepi pudar putih A5.',
    category: 'Editorial',
    palette: { id: 'powerplay-a5-pastel', name: 'Pastel Lace A5', bg: '#F7C9B6', text: '#582139', border: '#84254F' },
  },
  {
    id: 'powerplay-a5-berry',
    name: 'PP 3.0 Rosé Bloom A5',
    description: 'Tema Ketua & Divisi Acara @powerplay_3.0: gradasi rose-berry hangat, bunga bokeh emas-krem & tepi pudar putih A5.',
    category: 'Playful',
    palette: { id: 'powerplay-a5-berry', name: 'Rosé Bloom A5', bg: '#E994AD', text: '#582139', border: '#A93264' },
  },
  {
    id: 'powerplay-a5-meadow',
    name: 'PP 3.0 Elektro Mint A5',
    description: 'Tema Sekretaris & Fundraising @powerplay_3.0: lime-mint-langit segar, line-art flora putih & tepi pudar putih halus.',
    category: 'Minimal',
    palette: { id: 'powerplay-a5-meadow', name: 'Elektro Mint A5', bg: '#BFE3A8', text: '#17352F', border: '#287A6B' },
  },
  {
    id: 'powerplay-a5-bendahara',
    name: 'PP 3.0 Lilac Royal A5',
    description: 'Tema Divisi Bendahara @powerplay_3.0: gradasi krem-lilac-ungu royal, bokeh bunga ungu & aksen halftone lembut.',
    category: 'Editorial',
    palette: { id: 'powerplay-a5-bendahara', name: 'Lilac Royal A5', bg: '#C9A8E2', text: '#3E2457', border: '#6B4296' },
  },
  {
    id: 'powerplay-a5-logistik',
    name: 'PP 3.0 Cobalt Stage A5',
    description: 'Tema Divisi Logistik @powerplay_3.0: biru langit-kobalt panggung, sunburst cerah & bunga bokeh kuning emas.',
    category: 'Playful',
    palette: { id: 'powerplay-a5-logistik', name: 'Cobalt Stage A5', bg: '#639BD0', text: '#13314B', border: '#1E4E79' },
  },
  {
    id: 'powerplay-a5-media',
    name: 'PP 3.0 Coral Pop A5',
    description: 'Tema Divisi Media @powerplay_3.0: gradasi koral-fusia energik, stempel grafis X pop & tepi pudar putih halus.',
    category: 'Playful',
    palette: { id: 'powerplay-a5-media', name: 'Coral Pop A5', bg: '#F499AA', text: '#581D37', border: '#C9345A' },
  },
  {
    id: 'powerplay-a5-humas',
    name: 'PP 3.0 Emerald Breeze A5',
    description: 'Tema Divisi Humas @powerplay_3.0: teal-zamrud segar dengan pita gelombang krem & bunga bokeh keemasan.',
    category: 'Editorial',
    palette: { id: 'powerplay-a5-humas', name: 'Emerald Breeze A5', bg: '#69B8A7', text: '#133B34', border: '#1F6C5D' },
  },
  {
    id: 'powerplay-a5-performers',
    name: 'PP 3.0 Spotlight Stage A5',
    description: 'Tema The Performers @powerplay_3.0: panggung malam plum-zamrud, siluet ornamen Betawi & bintang sorot emas.',
    category: 'Art',
    palette: { id: 'powerplay-a5-performers', name: 'Spotlight Stage A5', bg: '#5B2E66', text: '#FFF6D4', border: '#F7C65B' },
  },
  {
    id: 'powerplay-a5-retro-cream',
    name: 'PP 3.0 Ivory Poster A5',
    description: 'Edisi hemat tinta printer biasa: kertas krem hangat PowerPlay 3.0, lis gigi balang & taburan bunga warna-warni.',
    category: 'Minimal',
    palette: { id: 'powerplay-a5-retro-cream', name: 'Ivory Poster A5', bg: '#FFF8E6', text: '#17352F', border: '#84254F' },
  },

  // --- New Trending & Studio A5 Collection (12 bespoke designs) ---
  {
    id: 'y2k-chrome',
    name: 'Y2K Cyber Chrome',
    description: 'Gradasi perak-lavender metalik, bintang chrome 4 sudut & cincin orbital futuristik ala Y2K.',
    category: 'Art',
    palette: { id: 'y2k-chrome', name: 'Liquid Chrome', bg: '#DCD9F4', text: '#1E1B4B', border: '#6366F1' },
  },
  {
    id: 'holo-photocard',
    name: 'Holo K-Pop Prism',
    description: 'Kilau pelangi holografik pastel, kilatan cahaya prisma diagonal & aksen kilau bintang.',
    category: 'Art',
    palette: { id: 'holo-photocard', name: 'Prism Holo', bg: '#FBE8F6', text: '#3B1E54', border: '#9B5DE5' },
  },
  {
    id: 'coquette-bow',
    name: 'Coquette Pearl & Bow',
    description: 'Gading-blush lembut, pita satin melengkung, bingkai mutiara halus & aksen hati manis.',
    category: 'Playful',
    palette: { id: 'coquette-bow', name: 'Satin Blush', bg: '#FFF2F5', text: '#6D2E46', border: '#D97B93' },
  },
  {
    id: 'matcha-cafe',
    name: 'Matcha Oat Cafe',
    description: 'Nuansa kafe Jepang krem oat & hijau matcha, tepi gingham lembut & ilustrasi daun teh.',
    category: 'Minimal',
    palette: { id: 'matcha-cafe', name: 'Matcha Oat', bg: '#F4F1E4', text: '#2C422B', border: '#6B8E5B' },
  },
  {
    id: 'kodak-35mm',
    name: 'Kodak Gold 35mm',
    description: 'Rol film analog 35mm hitam-amber lengkap lubang sprocket kanan-kiri & kode frame 35A.',
    category: 'Editorial',
    palette: { id: 'kodak-35mm', name: 'Analog 35mm', bg: '#161412', text: '#F4B942', border: '#E09F3E' },
  },
  {
    id: 'elektro-blueprint',
    name: 'Elektro Blueprint UNS',
    description: 'Edisi spesial Teknik Elektro UNS: biru cetak biru teknis, jalur PCB neon cyan & gelombang sinyal.',
    category: 'Art',
    palette: { id: 'elektro-blueprint', name: 'PCB Cyan Blueprint', bg: '#0E294B', text: '#E0F7FA', border: '#38BDF8' },
  },
  {
    id: 'vintage-gazette',
    name: 'Koran Betawi',
    description: 'Halaman koran vintage edisi khusus PowerPlay Vol. 03 lengkap garis kolom & kertas newsprint.',
    category: 'Editorial',
    palette: { id: 'vintage-gazette', name: 'Archival Press', bg: '#EDE4D3', text: '#1C1917', border: '#57534E' },
  },
  {
    id: 'vinyl-groove',
    name: 'Vinyl Record Club',
    description: 'Sampul piringan hitam retro 33⅓ RPM dengan ilustrasi piringan vinyl & label emas-merah.',
    category: 'Art',
    palette: { id: 'vinyl-groove', name: 'Hi-Fi Vinyl', bg: '#1E1B18', text: '#F6E8D5', border: '#D94F3D' },
  },
  {
    id: 'comic-pop',
    name: 'Pop Art Comic',
    description: 'Komik pop energik kuning-sian-magenta dengan bintik halftone, garis tinta tebal & ledakan bintang.',
    category: 'Playful',
    palette: { id: 'comic-pop', name: 'Comic Pop', bg: '#FFF176', text: '#141414', border: '#E53935' },
  },
  {
    id: 'boarding-pass',
    name: 'Boarding Pass UNS',
    description: 'Tiket pesawat estetik SOC → PP3 lengkap garis sobek perforasi, kode gate & barcode vektor.',
    category: 'Editorial',
    palette: { id: 'boarding-pass', name: 'Sky Boarding', bg: '#F7FAFF', text: '#0F2A56', border: '#2563EB' },
  },
  {
    id: 'cherry-diner',
    name: 'Retro 90s Diner',
    description: 'Gaya diner klasik 90-an: krem milkshake, lis kotak-kotak merah ceri & bintang starburst.',
    category: 'Playful',
    palette: { id: 'cherry-diner', name: 'Cherry Check', bg: '#FFF7EC', text: '#7F1D1D', border: '#DC2626' },
  },
  {
    id: 'midnight-deco',
    name: 'Art Deco Velvet',
    description: 'Mewah ala gala malam: beludru zamrud-obsidian, kipas geometris emas Gatsby & rasi bintang.',
    category: 'Editorial',
    palette: { id: 'midnight-deco', name: 'Gatsby Gold', bg: '#102022', text: '#F5E3B3', border: '#D4AF37' },
  },

  // --- Official PowerPlay 3.0 & Betawi Collection (12 designs) ---
  {
    id: 'powerplay-cream',
    name: 'Betawi Pusaka',
    description: 'Krem hangat, gigi balang warna-warni & logo resmi.',
    category: 'Minimal',
    palette: { id: 'powerplay-cream', name: 'Cream Paper', bg: '#FAF7F0', text: '#1E2D4D', border: '#425D9A' },
  },
  {
    id: 'powerplay-arcade',
    name: 'Betawi Rame',
    description: 'Kuning emas festival, gigi balang & kembang kelapa.',
    category: 'Playful',
    palette: { id: 'powerplay-arcade', name: 'Festival Gold', bg: '#FFD100', text: '#1E2D4D', border: '#D12730' },
  },
  {
    id: 'powerplay-lenong',
    name: 'Panggung Lenong',
    description: 'Gradasi indigo-ungu royal, tirai panggung & aksen emas.',
    category: 'Playful',
    palette: { id: 'powerplay-lenong', name: 'Royal Stage', bg: '#1D2B4E', text: '#FAF7F0', border: '#FFD100' },
  },
  {
    id: 'powerplay-ondel',
    name: 'Ondel-Ondel Merah',
    description: 'Merah Betawi ikonik, semburat kembang & garis ganda.',
    category: 'Playful',
    palette: { id: 'powerplay-ondel', name: 'Betawi Crimson', bg: '#C9212A', text: '#FFFBF2', border: '#FFD100' },
  },
  {
    id: 'powerplay-indigo',
    name: 'Indigo Betawi',
    description: 'Biru indigo PowerPlay, pucuk rebung emas & sudut presisi.',
    category: 'Editorial',
    palette: { id: 'powerplay-indigo', name: 'Drive Indigo', bg: '#425D9A', text: '#FFFFFF', border: '#FFD100' },
  },
  {
    id: 'powerplay-tanjidor',
    name: 'Tanjidor Emas',
    description: 'Krem panggung, lengkung pita terakota & konfeti meriah.',
    category: 'Playful',
    palette: { id: 'powerplay-tanjidor', name: 'Brass Parade', bg: '#FAF7F0', text: '#1E2D4D', border: '#E85B28' },
  },
  {
    id: 'powerplay-pasar-malam',
    name: 'Pasar Malam',
    description: 'Langit malam pekat dengan untaian lampion 5 warna menyala.',
    category: 'Editorial',
    palette: { id: 'powerplay-pasar-malam', name: 'Night Lanterns', bg: '#131A2E', text: '#FAF7F0', border: '#FFD100' },
  },
  {
    id: 'powerplay-batik',
    name: 'Batik Pucuk Rebung',
    description: 'Kertas gading berpola batik halus & lis terakota-indigo.',
    category: 'Minimal',
    palette: { id: 'powerplay-batik', name: 'Ivory Batik', bg: '#FCF9F1', text: '#1E2D4D', border: '#E85B28' },
  },
  {
    id: 'powerplay-monas',
    name: 'Senja Jakarta',
    description: 'Gradasi senja jingga-ungu & bingkai arsip putih bersih.',
    category: 'Editorial',
    palette: { id: 'powerplay-monas', name: 'Jakarta Dusk', bg: '#B5314C', text: '#FFF9F0', border: '#FFD100' },
  },
  {
    id: 'powerplay-kembang',
    name: 'Kembang Kelapa',
    description: 'Krem segar bertabur kembang api 5 warna khas Betawi.',
    category: 'Playful',
    palette: { id: 'powerplay-kembang', name: 'Festive Mint', bg: '#F4FAF2', text: '#1E2D4D', border: '#3EC600' },
  },
  {
    id: 'powerplay-galeri',
    name: 'Galeri Putih',
    description: 'Putih museum bersih, strip palet 5 warna & indeks nomor.',
    category: 'Minimal',
    palette: { id: 'powerplay-galeri', name: 'Museum White', bg: '#FFFFFF', text: '#1E2D4D', border: '#425D9A' },
  },
  {
    id: 'powerplay-ungu',
    name: 'Ungu Keraton',
    description: 'Ungu royal Betawi dengan ornamen sudut filigri emas.',
    category: 'Editorial',
    palette: { id: 'powerplay-ungu', name: 'Royal Purple', bg: '#4B2361', text: '#FBF7FF', border: '#FFD100' },
  },

  // --- Koleksi Art & Viral Studio (10 designs) ---
  {
    id: 'spotify-player',
    name: 'Now Playing',
    description: 'Gaya pemutar musik dengan langit awan & tombol play.',
    category: 'Art',
    palette: { id: 'spotify-player', name: 'Sky Playlist', bg: '#42619E', text: '#FFFFFF', border: '#A7C4F2' },
  },
  {
    id: 'cinema-ticket',
    name: 'Tiket Bioskop',
    description: 'Merah teater klasik dengan kepala tiket Row & Seat.',
    category: 'Art',
    palette: { id: 'cinema-ticket', name: 'Cinema Velvet', bg: '#8C1922', text: '#FFF6E8', border: '#F2C97D' },
  },
  {
    id: 'baroque-gold',
    name: 'Bingkai Emas',
    description: 'Beludru hijau zamrud dengan bingkai ukir emas museum.',
    category: 'Art',
    palette: { id: 'baroque-gold', name: 'Emerald Gold', bg: '#16482D', text: '#F4D58D', border: '#D4A843' },
  },
  {
    id: 'pixel-arcade',
    name: 'Pixel 8-Bit',
    description: 'Pastel retro arcade lengkap ikon mahkota & hati pixel.',
    category: 'Art',
    palette: { id: 'pixel-arcade', name: 'Pixel Lilac', bg: '#F3E5FA', text: '#4B2361', border: '#D12730' },
  },
  {
    id: 'denim-checker',
    name: 'Denim Y2K',
    description: 'Tekstur denim jahitan, papan catur merah & tag cerita.',
    category: 'Art',
    palette: { id: 'denim-checker', name: 'Indigo Denim', bg: '#203457', text: '#FFF7E8', border: '#D12730' },
  },
  {
    id: 'scallop-pastel',
    name: 'Scallop Pastel',
    description: 'Jendela foto gelombang renda & gradasi mint-langit.',
    category: 'Art',
    palette: { id: 'scallop-pastel', name: 'Mint Scallop', bg: '#E3F6F1', text: '#1E2D4D', border: '#425D9A' },
  },
  {
    id: 'arch-sunset',
    name: 'Lengkung Senja',
    description: 'Potongan kubah melengkung di atas & gradasi koral hangat.',
    category: 'Art',
    palette: { id: 'arch-sunset', name: 'Coral Arch', bg: '#E85B28', text: '#FFF9F0', border: '#FFD100' },
  },
  {
    id: 'mega-mendung',
    name: 'Mega Mendung',
    description: 'Awan batik Nusantara biru-emas di atas kertas pusaka.',
    category: 'Art',
    palette: { id: 'mega-mendung', name: 'Batik Cloud', bg: '#FAF4E4', text: '#1E2D4D', border: '#425D9A' },
  },
  {
    id: 'espresso-luxe',
    name: 'Espresso Luxe',
    description: 'Cokelat espresso pekat, lis ganda krem & aksen klasik.',
    category: 'Art',
    palette: { id: 'espresso-luxe', name: 'Velvet Espresso', bg: '#3C2B20', text: '#F7EFE2', border: '#D9BC8C' },
  },
  {
    id: 'botanical-night',
    name: 'Kunang-Kunang',
    description: 'Hutan malam tenang dengan pendar kunang-kunang keemasan.',
    category: 'Art',
    palette: { id: 'botanical-night', name: 'Firefly Forest', bg: '#102424', text: '#F4F1DE', border: '#E9C46A' },
  },

  // --- Classic CAM. Studio Collection (8 designs) ---
  {
    id: 'signature',
    name: 'Soft blue',
    description: 'A little blue. All you.',
    category: 'Minimal',
    palette: { id: 'signature', name: 'CAM. Blue', bg: '#DDE9F8', text: '#304B70', border: '#A7BEDC' },
  },
  {
    id: 'film',
    name: 'After hours',
    description: 'Your own little film roll.',
    category: 'Editorial',
    palette: { id: 'film', name: 'Midnight', bg: '#202C3A', text: '#F2EEDC', border: '#B7A57F' },
  },
  {
    id: 'ribbon',
    name: 'Ribbon club',
    description: 'Tied up in a good memory.',
    category: 'Playful',
    palette: { id: 'ribbon', name: 'Blush', bg: '#F8E4EC', text: '#84546C', border: '#D39AB2' },
  },
  {
    id: 'gingham',
    name: 'Picnic date',
    description: 'Checks, smiles, and sunshine.',
    category: 'Playful',
    palette: { id: 'gingham', name: 'Gingham Blue', bg: '#ECF3FC', text: '#3E628F', border: '#BCD1EB' },
  },
  {
    id: 'garden',
    name: 'Garden notes',
    description: 'Small flowers. Big feelings.',
    category: 'Playful',
    palette: { id: 'garden', name: 'Botanical', bg: '#F5F2E5', text: '#4C654E', border: '#9DAC8C' },
  },
  {
    id: 'cherry',
    name: 'Cherry on top',
    description: 'A sweet little keepsake.',
    category: 'Playful',
    palette: { id: 'cherry', name: 'Cherry Cream', bg: '#FFF0E7', text: '#A94D56', border: '#DFB4A8' },
  },
  {
    id: 'journal',
    name: 'The daily CAM.',
    description: 'Today deserves a headline.',
    category: 'Editorial',
    palette: { id: 'journal', name: 'Newsprint', bg: '#F1EEE5', text: '#3C403F', border: '#B9B6AC' },
  },
  {
    id: 'ticket',
    name: 'Admit us',
    description: 'A ticket back to this moment.',
    category: 'Editorial',
    palette: { id: 'ticket', name: 'Ticket Blue', bg: '#E3EDF8', text: '#34516F', border: '#A2B6D0' },
  },
];

export const isA5Layout = (id?: BoothLayout | string): boolean => Boolean(id && String(id).startsWith('a5-'));
export const getBoothLayout = (id: BoothLayout) => BOOTH_LAYOUTS.find((layout) => layout.id === id) || BOOTH_LAYOUTS[0];
export const getBoothStyle = (id: BoothStyleId) => BOOTH_STYLES.find((style) => style.id === id) || BOOTH_STYLES[0];
export const getEventLogo = (style: BoothStyleId) =>
  style.startsWith('powerplay-') || style === 'mega-mendung' || style === 'scallop-pastel'
    ? '/event/powerplay-logo.png'
    : undefined;

export interface PhotoWindow {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface A5QuoteZone {
  x: number;
  y: number;
  width: number;
  height: number;
  align: 'left' | 'right';
}

export function getA5QuoteZones(width: number, height: number): [A5QuoteZone, A5QuoteZone] {
  const marginX = width * 0.095;
  const innerW = width - marginX * 2;
  const gap = width * 0.022;
  const heroY = height * 0.194;
  const heroH = height * 0.278;
  const quoteW = innerW * 0.275;
  const photoW = (innerW - quoteW - gap * 2) / 2;
  const photoH = height * 0.158;
  const row2Y = heroY + heroH + gap * 1.15;
  const row3Y = row2Y + photoH + gap * 1.15;
  return [
    { x: marginX, y: row2Y, width: quoteW, height: photoH, align: 'left' },
    { x: marginX + (photoW + gap) * 2, y: row3Y, width: quoteW, height: photoH, align: 'right' },
  ];
}

export function getPhotoWindows(layoutId: BoothLayout): PhotoWindow[] {
  const layout = getBoothLayout(layoutId);
  const { width, height, columns, shots } = layout;

  if (layoutId === 'a5-collage') {
    // 5-shot asymmetric A5 poster collage with generous non-borderless safe margins (~14mm)
    // Top: 1 wide hero group portrait; Row 2: quote left + 2 photos; Row 3: 2 photos + quote right
    const marginX = width * 0.095;
    const innerW = width - marginX * 2;
    const gap = width * 0.022;
    const heroY = height * 0.194;
    const heroH = height * 0.278;
    const quoteW = innerW * 0.275;
    const photoW = (innerW - quoteW - gap * 2) / 2;
    const photoH = height * 0.158;
    const row2Y = heroY + heroH + gap * 1.15;
    const row3Y = row2Y + photoH + gap * 1.15;

    return [
      { x: marginX, y: heroY, width: innerW, height: heroH },
      { x: marginX + quoteW + gap, y: row2Y, width: photoW, height: photoH },
      { x: marginX + quoteW + gap + photoW + gap, y: row2Y, width: photoW, height: photoH },
      { x: marginX, y: row3Y, width: photoW, height: photoH },
      { x: marginX + photoW + gap, y: row3Y, width: photoW, height: photoH },
    ];
  }

  if (layoutId === 'a5-grid-4') {
    // 4-shot classic 2x2 A5 portrait grid with clean non-borderless safe margins (~13mm)
    const marginX = width * 0.088;
    const gap = width * 0.026;
    const topY = height * 0.194;
    const cellW = (width - marginX * 2 - gap) / 2;
    const cellH = height * 0.296;
    return [
      { x: marginX, y: topY, width: cellW, height: cellH },
      { x: marginX + cellW + gap, y: topY, width: cellW, height: cellH },
      { x: marginX, y: topY + cellH + gap, width: cellW, height: cellH },
      { x: marginX + cellW + gap, y: topY + cellH + gap, width: cellW, height: cellH },
    ];
  }

  if (layoutId === 'a5-trio') {
    // 3-shot Magazine Trio: 1 wide hero frame on top + 2 generous side-by-side portraits below
    const marginX = width * 0.088;
    const innerW = width - marginX * 2;
    const gap = width * 0.024;
    const topY = height * 0.194;
    const heroH = height * 0.315;
    const botH = height * 0.285;
    const botY = topY + heroH + gap * 1.05;
    const cellW = (innerW - gap) / 2;
    return [
      { x: marginX, y: topY, width: innerW, height: heroH },
      { x: marginX, y: botY, width: cellW, height: botH },
      { x: marginX + cellW + gap, y: botY, width: cellW, height: botH },
    ];
  }

  if (layoutId === 'a5-cinema-3') {
    // 3-shot Cinema Stack: 3 crisp widescreen horizontal frames stacked vertically
    const marginX = width * 0.095;
    const innerW = width - marginX * 2;
    const gap = height * 0.018;
    const topY = height * 0.194;
    const totalH = height * 0.618;
    const cellH = (totalH - gap * 2) / 3;
    return [
      { x: marginX, y: topY, width: innerW, height: cellH },
      { x: marginX, y: topY + cellH + gap, width: innerW, height: cellH },
      { x: marginX, y: topY + (cellH + gap) * 2, width: innerW, height: cellH },
    ];
  }

  if (layoutId === 'a5-spotlight-5') {
    // 5-shot Editorial Bento: tall feature portrait on left + 2 stacked frames on right + 2 wide frames bottom
    const marginX = width * 0.088;
    const innerW = width - marginX * 2;
    const gap = width * 0.022;
    const topY = height * 0.194;
    const leftW = innerW * 0.52;
    const rightW = innerW - leftW - gap;
    const topSectionH = height * 0.395;
    const rightCellH = (topSectionH - gap * 1.1) / 2;
    const botY = topY + topSectionH + gap * 1.1;
    const botH = height * 0.205;
    const botCellW = (innerW - gap) / 2;
    return [
      { x: marginX, y: topY, width: leftW, height: topSectionH },
      { x: marginX + leftW + gap, y: topY, width: rightW, height: rightCellH },
      { x: marginX + leftW + gap, y: topY + rightCellH + gap * 1.1, width: rightW, height: rightCellH },
      { x: marginX, y: botY, width: botCellW, height: botH },
      { x: marginX + botCellW + gap, y: botY, width: botCellW, height: botH },
    ];
  }

  if (layoutId === 'a5-duo-strip') {
    // 6-shot Double Strip (2x3 Korean photobox columns on A5 — can even be cut into 2 twin strips!)
    const marginX = width * 0.088;
    const innerW = width - marginX * 2;
    const colGap = width * 0.036;
    const rowGap = height * 0.016;
    const topY = height * 0.194;
    const totalH = height * 0.618;
    const cellW = (innerW - colGap) / 2;
    const cellH = (totalH - rowGap * 2) / 3;
    return [
      { x: marginX, y: topY, width: cellW, height: cellH },
      { x: marginX + cellW + colGap, y: topY, width: cellW, height: cellH },
      { x: marginX, y: topY + cellH + rowGap, width: cellW, height: cellH },
      { x: marginX + cellW + colGap, y: topY + cellH + rowGap, width: cellW, height: cellH },
      { x: marginX, y: topY + (cellH + rowGap) * 2, width: cellW, height: cellH },
      { x: marginX + cellW + colGap, y: topY + (cellH + rowGap) * 2, width: cellW, height: cellH },
    ];
  }

  const margin = width * (layoutId === 'wide-3' ? 0.035 : 0.085);
  const gap = width * 0.035;
  const top = layoutId === 'wide-3' ? height * 0.19 : width * 0.2;
  const bottom = layoutId === 'wide-3' ? height * 0.24 : width * 0.32;
  const rows = Math.ceil(shots / columns);
  const cellWidth = (width - margin * 2 - gap * (columns - 1)) / columns;
  const cellHeight = (height - top - bottom - gap * (rows - 1)) / rows;
  return Array.from({ length: shots }, (_, i) => ({
    x: margin + (i % columns) * (cellWidth + gap),
    y: top + Math.floor(i / columns) * (cellHeight + gap),
    width: cellWidth,
    height: cellHeight,
  }));
}

export interface EventBoothTemplate {
  id?: string;
  eventId?: string;
  name: string;
  layout: BoothLayout;
  style: BoothStyleId;
  defaultMode?: 'MODEL_1' | 'MODEL_2';
  primaryColor?: string | null;
  backgroundColor?: string | null;
  textColor?: string | null;
  borderColor?: string | null;
  overlayUrl?: string | null;
  logoUrl?: string | null;
  customTitle?: string | null;
  customSubtitle?: string | null;
  poseGuidance?: string[] | null;
}

export const DEFAULT_POSE_GUIDANCE: string[] = [
  'Senyum Manis / Warm Smile',
  'Pose Dua Jari / Peace Sign',
  'Gaya Bebas Lucu / Candid & Silly',
  'Cinta / Heart Hands',
  'Gaya Kompak PowerPlay / Group Cheer',
  'Pose Bebas Andalan / Victory Pose',
];

export interface PhotoboothFilter {
  id: string;
  name: string;
  css: string;
  desc: string;
}

export const PHOTOBOOTH_FILTERS: PhotoboothFilter[] = [
  {
    id: 'normal',
    name: 'Original',
    css: 'none',
    desc: 'Warna asli jepretan kamera',
  },
  {
    id: 'bw',
    name: 'B&W Classic',
    css: 'grayscale(1) contrast(1.22) brightness(0.98)',
    desc: 'Monokrom hitam putih kontras studio',
  },
  {
    id: 'vintage',
    name: 'Vintage 90s',
    css: 'sepia(0.38) contrast(1.12) saturate(1.25) hue-rotate(-8deg)',
    desc: 'Tone hangat bernuansa film retro 90-an',
  },
  {
    id: 'pastel',
    name: 'Soft Pastel',
    css: 'brightness(1.08) contrast(0.92) saturate(1.15) sepia(0.1)',
    desc: 'Lembut, cerah, dan estetis',
  },
  {
    id: 'kglow',
    name: 'K-Glow',
    css: 'brightness(1.1) contrast(0.98) saturate(1.22)',
    desc: 'Cerah merona ala photo-studio Korea',
  },
  {
    id: 'chill',
    name: 'Cyan Chill',
    css: 'saturate(0.95) hue-rotate(15deg) contrast(1.08)',
    desc: 'Nuansa sejuk sinematik',
  },
];

export function resolveFilterCss(filterIdOrCss?: string): string {
  if (!filterIdOrCss || filterIdOrCss === 'none' || filterIdOrCss === 'normal') {
    return 'none';
  }
  const matched = PHOTOBOOTH_FILTERS.find((f) => f.id === filterIdOrCss);
  if (matched) return matched.css;
  return filterIdOrCss;
}
