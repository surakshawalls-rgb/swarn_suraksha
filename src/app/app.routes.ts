import { workspaceFlags } from './core/workspace-flags';
import { Routes } from '@angular/router';
import { authGuard, businessGuard, guestRatesGuard } from './core/auth/auth.guard';
import { DashboardComponent } from './features/dashboard/dashboard.component';
import { LoginComponent } from './features/login/login.component';
import { AuthCallbackComponent } from './features/login/auth-callback.component';
import { CreateAccountComponent } from './features/login/create-account.component';
import { WorkspaceShellComponent } from './features/dashboard/workspace-shell.component';
import { CustomersComponent } from './features/customers/customers.component';
import { SalesComponent } from './features/sales/sales.component';
import { GirviComponent } from './features/girvi/girvi.component';
import { StockWorkspaceComponent } from './features/stock/stock-workspace.component';

export const routes: Routes = [
  { path: '', pathMatch: 'full', loadComponent: () => import('./features/home/home.component').then(m => m.HomeComponent) },
  { path: 'account', pathMatch: 'full', canActivate: [authGuard], loadComponent: () => import('./features/login/account.component').then(m => m.AccountComponent) },
  { path: 'account/security', canActivate: [authGuard], loadComponent: () => import('./features/login/password-recovery.component').then(m => m.PasswordRecoveryComponent), data: { mode: 'change' } },
  { path: 'personal', canActivate: [guestRatesGuard], loadComponent: () => import('./features/login/personal.component').then(m => m.PersonalComponent) },
  { path: 'login', component: LoginComponent },
  { path: 'admin/login', pathMatch: 'full', redirectTo: 'login?mode=admin' },
  { path: 'create-account', pathMatch: 'full', component: CreateAccountComponent, data: { mode: 'choice' } },
  { path: 'create-account/custom', pathMatch: 'full', redirectTo: 'create-account' },
  { path: 'forgot-password', loadComponent: () => import('./features/login/password-recovery.component').then(m => m.PasswordRecoveryComponent), data: { mode: 'request' } },
  { path: 'reset-password', loadComponent: () => import('./features/login/password-recovery.component').then(m => m.PasswordRecoveryComponent), data: { mode: 'update' } },
  { path: 'auth/callback', component: AuthCallbackComponent },
  {
    path: 'dashboard',
    component: WorkspaceShellComponent,
    canActivate: [businessGuard],
    canActivateChild: [businessGuard],
    children: [
      { path: 'assistant', canMatch: [() => workspaceFlags.assistant], loadComponent: () => import('./features/assistant/assistant.component').then(m => m.AssistantComponent) },
      { path: 'quotations', canMatch: [() => workspaceFlags.quotations], loadComponent: () => import('./features/quotations/quotations.component').then(m => m.QuotationsComponent) },
      { path: 'calendar', data:{calendar:true}, canMatch: [() => workspaceFlags.calendar], loadComponent: () => import('./features/diary/diary.component').then(m => m.DiaryComponent) },
      { path: 'diary', canMatch: [() => workspaceFlags.diary], loadComponent: () => import('./features/diary/diary.component').then(m => m.DiaryComponent) },
      { path: '', pathMatch: 'full', component: DashboardComponent },
      { path: 'customers', component: CustomersComponent },
      { path: 'sales', component: SalesComponent },
      { path: 'girvi', component: GirviComponent },
      { path: 'stock', component: StockWorkspaceComponent },
      { path: 'suppliers', pathMatch: 'full', redirectTo: 'stock/suppliers' },
      { path: 'stock/suppliers', component: StockWorkspaceComponent, data: { suppliers: true } },
      { path: 'bill', pathMatch: 'full', redirectTo: 'sales' },

      // Legacy URLs redirect to Home. Their source files and database objects
      // are intentionally retained so removing navigation does not delete data.
      { path: 'cashbook', pathMatch: 'full', redirectTo: '' },
      { path: 'rates', pathMatch: 'full', redirectTo: '' },
      { path: 'purchases', pathMatch: 'full', redirectTo: '' },
      { path: 'inventory', pathMatch: 'full', redirectTo: '' },
      { path: 'expenses', pathMatch: 'full', redirectTo: '' },
      { path: 'reports', pathMatch: 'full', redirectTo: '' },
      { path: 'audit', pathMatch: 'full', redirectTo: '' },
      { path: '**', redirectTo: '' }
    ]
  },
  { path: '**', redirectTo: 'login' }
];
