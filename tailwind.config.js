/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: '#0066FF',
        appbg: '#F7F8FA',
        scenebg: '#EDF1F6',
        ok: '#16A34A',
        warn: '#D97706',
        fault: '#DC2626',
        cold: '#2563EB',
        hot: '#EA580C',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['"Space Grotesk"', 'Inter', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
