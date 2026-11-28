import { Routes } from '@angular/router';
import { sessionGuard } from './core/guards';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'lista' },
  {
    path: 'convite/:token',
    canActivate: [sessionGuard],
    loadComponent: () => import('./pages/invite.page').then((m) => m.InvitePage),
    title: 'Convite · Smart Groceries',
  },
  {
    path: 'lista',
    canActivate: [sessionGuard],
    loadComponent: () => import('./pages/list.page').then((m) => m.ListPage),
    title: 'Lista de compras · Smart Groceries',
  },
  {
    path: 'favoritos',
    canActivate: [sessionGuard],
    loadComponent: () => import('./pages/favorites.page').then((m) => m.FavoritesPage),
    title: 'Favoritos · Smart Groceries',
  },
  {
    path: 'historico',
    canActivate: [sessionGuard],
    loadComponent: () => import('./pages/history.page').then((m) => m.HistoryPage),
    title: 'Histórico · Smart Groceries',
  },
  {
    path: 'familia',
    canActivate: [sessionGuard],
    loadComponent: () => import('./pages/family.page').then((m) => m.FamilyPage),
    title: 'Família · Smart Groceries',
  },
  {
    path: 'configuracoes',
    canActivate: [sessionGuard],
    loadComponent: () => import('./pages/settings.page').then((m) => m.SettingsPage),
    title: 'Configurações · Smart Groceries',
  },
  {
    path: 'privacidade',
    loadComponent: () => import('./pages/privacy.page').then((m) => m.PrivacyPage),
    title: 'Privacidade · Smart Groceries',
  },
  {
    path: 'termos',
    loadComponent: () => import('./pages/legal.page').then((m) => m.LegalPage),
    title: 'Termos de uso · Smart Groceries',
  },
  {
    path: '**',
    loadComponent: () => import('./pages/not-found.page').then((m) => m.NotFoundPage),
    title: 'Página não encontrada · Smart Groceries',
  },
];
