import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

export interface Order {
  id: number;
  origin?: 'manual' | 'woocommerce';
  order_number?: string | null;
  facturado?: boolean | number;
  scheduled_delivery_date?: string;
  current_route_id?: number | null;
  current_route_status?: 'borrador' | 'activa' | null;
  current_route_stop_order?: number | null;
  customer_name: string;
  phone?: string;
  dni?: string;
  address: string;
  between_streets?: string;
  city?: string;
  postal_code?: string;
  customer_note?: string;
  internal_notes?: string;
  payment_method?: string;
  payment_status?: string;
  amount_to_collect: number;
  total?: number;
  subtotal?: number;
  discounts?: number;
  delivery_mode?: string;
  status: string;
  time_condition?: string;
  time_window_start?: string;
  time_window_end?: string;
  priority: boolean;
  tipo?: string;
  store_id?: number;
  store_name?: string;
  items_count?: number;
  products_summary?: string;
  delivered_at?: string | null;
  items?: OrderItem[];
}

export interface OrderItem {
  id?: number;
  product_id?: number | null;
  product_code?: string | null;
  product_name: string;
  quantity?: number;
  unit_price?: number;
  total?: number;
}

export interface SystemProduct {
  product_id: number;
  product_code: string | null;
  product_name: string;
  unit_price: number;
  exact: boolean;
}

export interface ProductsStatus {
  total: number;
  synced_at: string | null;
  configured: boolean;
  error: string | null;
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly baseUrl = environment.apiUrl;

  constructor(private http: HttpClient) {}

  searchProducts(q: string) {
    return this.http.get<SystemProduct[]>(`${this.baseUrl}/products/search`, { params: { q } });
  }

  productsStatus() {
    return this.http.get<ProductsStatus>(`${this.baseUrl}/products/status`);
  }

  syncProducts() {
    return this.http.post<ProductsStatus>(`${this.baseUrl}/products/sync`, {});
  }

  listOrders(filters: Record<string, string> = {}) {
    let params = new HttpParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params = params.set(key, value);
    });
    return this.http.get<Order[]>(`${this.baseUrl}/orders`, { params });
  }

  createManualOrder(payload: unknown) {
    return this.http.post<Order>(`${this.baseUrl}/orders/manual`, payload);
  }

  getOrder(id: number) {
    return this.http.get<Order>(`${this.baseUrl}/orders/${id}`);
  }

  updateOrder(id: number, payload: Partial<Order> & Record<string, unknown>) {
    return this.http.patch<Order>(`${this.baseUrl}/orders/${id}`, payload);
  }

  markSystemEntry(orderId: number) {
    return this.http.post<Order>(`${this.baseUrl}/orders/${orderId}/system-entry`, {});
  }

  unmarkSystemEntry(orderId: number) {
    return this.http.delete<Order>(`${this.baseUrl}/orders/${orderId}/system-entry`);
  }

  closeRoute(routeId: number) {
    return this.http.post<any>(`${this.baseUrl}/routes/${routeId}/close`, {});
  }

  reportOrders(filters: Record<string, string>) {
    return this.http.get<any[]>(`${this.baseUrl}/reports/orders`, { params: this.reportParams(filters) });
  }

  reportOptions() {
    return this.http.get<{ drivers: any[]; paymentMethods: string[] }>(`${this.baseUrl}/reports/options`);
  }

  reportHistory(orderId: number) {
    return this.http.get<any[]>(`${this.baseUrl}/reports/orders/${orderId}/history`);
  }

  downloadReport(kind: 'orders' | 'history', filters: Record<string, string>) {
    return this.http.get(`${this.baseUrl}/reports/${kind}.csv`, { params: this.reportParams(filters), responseType: 'blob' });
  }

  private reportParams(filters: Record<string, string>) {
    let params = new HttpParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params = params.set(key, value);
    });
    return params;
  }

  createRoute(payload: { route_date: string; order_ids: number[]; name?: string }) {
    return this.http.post<any>(`${this.baseUrl}/routes`, payload);
  }

  listRoutes(filters: Record<string, string> = {}) {
    let params = new HttpParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params = params.set(key, value);
    });
    return this.http.get<any[]>(`${this.baseUrl}/routes`, { params });
  }

  getRoute(routeId: string) {
    return this.http.get<any>(`${this.baseUrl}/routes/${routeId}`);
  }

  startRoute(routeId: number) {
    return this.http.post<any>(`${this.baseUrl}/routes/${routeId}/start`, {});
  }

  finishRoute(routeId: number) {
    return this.http.post<any>(`${this.baseUrl}/routes/${routeId}/finish`, {});
  }

  updateStop(routeId: number, stopId: number, status: string, problem_note?: string) {
    return this.http.patch<any>(`${this.baseUrl}/routes/${routeId}/stops/${stopId}`, { status, problem_note });
  }

  addStopsToRoute(routeId: number, order_ids: number[]) {
    return this.http.post<any>(`${this.baseUrl}/routes/${routeId}/stops`, { order_ids });
  }

  reorderRouteStops(routeId: number, stop_ids: number[]) {
    return this.http.patch<any>(`${this.baseUrl}/routes/${routeId}/reorder`, { stop_ids });
  }

  removeStopFromRoute(routeId: number, stopId: number) {
    return this.http.delete<any>(`${this.baseUrl}/routes/${routeId}/stops/${stopId}`);
  }

  deleteRoute(routeId: number) {
    return this.http.delete(`${this.baseUrl}/routes/${routeId}`);
  }

  claimRoute(routeId: number) {
    return this.http.post<any>(`${this.baseUrl}/routes/${routeId}/claim`, {});
  }

  // --- Usuarios ---
  listUsers() {
    return this.http.get<any[]>(`${this.baseUrl}/users`);
  }

  createUser(payload: { name: string; email: string; password: string; role: string; store_id?: number | null }) {
    return this.http.post<any>(`${this.baseUrl}/users`, payload);
  }

  updateUser(id: number, payload: Partial<{ name: string; email: string; role: string; active: boolean; store_id: number | null }>) {
    return this.http.patch<any>(`${this.baseUrl}/users/${id}`, payload);
  }

  resetUserPassword(id: number, password: string) {
    return this.http.post<any>(`${this.baseUrl}/users/${id}/reset-password`, { password });
  }

  changeMyPassword(current_password: string, new_password: string) {
    return this.http.post<any>(`${this.baseUrl}/users/me/change-password`, { current_password, new_password });
  }
}
