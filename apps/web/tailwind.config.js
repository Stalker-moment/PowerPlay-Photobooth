/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        paper: {
          DEFAULT: '#F3F7FC',
          pure:    '#FFFFFF',
          dark:    '#E7EFF9',
          deep:    '#D9E5F4',
        },
        ink: {
          DEFAULT: '#223751',
          subtle:  '#304966',
          mid:     '#425D7B',
          muted:   '#61758D',
          faint:   '#8A9BB0',
        },
        vermilion: {
          DEFAULT: '#5076AE',
          hover:   '#3D6298',
          deep:    '#2D4D7D',
          light:   '#EDF3FC',
          border:  '#C4D5ED',
        },
        divider: {
          DEFAULT: '#D7E2F0',
          dark:    '#BACCE3',
        },
        // Photographic darkroom tone for cinema / stage contrast
        darkroom: {
          DEFAULT: '#141412',
          card:    '#1C1B18',
          border:  'rgba(255, 255, 255, 0.12)',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'sans-serif',
        ],
        mono: [
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'Consolas',
          'Liberation Mono',
          'monospace',
        ],
      },
      fontSize: {
        '2xs': ['0.65rem', { lineHeight: '1rem' }],
      },
      boxShadow: {
        'photo':       '0 2px 8px rgba(23, 23, 20, 0.08), 0 1px 2px rgba(23, 23, 20, 0.04)',
        'photo-hover': '0 8px 24px rgba(23, 23, 20, 0.14), 0 2px 6px rgba(23, 23, 20, 0.06)',
        'photo-lift':  '0 16px 40px rgba(23, 23, 20, 0.18), 0 4px 12px rgba(23, 23, 20, 0.08)',
      },
      borderRadius: {
        'xs': '2px',
        'sm': '4px',
        'DEFAULT': '6px',
        'md': '8px',
        'lg': '10px',
        'xl': '12px',
        '2xl': '16px',
      },
    },
  },
  plugins: [],
};
