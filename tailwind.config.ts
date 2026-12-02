import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        background: '#f1f5f9', foreground: '#0f172a',
        primary: '#0369a1', 'primary-foreground': '#ffffff',
        muted: '#e2e8f0', 'muted-foreground': '#475569',
        border: '#cbd5e1', card: '#ffffff', destructive: '#b91c1c',
      },
    },
  },
  plugins: [],
} satisfies Config;
