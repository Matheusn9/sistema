import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        background: '#020617', foreground: '#f1f5f9',
        primary: '#38bdf8', 'primary-foreground': '#082f49',
        muted: '#1e293b', 'muted-foreground': '#cbd5e1',
        border: '#475569', card: '#0f172a', destructive: '#b91c1c',
      },
    },
  },
  plugins: [],
} satisfies Config;
