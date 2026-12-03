import { createRootRoute, Outlet } from '@tanstack/react-router';

export const Route = createRootRoute({
  component: () => <div className="min-h-screen bg-background text-foreground"><Outlet /></div>,
  notFoundComponent: () => <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background p-8 text-foreground"><h1 className="text-3xl font-bold">Página não encontrada</h1><a className="rounded-xl bg-primary px-6 py-3 font-semibold text-primary-foreground" href="/">Voltar à Expedição</a></main>,
});
