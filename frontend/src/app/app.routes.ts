import { Routes } from '@angular/router';
import { HomeComponent } from './pages/home/home.component';
import { AdminComponent } from './pages/admin/admin.component';
import { ManualOrderComponent } from './pages/manual-order/manual-order.component';
import { DriverComponent } from './pages/driver/driver.component';
import { LoginComponent } from './pages/login/login.component';
import { RouteReviewComponent } from './pages/route-review/route-review.component';
import { DriverRoutesComponent } from './pages/driver-routes/driver-routes.component';
import { RoutesComponent } from './pages/routes/routes.component';
import { UsersComponent } from './pages/users/users.component';
import { PrintOrderComponent } from './pages/print-order/print-order.component';
import { PrintRouteComponent } from './pages/print-route/print-route.component';
import { RetirosComponent } from './pages/retiros/retiros.component';
import { ReportsComponent } from './pages/reports/reports.component';
import { adminGuard, authGuard, staffGuard } from './core/auth.guard';

export const routes: Routes = [
  { path: 'login', component: LoginComponent },

  // Home — selector de módulo
  { path: '', component: HomeComponent, canActivate: [staffGuard] },

  // Módulo Repartos
  { path: 'repartos', component: AdminComponent, canActivate: [staffGuard] },
  { path: 'cargar', component: ManualOrderComponent, canActivate: [staffGuard] },
  { path: 'rutas', component: RoutesComponent, canActivate: [staffGuard] },
  { path: 'historial', redirectTo: 'informes' },
  { path: 'ruta/:routeId', component: RouteReviewComponent, canActivate: [staffGuard] },
  { path: 'informes', component: ReportsComponent, canActivate: [staffGuard] },

  // Módulo Retiros
  { path: 'retiros', component: RetirosComponent, canActivate: [staffGuard] },

  // Solo administradores
  { path: 'usuarios', component: UsersComponent, canActivate: [adminGuard] },

  // Impresión térmica
  { path: 'imprimir/pedido/:id', component: PrintOrderComponent, canActivate: [staffGuard] },
  { path: 'imprimir/ruta/:id', component: PrintRouteComponent, canActivate: [staffGuard] },

  // Choferes
  { path: 'chofer', component: DriverRoutesComponent, canActivate: [authGuard] },
  { path: 'chofer/:routeId', component: DriverComponent, canActivate: [authGuard] },

  { path: '**', redirectTo: '' }
];
