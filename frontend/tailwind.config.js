/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          deep: '#000000',
          dark: '#0D0D0D',
          primary: '#047857',
          light: '#ECFDF5',
          amber: '#F59E0B',
          ink: '#000000',
          surface: '#F6F6F8',
          subtle: '#E6E7EB',
        },
        ink: {
          DEFAULT: '#000000',
          muted: '#1F2937',
        },
        surface: {
          DEFAULT: '#F7F7F8',
          muted: '#ECEEF2',
        },
      },
      boxShadow: {
        xs: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
        card: '0 1px 3px 0 rgba(15, 23, 42, 0.08), 0 1px 2px 0 rgba(15, 23, 42, 0.04)',
        'card-hover': '0 10px 25px -4px rgba(15, 23, 42, 0.1), 0 4px 6px -2px rgba(15, 23, 42, 0.05)',
      },
      fontFamily: {
        heading: ['"Plus Jakarta Sans"', 'sans-serif'],
        sans: ['Inter', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
