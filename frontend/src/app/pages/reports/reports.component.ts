import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';

const STATUS_LABELS: Record<string, string> = {
  pendiente: 'Pendiente',
  en_camino: 'En camino',
  entregado: 'Entregado',
  no_entregado: 'No entregado',
  faltan_productos: 'Faltan productos',
  cancelado: 'Cancelado'
};

const PAYMENT_LABELS: Record<string, string> = {
  cobrado: 'Cobrado',
  a_cobrar: 'A cobrar',
  corroborar_pago: 'Corroborar'
};

const FIELD_LABELS: Record<string, string> = {
  customer_name: 'Cliente',
  address: 'Domicilio',
  phone: 'Teléfono',
  total: 'Total',
  amount_to_collect: 'A cobrar',
  payment_method: 'Medio de pago',
  payment_status: 'Condición de cobro',
  status: 'Estado',
  stop_status: 'Estado en ruta',
  scheduled_delivery_date: 'Fecha de reparto',
  time_window_start: 'Desde',
  time_window_end: 'Hasta',
  internal_notes: 'Observaciones',
  items: 'Productos',
  facturado: 'Pasado a sistema'
};

@Component({
  selector: 'app-reports',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <section class="reports">
      <header class="head">
        <h1>Informes</h1>
        <div class="exports">
          <button type="button" (click)="download('orders')">⬇ Pedidos (Excel)</button>
          <button type="button" (click)="download('history')">⬇ Historial (Excel)</button>
        </div>
      </header>

      <form class="filters" (ngSubmit)="load()">
        <label>Desde <input type="date" name="from" [(ngModel)]="filters['from']" (change)="load()" /></label>
        <label>Hasta <input type="date" name="to" [(ngModel)]="filters['to']" (change)="load()" /></label>
        <label class="grow">Buscar <input name="search" [(ngModel)]="filters['search']" placeholder="Cliente, teléfono, domicilio o N°" (change)="load()" /></label>
        <label>Estado
          <select name="status" [(ngModel)]="filters['status']" (change)="load()">
            <option value="">Todos</option>
            <option value="pendiente_reparto">Pendiente de reparto</option>
            <option value="en_camino">En camino</option>
            <option value="entregado">Entregado</option>
            <option value="cancelado">Cancelado</option>
          </select>
        </label>
        <label>Cobro
          <select name="payment_status" [(ngModel)]="filters['payment_status']" (change)="load()">
            <option value="">Todos</option>
            <option value="cobrado">Cobrado</option>
            <option value="a_cobrar">A cobrar</option>
            <option value="corroborar_pago">Corroborar</option>
          </select>
        </label>
        <label>Medio de pago
          <select name="payment_method" [(ngModel)]="filters['payment_method']" (change)="load()">
            <option value="">Todos</option>
            <option *ngFor="let m of methods()" [value]="m">{{ m }}</option>
          </select>
        </label>
        <label>Chofer
          <select name="driver_id" [(ngModel)]="filters['driver_id']" (change)="load()">
            <option value="">Todos</option>
            <option *ngFor="let d of drivers()" [value]="d.id">{{ d.name }}</option>
          </select>
        </label>
        <label>Control
          <select name="control" [(ngModel)]="filters['control']" (change)="load()">
            <option value="">Sin filtro</option>
            <option value="pending_system">Entregados sin pasar a sistema</option>
            <option value="pending_close">Rutas sin cierre de caja</option>
            <option value="not_registered">Todo lo no registrado</option>
          </select>
        </label>
      </form>

      <p class="message" *ngIf="message()">{{ message() }}</p>

      <div class="summary">
        <div><strong>{{ orders().length }}</strong><span>Pedidos</span></div>
        <div><strong>{{ routeCount() }}</strong><span>Rutas</span></div>
        <div><strong>{{ count('entregado') }}</strong><span>Entregados</span></div>
        <div><strong>{{ count('no_entregado') }}</strong><span>No entregados</span></div>
        <div><strong>{{ count('cancelado') }}</strong><span>Cancelados</span></div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Pedido</th><th>Cliente</th><th>Productos</th><th>Importe</th><th>Estado</th>
              <th>Reparto</th><th>Sistema y cierre</th>
            </tr>
          </thead>
          <tbody *ngFor="let g of groups(); trackBy: trackByKey">
            <tr class="group" (click)="toggleGroup(g.key)">
              <td colspan="7">
                <div class="group-line">
                  <span class="arrow">{{ collapsed().has(g.key) ? '▸' : '▾' }}</span>
                  <strong>{{ g.name }}<ng-container *ngIf="g.routeId"> · N° {{ g.routeId }}</ng-container></strong>
                  <span class="pill" [attr.data-route]="g.state">{{ g.stateLabel }}</span>
                  <span *ngIf="g.departedAt">Salió {{ short(g.departedAt) }}</span>
                  <span>{{ g.orders.length }} {{ g.orders.length === 1 ? 'pedido' : 'pedidos' }} · {{ g.delivered }} entregados</span>
                  <span>Total $ {{ g.total | number:'1.0-2' }} · a cobrar $ {{ g.toCollect | number:'1.0-2' }}</span>
                  <span class="warn" *ngIf="g.pendingSystem">{{ g.pendingSystem }} sin pasar a sistema</span>
                  <span *ngIf="g.driver">Chofer: {{ g.driver }}</span>
                  <span *ngIf="g.closedAt">Cerrada {{ short(g.closedAt) }} · {{ g.closedBy }}<ng-container *ngIf="g.cashier"> · caja: {{ g.cashier }}</ng-container></span>
                  <a *ngIf="g.routeId" [routerLink]="'/ruta/' + g.routeId" (click)="$event.stopPropagation()">Abrir ruta</a>
                </div>
              </td>
            </tr>
            <ng-container *ngFor="let o of (collapsed().has(g.key) ? [] : g.orders); trackBy: trackById">
              <tr class="order" [class.open]="openId() === o.id" (click)="toggle(o)">
                <td><strong>{{ o.number }}</strong><small>{{ o.delivery_date }}</small></td>
                <td><strong>{{ o.customer_name }}</strong><small>{{ o.address }}</small><small *ngIf="o.phone">{{ o.phone }}</small></td>
                <td><div *ngFor="let i of o.items">{{ i.quantity }} x {{ i.product_name }} <b *ngIf="i.product_code">[{{ i.product_code }}]</b></div></td>
                <td><strong>$ {{ o.total | number:'1.0-2' }}</strong><small>{{ o.payment_method || 'Sin medio' }}</small><small>{{ paymentLabel(o.payment_status) }}</small></td>
                <td><span class="pill" [attr.data-status]="o.status">{{ statusLabel(o.status) }}</span></td>
                <td>
                  <small *ngIf="o.driver_name">Chofer: {{ o.driver_name }}</small>
                  <small *ngIf="o.departed_at">Salió {{ short(o.departed_at) }}</small>
                  <small *ngIf="o.status === 'entregado' && o.delivered_at">Entregado {{ short(o.delivered_at) }}</small>
                  <small *ngIf="o.failed_at">Intento fallido {{ short(o.failed_at) }}</small>
                </td>
                <td>
                  <small *ngIf="o.system_entered_at" class="ok">✓ {{ o.system_entered_by_name }} · {{ short(o.system_entered_at) }}</small>
                  <small *ngIf="!o.system_entered_at && o.facturado" class="ok">✓ Pasado a sistema</small>
                  <small *ngIf="!o.facturado && o.status !== 'cancelado'" class="warn">Sin pasar a sistema</small>
                </td>
              </tr>
              <tr class="history" *ngIf="openId() === o.id">
                <td colspan="7">
                  <p *ngIf="!history().length">Sin registro de acciones (pedido anterior al control).</p>
                  <ol>
                    <li *ngFor="let e of history()">
                      <span class="when">{{ short(e.occurred_at) }}</span>
                      <strong>{{ e.action }}</strong>
                      <span>{{ e.actor_name }}<ng-container *ngIf="e.cashier_name"> · caja: {{ e.cashier_name }}</ng-container></span>
                      <span class="changes" *ngFor="let c of changes(e)">{{ c }}</span>
                      <span class="changes" *ngIf="e.note">“{{ e.note }}”</span>
                    </li>
                  </ol>
                </td>
              </tr>
            </ng-container>
          </tbody>
        </table>
        <p class="empty" *ngIf="!orders().length">No hay pedidos para esos filtros.</p>
      </div>
    </section>
  `,
  styles: [`
    h1, p { margin: 0; }
    .reports { display: grid; gap: 10px; }
    .head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; }
    .head h1 { font-size: 20px; font-weight: 700; }
    .summary { display: flex; flex-wrap: wrap; gap: 8px; }
    .summary div { display: flex; gap: 6px; align-items: baseline; background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 6px 12px; }
    .summary strong { font-size: 16px; }
    .summary span { font-size: 11px; color: var(--muted); }
    tr.group { cursor: pointer; }
    tr.group td { background: var(--panel-3); border-top: 2px solid var(--line-strong); }
    .group-line { display: flex; flex-wrap: wrap; gap: 4px 14px; align-items: center; color: var(--texto-2); font-size: 11px; }
    .group-line strong { font-size: 13px; color: var(--texto); }
    .group-line .warn { color: var(--naranja); font-weight: 600; }
    .group-line a { margin-left: auto; }
    .arrow { width: 10px; }
    .pill[data-route="cerrada"] { color: var(--st-entregado); }
    .pill[data-route="activa"] { color: var(--st-en_camino); }
    .pill[data-route="finalizada"] { color: var(--naranja); }
    .pill[data-route="sin_ruta"] { color: var(--muted); }
    .exports { display: flex; gap: 6px; }
    .exports button { font-size: 12px; padding: .45rem .8rem; }
    .filters {
      display: flex; flex-wrap: wrap; gap: 8px; padding: 10px;
      background: var(--panel); border: 1px solid var(--line); border-radius: 10px;
    }
    .filters label { display: grid; gap: 3px; font-size: 11px; color: var(--muted); width: auto; }
    .filters label.grow { flex: 1; min-width: 200px; }
    .filters input, .filters select { font-size: 12px; padding: .4rem .5rem; }
    .message { color: var(--naranja); font-size: 12px; }
    .table-wrap { overflow-x: auto; background: var(--panel); border: 1px solid var(--line); border-radius: 10px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th { text-align: left; color: var(--muted); font-size: 10px; text-transform: uppercase; letter-spacing: .05em; padding: 8px; }
    td { padding: 8px; border-top: 1px solid var(--line); vertical-align: top; color: var(--texto); }
    td small { display: block; color: var(--muted); font-size: 11px; }
    td small.ok { color: var(--st-entregado); }
    td small.warn { color: var(--naranja); }
    td a { font-size: 11px; color: var(--texto-2); }
    tr.order { cursor: pointer; }
    tr.order:hover, tr.order.open { background: var(--panel-2); }
    .pill { font-size: 10px; font-weight: 600; border: 1px solid currentColor; border-radius: 999px; padding: 2px 8px; white-space: nowrap; color: var(--st-pendiente); }
    .pill[data-status="entregado"] { color: var(--st-entregado); }
    .pill[data-status="en_camino"] { color: var(--st-en_camino); }
    .pill[data-status="no_entregado"] { color: var(--st-no_entregado); }
    .pill[data-status="faltan_productos"] { color: var(--st-faltan_productos); }
    .pill[data-status="cancelado"] { color: var(--st-cancelado); }
    tr.history td { background: var(--panel-2); }
    ol { margin: 0; padding: 0; list-style: none; display: grid; gap: 4px; }
    li { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: baseline; }
    .when { color: var(--muted); min-width: 80px; }
    .changes { color: var(--texto-2); }
    .empty { padding: 20px; text-align: center; color: var(--muted); }
  `]
})
export class ReportsComponent implements OnInit {
  orders = signal<any[]>([]);
  collapsed = signal<Set<string>>(new Set());

  // Pedidos agrupados por su ultima ruta. Los que todavia no tienen ruta van aparte, primero.
  groups = computed(() => {
    const map = new Map<string, any[]>();
    for (const order of this.orders()) {
      const key = order.route_id ? String(order.route_id) : 'sin_ruta';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(order);
    }
    return [...map.entries()]
      .sort(([a], [b]) => (a === 'sin_ruta' ? -1 : b === 'sin_ruta' ? 1 : Number(b) - Number(a)))
      .map(([key, orders]) => this.summarize(key, orders));
  });
  drivers = signal<any[]>([]);
  methods = signal<string[]>([]);
  history = signal<any[]>([]);
  openId = signal<number | null>(null);
  message = signal('');

  filters: Record<string, string> = {
    from: this.argentinaDate(-7),
    to: this.argentinaDate(1),
    search: '', status: '', payment_status: '', payment_method: '', driver_id: '', control: ''
  };

  constructor(private api: ApiService) {}

  ngOnInit() {
    this.api.reportOptions().subscribe((options) => {
      this.drivers.set(options.drivers);
      this.methods.set(options.paymentMethods);
    });
    this.load();
  }

  load() {
    this.message.set('');
    this.openId.set(null);
    this.api.reportOrders(this.filters).subscribe({
      next: (orders) => this.orders.set(orders),
      error: (e) => this.message.set(e.error?.error || 'No se pudo cargar el informe.')
    });
  }

  toggle(order: any) {
    if (this.openId() === order.id) {
      this.openId.set(null);
      return;
    }
    this.history.set([]);
    this.openId.set(order.id);
    this.api.reportHistory(order.id).subscribe((events) => this.history.set(events));
  }

  download(kind: 'orders' | 'history') {
    this.message.set('');
    this.api.downloadReport(kind, this.filters).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${kind === 'orders' ? 'pedidos' : 'historial'}_${this.filters['from']}_${this.filters['to']}.csv`;
        link.click();
        URL.revokeObjectURL(url);
      },
      error: () => this.message.set('No se pudo exportar.')
    });
  }

  count(status: string) {
    return this.orders().filter((o) => o.status === status).length;
  }

  routeCount() {
    return this.groups().filter((g) => g.routeId).length;
  }

  toggleGroup(key: string) {
    const next = new Set(this.collapsed());
    if (!next.delete(key)) next.add(key);
    this.collapsed.set(next);
  }

  trackByKey(_: number, group: any) {
    return group.key;
  }

  private summarize(key: string, orders: any[]) {
    const first = orders[0];
    const state = !first.route_id ? 'sin_ruta'
      : first.closed_at ? 'cerrada'
      : first.route_status;
    const labels: Record<string, string> = {
      sin_ruta: 'Sin armar', borrador: 'Preparada', activa: 'En camioneta',
      finalizada: 'Falta cierre de caja', cerrada: 'Cerrada'
    };
    return {
      key,
      orders,
      routeId: first.route_id,
      name: first.route_id ? first.route_name : 'Pedidos sin ruta',
      state,
      stateLabel: labels[state] || state,
      delivered: orders.filter((o) => o.status === 'entregado').length,
      total: orders.reduce((sum, o) => sum + Number(o.total || 0), 0),
      toCollect: orders.reduce((sum, o) => sum + Number(o.amount_to_collect || 0), 0),
      pendingSystem: orders.filter((o) => o.status === 'entregado' && o.requires_system_entry && !o.facturado).length,
      driver: first.driver_name,
      departedAt: orders.map((o) => o.departed_at).filter(Boolean).sort()[0] || null,
      closedAt: first.closed_at,
      closedBy: first.closed_by_name,
      cashier: first.closed_cashier_name
    };
  }

  trackById(_: number, order: any) {
    return order.id;
  }

  statusLabel(status: string) {
    return STATUS_LABELS[status] || status;
  }

  paymentLabel(status: string) {
    return PAYMENT_LABELS[status] || status;
  }

  // '2026-12-12 09:22' -> '12/12 09:22' (ya viene en hora de Argentina).
  short(value: string) {
    const match = /^\d{4}-(\d{2})-(\d{2}) (\d{2}:\d{2})/.exec(value || '');
    return match ? `${match[2]}/${match[1]} ${match[3]}` : value;
  }

  // Lineas "campo: antes → después" de una edición.
  changes(event: any): string[] {
    if (!['editado', 'cancelado', 'estado_parada'].includes(event.event_type)) return [];
    const before = event.data_before || {};
    const after = event.data_after || {};
    return Object.keys(after).map((field) =>
      `${FIELD_LABELS[field] || field}: ${this.value(field, before[field])} → ${this.value(field, after[field])}`);
  }

  private value(field: string, value: any): string {
    if (value === null || value === undefined || value === '') return 'vacío';
    if (field === 'items') return value.map((i: any) => `${i.quantity} x ${i.product_name}${i.product_code ? ' [' + i.product_code + ']' : ''} ($${i.unit_price})`).join(', ');
    if (field === 'status' || field === 'stop_status') return this.statusLabel(value);
    if (field === 'payment_status') return this.paymentLabel(value);
    if (field === 'facturado') return value ? 'sí' : 'no';
    if (field === 'scheduled_delivery_date') return String(value).slice(0, 10);
    return String(value);
  }

  private argentinaDate(offsetDays: number) {
    const date = new Date(Date.now() + offsetDays * 86400000);
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(date);
  }
}
